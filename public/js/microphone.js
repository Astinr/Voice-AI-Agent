import { say, hear, inputOptions, micSettings } from "./speech.js";
export function guidance(error, t) {
  const code = error.error || error.name || error;
  if (
    [
      "not-allowed",
      "service-not-allowed",
      "NotAllowedError",
      "SecurityError",
    ].includes(code)
  )
    return t(
      "Allow microphone access in the browser’s site settings and Windows Settings → Privacy & security → Microphone. Then retry.",
      "ब्राउज़र और Windows की गोपनीयता सेटिंग में माइक्रोफ़ोन की अनुमति दें।",
    );
  if (["audio-capture", "NotFoundError", "NotReadableError"].includes(code))
    return t(
      "Check the selected input device, unmute it and close other apps using the microphone.",
      "माइक्रोफ़ोन चुनें, म्यूट हटाएँ और इसका उपयोग करने वाले अन्य ऐप बंद करें।",
    );
  if (code === "network")
    return t(
      "Speech service unavailable. Check your connection or use the keypad.",
      "आवाज़ सेवा उपलब्ध नहीं है। इंटरनेट जाँचें या बटन चुनें।",
    );
  if (code === "no-speech")
    return t(
      "No speech detected. Check the input level and speak after the prompt.",
      "आवाज़ नहीं मिली। इनपुट स्तर जाँचें और सवाल के बाद बोलें।",
    );
  return t(
    "Voice unavailable. Try Chrome or Edge, or use the keypad.",
    "आवाज़ उपलब्ध नहीं है। Chrome या Edge में प्रयास करें या बटन चुनें।",
  );
}
export function level(samples) {
  const rms = Math.sqrt(
    samples.reduce((s, v) => s + v * v, 0) / samples.length,
  );
  return Math.round(Math.min(100, rms * 600));
}
let dismiss;
export function closeCheck() {
  dismiss?.();
}
export function microphoneCheck(t, locale) {
  closeCheck();
  const box = document.createElement("dialog");
  box.style.cssText = "max-height:85vh;overflow:auto";
  box.className = "miccheck";
  box.setAttribute("aria-labelledby", "mic-title");
  box.innerHTML = `<div class="bar"><h2 id="mic-title">${t("Voice check", "आवाज़ की जाँच")}</h2><button data-close>${t("Close", "बंद करें")}</button></div>
 <p>${t("Record five seconds. Say “Confirm my visit” and play it back. The sample stays in this tab and is discarded on close.", "पाँच सेकंड के लिए “विज़िट पक्की करें” बोलें। रिकॉर्डिंग सुनें। बंद करने पर नमूना हट जाएगा।")}</p>
 <button class="primary" data-record>${t("Record 5 seconds", "5 सेकंड रिकॉर्ड करें")}</button>
 <meter data-input-level min="0" max="100" value="0" aria-label="Microphone level"></meter>
 <p data-info role="status"></p><audio controls hidden></audio>
 <hr><p>${t("Optional speech test. Short voice clips and prompt text may be sent to browser speech services or Gemini. This test never changes a booking.", "वैकल्पिक जाँच। छोटे ऑडियो और पाठ ब्राउज़र या Gemini को भेजे जा सकते हैं। बुकिंग नहीं बदलेगी।")}</p>
 <div class="actions"><button data-play>${t("Test speaker", "स्पीकर जाँचें")}</button><button data-hear>${t("Test recognition", "बोलकर जाँचें")}</button></div>
 <fieldset style="border:1px solid #899bac;border-radius:10px;margin:10px 0">
<legend>${t("Gemini microphone settings", "Gemini माइक्रोफ़ोन सेटिंग")}</legend>
<label><input type="checkbox" style="width:auto" data-direct> ${t("Use Gemini first for voice input in this tab", "पहले Gemini से आवाज़ पहचानें")}</label>
<label>${t("Input device", "माइक्रोफ़ोन")}<select data-device><option value="">${t("System default", "डिफ़ॉल्ट")}</option></select></label>
<label>${t("Sensitivity", "संवेदनशीलता")} <output></output><input data-sensitivity type="range" min="0" max="100"></label>
<small>${t("Applies to Gemini capture and fallback. Increase for quiet speech. Browser recognition uses the default device.", "धीमी आवाज़ के लिए संवेदनशीलता बढ़ाएँ। ब्राउज़र डिफ़ॉल्ट माइक्रोफ़ोन इस्तेमाल करता है।")}</small>
</fieldset><button data-loop>${t("Two-way test", "दोतरफ़ा जाँच")}</button><button data-both class="primary">${t("Test both languages", "दोनों भाषाओं की जाँच")}</button><p data-bilingual role="status" style="white-space:pre-line"></p><p data-result role="status"></p>`;
  document.body.append(box);
  const find = (s) => box.querySelector(s);
  const record = find("[data-record]"),
    info = find("[data-info]"),
    audio = find("audio"),
    meter = find("meter"),
    play = find("[data-play]"),
    hearButton = find("[data-hear]"),
    result = find("[data-result]");
  const direct = find("[data-direct]"),
    device = find("[data-device]"),
    slider = find("[data-sensitivity]");
  direct.checked = micSettings.direct;
  direct.onchange = () => (micSettings.direct = direct.checked);
  slider.value = micSettings.sensitivity;
  slider.oninput = () => {
    micSettings.sensitivity = Number(slider.value);
    find("output").textContent = slider.value + "%";
  };
  slider.oninput();
  device.onchange = () => (micSettings.device = device.value);
  async function refreshDevices() {
    try {
      const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) =>
          d.kind === "audioinput" && d.deviceId && d.deviceId !== "default",
      );
      device.length = 1;
      inputs.forEach((d, i) =>
        device.add(new Option(d.label || "Mic " + (i + 1), d.deviceId)),
      );
      device.value = micSettings.device;
      if (device.selectedIndex < 0) {
        device.selectedIndex = 0;
        micSettings.device = "";
      }
    } catch {}
  }
  refreshDevices();
  const both = find("[data-both]");
  const loop = find("[data-loop]");
  const phrase = t("Confirm my visit", "विज़िट पक्की करें");
  let stream,
    context,
    recorder,
    frame,
    timeout,
    url,
    recognizer,
    closed = false;
  function lock(value) {
    for (const b of [record, play, hearButton, loop, both]) b.disabled = value;
    for (const control of [direct, device, slider]) control.disabled = value;
    if (!value) refreshDevices();
    audio.pause();
    audio.hidden = value || !url;
  }
  function release() {
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    context?.close().catch(() => {});
    context = null;
    meter.value = 0;
  }
  dismiss = () => {
    if (closed) return;
    closed = true;
    dismiss = null;
    if (recorder?.state === "recording") recorder.stop();
    release();
    recognizer?.abort();
    window.speechSynthesis?.cancel();
    audio.pause();
    if (url) URL.revokeObjectURL(url);
    box.close();
    box.remove();
  };
  find("[data-close]").onclick = dismiss;
  box.oncancel = (e) => {
    e.preventDefault();
    closeCheck();
  };
  record.onclick = async () => {
    lock(true);
    if (url) {
      URL.revokeObjectURL(url);
      url = null;
      audio.removeAttribute("src");
    }
    info.textContent = t("Allow microphone access…", "माइक्रोफ़ोन की अनुमति दें…");
    try {
      context = new AudioContext();
      await context.resume();
      if (closed) return;
      stream = await navigator.mediaDevices.getUserMedia(inputOptions());
      if (closed) {
        release();
        return;
      }
      const analyser = context.createAnalyser();
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize),
        chunks = [];
      let peak = 0;
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = () => {
        release();
        if (closed) return;
        if (chunks.length) {
          url = URL.createObjectURL(
            new Blob(chunks, { type: recorder.mimeType }),
          );
          audio.src = url;
          info.textContent =
            peak >= 3
              ? t(
                  "Input detected. Play the sample to check clarity.",
                  "आवाज़ मिली। रिकॉर्डिंग सुनकर जाँचें।",
                )
              : t(
                  "Very low input. Check mute and the selected microphone.",
                  "आवाज़ बहुत कम है। माइक्रोफ़ोन और म्यूट जाँचें।",
                );
        } else
          info.textContent = t(
            "No audio captured. Try again.",
            "रिकॉर्डिंग नहीं हुई। फिर प्रयास करें।",
          );
        lock(false);
      };
      recorder.start();
      const start = performance.now();
      let last;
      function tick() {
        analyser.getFloatTimeDomainData(samples);
        meter.value = level(samples);
        peak = Math.max(peak, meter.value);
        const left = Math.max(
          0,
          Math.ceil(5 - (performance.now() - start) / 1000),
        );
        if (last !== left)
          info.textContent = t("Recording · ", "रिकॉर्डिंग · ") + left + " s";
        last = left;
        frame = requestAnimationFrame(tick);
      }
      tick();
      timeout = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
        release();
      }, 5000);
    } catch (e) {
      release();
      if (!closed) {
        info.textContent = guidance(e, t);
        lock(false);
      }
    }
  };
  async function run(mode) {
    lock(true);
    const job = (recognizer = new AbortController());
    try {
      if (mode !== "hear") {
        const line =
          mode === "loop"
            ? t("Please say confirm my visit.", "कृपया बोलें, विज़िट पक्की करें।")
            : phrase;
        result.textContent = line;
        const engine = await say(line, locale, job.signal);
        result.textContent = engine + " · " + line;
        if (mode === "play") return;
      }
      let engine;
      const value = await hear(locale, job.signal, (state, source) => {
        engine = source;
        result.textContent =
          source +
          " · " +
          (state === "listening"
            ? t("Listening. Say ", "बोलें ") + phrase
            : t("Processing…", "जाँच जारी…"));
      });
      if (closed) return;
      result.textContent = engine + " · " + t("Heard: ", "सुना: ") + value;
      if (mode === "loop") {
        const ok = /confirm|पक्की|पुष्टि|कन्फर्म/i.test(value);
        const reply = ok
          ? t(
              "I heard your confirmation. This was only a test.",
              "आपकी पुष्टि सुन ली। यह केवल एक जाँच थी।",
            )
          : t("Please try again.", "फिर कोशिश करें।");
        const source = await say(reply, locale, job.signal);
        result.textContent += " · " + source + " · " + reply;
      }
    } catch (e) {
      if (!closed)
        result.textContent +=
          " · " +
          (e.code || e.name === "NotAllowedError"
            ? guidance(e.code || e, t)
            : e.message);
    } finally {
      if (!closed) lock(false);
    }
  }
  both.onclick = async () => {
    lock(true);
    const job = (recognizer = new AbortController()),
      log = find("[data-bilingual]");
    log.textContent = "";
    try {
      for (const [lang, prompt, example, ok, reply] of [
        [
          "en-IN",
          "Please say confirm my visit.",
          "Confirm my visit",
          /confirm/i,
          "I heard your confirmation. This was only a test.",
        ],
        [
          "hi-IN",
          "कृपया बोलें, विज़िट पक्की करें।",
          "विज़िट पक्की करें",
          /पक्की|पुष्टि|कन्फर्म|pakki/i,
          "आपकी पुष्टि सुन ली। यह केवल एक जाँच थी।",
        ],
      ]) {
        if (closed) break;
        let outcome = lang + " · ";
        try {
          result.textContent = prompt;
          await say(prompt, lang, job.signal);
          let engine;
          const transcript = await hear(lang, job.signal, (state, source) => {
            engine = source;
            result.textContent =
              source +
              " · " +
              (state === "listening"
                ? (lang === "hi-IN" ? "बोलें " : "Say ") + example
                : t("Processing…", "जाँच जारी…"));
          });
          if (closed) break;
          outcome += engine + " · " + transcript + " · ";
          result.textContent = outcome;
          const matched =
            ok.test(transcript) && !/don't|not |नहीं|मत /i.test(transcript);
          const speaker = await say(
            matched
              ? reply
              : lang === "hi-IN"
                ? "फिर कोशिश करें।"
                : "Please try again.",
            lang,
            job.signal,
          );
          outcome += matched
            ? t("Matched", "मेल मिला") + " (" + speaker + ")"
            : t("Try again", "फिर प्रयास करें");
        } catch (e) {
          if (closed) break;
          outcome += e.code ? guidance(e.code, t) : e.message;
        }
        log.textContent += outcome + "\n";
      }
    } finally {
      if (!closed) {
        result.textContent = "";
        lock(false);
      }
    }
  };
  play.onclick = () => run("play");
  hearButton.onclick = () => run("hear");
  loop.onclick = () => run("loop");
  box.showModal();
}
