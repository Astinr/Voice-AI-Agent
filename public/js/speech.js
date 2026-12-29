export const micSettings = { sensitivity: 50, device: "", direct: false };
export function inputOptions() {
  return {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
      ...(micSettings.device
        ? { deviceId: { exact: micSettings.device } }
        : {}),
    },
  };
}
// Compare short frame energy against a rolling lower percentile of room noise.
// Require two voiced frames so an isolated click cannot open the gate.
export function voiceGate(sensitivity = 50) {
  const levels = [];
  let consecutive = 0;
  const floor = 0.006 * Math.pow(4, (50 - sensitivity) / 50);
  return (rms) => {
    levels.push(rms);
    if (levels.length > 32) levels.shift();
    const noise =
      levels.length < 5
        ? 0
        : [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.2)];
    const threshold = Math.max(
      floor,
      Math.min(0.04, noise * (2.6 - sensitivity * 0.012)),
    );
    consecutive = rms > threshold ? consecutive + 1 : 0;
    return consecutive >= 2;
  };
}
function meter(value) {
  if (typeof document === "undefined") return;
  for (const el of document.querySelectorAll("[data-input-level]"))
    el.value = value;
}

// One short utterance per request. Audio is never written to disk.
async function cloud(body, signal) {
  const response = await fetch("/speech", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(38000)]),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Voice service unavailable");
  return data;
}
function task(signal, ms, start) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    let done = false;
    const abort = () => finish(null, signal.reason);
    const timer = setTimeout(() => finish(null, Error("Speech timed out")), ms);
    let cleanup;
    function finish(value, error) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve(value);
      cleanup?.();
    }
    signal.addEventListener("abort", abort, { once: true });
    try {
      cleanup = start(finish);
    } catch (e) {
      finish(null, e);
    }
  });
}
const cache = new Map();
export async function say(text, language, signal) {
  const synth = window.speechSynthesis;
  const voices = synth?.getVoices?.() || [];
  const voice =
    voices.find((v) => v.lang.replace("_", "-") === language) ||
    voices.find((v) => v.lang.startsWith(language.slice(0, 2)));
  if (synth && (voice || language.startsWith("en") || !synth.getVoices)) {
    try {
      await task(signal, Math.max(12000, text.length * 130), (finish) => {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = language;
        if (voice) u.voice = voice;
        u.onend = () => finish();
        u.onerror = () => finish(null, Error("Playback failed"));
        synth.speak(u);
        return () => {
          u.onend = u.onerror = null;
          synth.cancel();
        };
      });
      return "Browser";
    } catch {
      signal.throwIfAborted();
    }
  }
  const ctx = new AudioContext();
  try {
    await ctx.resume();
    const key = language + text;
    const data = cache.get(key) || (await cloud({ language, text }, signal));
    if (cache.size >= 12) cache.delete(cache.keys().next().value);
    cache.set(key, data);
    const samples = new Int16Array(
      Uint8Array.from(atob(data.pcm), (x) => x.charCodeAt(0)).buffer,
    );
    const buffer = ctx.createBuffer(1, samples.length, data.rate);
    buffer.copyToChannel(
      Float32Array.from(samples, (x) => x / 32768),
      0,
    );
    await task(signal, buffer.duration * 1000 + 3000, (finish) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.onended = () => finish();
      source.start();
      return () => source.disconnect();
    });
    return "Gemini";
  } finally {
    await ctx.close();
  }
}
function wav(samples) {
  const bytes = new Uint8Array(44 + samples.length * 2),
    view = new DataView(bytes.buffer);
  function write(pos, str) {
    bytes.set(new TextEncoder().encode(str), pos);
  }
  write(0, "RIFF");
  view.setUint32(4, bytes.length - 8, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  for (const [pos, value] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    view.setUint16(pos, value, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  write(36, "data");
  view.setUint32(40, bytes.length - 44, true);
  samples.forEach((v, i) =>
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true),
  );
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
const failure = (code) => Object.assign(Error(code), { code });
// Give speakers who pause mid-sentence more time to finish the next phrase.
export function silenceSamples(longestPause, elapsed) {
  return (
    Math.min(
      2.4,
      Math.max(elapsed > 64000 ? 1.6 : 1.2, longestPause / 16000 + 0.65),
    ) * 16000
  );
}
async function capture(signal, notify, onset) {
  const stream = await navigator.mediaDevices.getUserMedia(inputOptions());
  let ctx;
  try {
    signal.throwIfAborted();
    ctx = new AudioContext({ sampleRate: 16000 });
    await ctx.resume();
    return await task(signal, 13000, (finish) => {
      const input = ctx.createMediaStreamSource(stream),
        node = ctx.createScriptProcessor(2048, 1, 1);
      const frames = [],
        voiced = voiceGate();
      let peak = 0;
      let last = 0,
        longestPause = 0;
      node.onaudioprocess = (e) => {
        const samples = e.inputBuffer.getChannelData(0);
        frames.push(...samples);
        const rms = Math.sqrt(
          samples.reduce((s, v) => s + v * v, 0) / samples.length,
        );
        meter(Math.min(100, Math.round(900 * rms)));
        peak = Math.max(peak, rms);
        if (voiced(rms) || (last && rms > 0.009)) {
          if (!last) onset?.();
          else
            longestPause = Math.max(
              longestPause,
              frames.length - last - samples.length,
            );
          last = frames.length;
        }
        if (
          last &&
          (frames.length - last > silenceSamples(longestPause, frames.length) ||
            frames.length >= 176000)
        ) {
          const gain = Math.min(8, 0.09 / peak);
          finish(wav(gain > 1 ? frames.map((v) => v * gain) : frames));
        } else if (!last && frames.length > 144000)
          finish(null, failure("no-speech"));
      };
      const filter = ctx.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.value = 95;
      input.connect(filter);
      filter.connect(node);
      node.connect(ctx.destination);
      notify("listening", "Gemini");
      return () => {
        node.onaudioprocess = null;
        node.disconnect();
        filter.disconnect();
        input.disconnect();
      };
    });
  } finally {
    meter(0);
    stream.getTracks().forEach((track) => track.stop());
    await ctx?.close();
  }
}
let retryAt = 0;
// Browser recognition owns its audio. Observe the default device only while
// it is listening, without retaining or uploading a second recording.
function monitorBrowser() {
  let stopped = false,
    stream,
    ctx,
    frame;
  function stop() {
    stopped = true;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach((track) => track.stop());
    ctx?.close().catch(() => {});
    meter(0);
  }
  async function open() {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (stopped) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    ctx.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    await ctx.resume();
    function read() {
      if (stopped) return;
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(
        samples.reduce((s, v) => s + v * v, 0) / samples.length,
      );
      meter(Math.min(100, Math.round(rms * 900)));
      frame = requestAnimationFrame(read);
    }
    read();
  }
  open().catch(() => {
    if (!stopped) {
      stop();
      connection("meter");
    }
  });
  return stop;
}
function connection(state, engine = "") {
  if (typeof document === "undefined") return;
  const node = document.getElementById?.("connection");
  if (!node) return;
  const names = {
    listening: ["Mic live", "माइक चालू"],
    processing: ["Processing", "जाँच जारी"],
    ready: ["Voice idle", "माइक बंद"],
    error: ["Voice unavailable", "आवाज़ अनुपलब्ध"],
    meter: ["Meter unavailable", "मीटर अनुपलब्ध"],
    silent: ["No speech", "आवाज़ नहीं मिली"],
  };
  node.dataset.state = state;
  node.textContent = [
    engine,
    names[state][document.documentElement.lang === "hi" ? 1 : 0],
  ]
    .filter(Boolean)
    .join(" · ");
}
export async function hear(language, signal, notify, partial, hooks) {
  let engine = "";
  try {
    const answer = await recognize(
      language,
      signal,
      (state, source) => {
        engine = source;
        connection(state, source);
        notify(state, source);
      },
      partial,
      hooks,
    );
    connection("ready", engine);
    return answer;
  } catch (e) {
    connection(
      signal.aborted ? "ready" : e.code === "no-speech" ? "silent" : "error",
      engine,
    );
    throw e;
  }
}

async function recognize(
  language,
  signal,
  notify,
  partial = () => {},
  hooks = {},
) {
  const API = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!micSettings.direct && API && Date.now() >= retryAt) {
    try {
      return await task(signal, 15000, (finish) => {
        const rec = new API();
        rec.lang = language;
        rec.interimResults = true;
        let stopMeter;
        rec.onstart = () => {
          notify("listening", "Browser");
          if (
            typeof document !== "undefined" &&
            typeof requestAnimationFrame === "function" &&
            document.querySelector("[data-input-level]")
          )
            stopMeter = monitorBrowser();
        };
        rec.onresult = (e) => {
          const r = e.results[e.resultIndex],
            v = r[0].transcript.trim();
          if (v) hooks.onset?.();
          partial(v);
          if (r.isFinal && v && Number.isFinite(r[0].confidence))
            hooks.confidence?.(r[0].confidence);
          if (r.isFinal && v) finish(v);
        };
        rec.onerror = (e) => finish(null, failure(e.error));
        rec.onend = () => finish(null, failure("no-speech"));
        rec.start();
        return () => {
          stopMeter?.();
          rec.onresult = rec.onstart = rec.onerror = rec.onend = null;
          rec.abort();
        };
      });
    } catch (e) {
      signal.throwIfAborted();
      if (
        ![
          "network",
          "no-speech",
          "language-not-supported",
          "Speech timed out",
        ].includes(e.message)
      )
        throw e;
      if (!globalThis.navigator?.mediaDevices?.getUserMedia) throw e;
      if (e.message !== "no-speech") retryAt = Date.now() + 120000;
    }
  }
  notify("processing", "Gemini");
  const audio = await capture(signal, notify, hooks.onset);
  signal.throwIfAborted();
  notify("processing", "Gemini");
  const result = await cloud({ language, audio }, signal);
  if (!result.text) throw failure("no-speech");
  return result.text;
}
