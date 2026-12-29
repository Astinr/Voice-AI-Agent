import assert from "node:assert/strict";
import {
  hear,
  voiceGate,
  micSettings,
  inputOptions,
} from "../public/js/speech.js";
import { speech } from "../src/services/speech.mjs";
globalThis.window = globalThis;
let captures = 0,
  releases = 0,
  attempts = 0;
globalThis.SpeechRecognition = class {
  start() {
    attempts++;
    queueMicrotask(() => this.onerror({ error: "network" }));
  }
  abort() {}
};
Object.defineProperty(globalThis, "navigator", {
  value: {
    mediaDevices: {
      async getUserMedia() {
        captures++;
        return {
          getTracks: () => [
            {
              stop() {
                releases++;
              },
            },
          ],
        };
      },
    },
  },
});
globalThis.AudioContext = class {
  resume() {}
  close() {}
  createMediaStreamSource() {
    return { connect() {}, disconnect() {} };
  }
  createBiquadFilter() {
    return { frequency: {}, connect() {}, disconnect() {} };
  }
  createScriptProcessor() {
    return {
      connect() {
        queueMicrotask(() => {
          for (let n = 0; n < 16 && this.onaudioprocess; n++)
            this.onaudioprocess({
              inputBuffer: {
                getChannelData: () =>
                  new Float32Array(2048).fill(n < 2 ? 0.1 : 0),
              },
            });
        });
      },
      disconnect() {},
    };
  }
};
globalThis.fetch = async (path, opts) => {
  assert.equal(path, "/speech");
  const { audio, language } = JSON.parse(opts.body);
  const wav = Buffer.from(audio, "base64");
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt32LE(40), wav.length - 44);
  return Response.json({ text: language === "hi-IN" ? "पुष्टि" : "confirm" });
};
for (const [language, expected] of [
  ["hi-IN", "पुष्टि"],
  ["en-IN", "confirm"],
]) {
  const phases = [];
  assert.equal(
    await hear(language, new AbortController().signal, (s, e) =>
      phases.push([s, e]),
    ),
    expected,
  );
  assert.deepEqual(phases.at(-2), ["listening", "Gemini"]);
}
assert.equal(attempts, 1);
assert.equal(captures, 2);
assert.equal(releases, 2);
await speech({ audio: "invalid", language: "en-IN" }, (status) =>
  assert.equal(status, 400),
);
console.log(
  "Network recovery, bilingual WAV transport and microphone release passed (mock audio)",
);

const normal = voiceGate(),
  quiet = voiceGate(95);
for (let i = 0; i < 10; i++) assert.equal(normal(0.002), false);
assert.equal(normal(0.04), false);
assert.equal(normal(0), false);
assert.equal(quiet(0.003), false);
assert.equal(quiet(0.003), true);
micSettings.device = "test";
assert.equal(inputOptions().audio.deviceId.exact, "test");
micSettings.direct = true;
Date.now = () => Number.MAX_SAFE_INTEGER;
assert.equal(
  await hear("en-IN", new AbortController().signal, () => {}),
  "confirm",
);
assert.equal(attempts, 1);
console.log(
  "Quiet voice, single click, device selection and direct Gemini passed",
);

import { silenceSamples } from "../public/js/speech.js";
assert.ok(silenceSamples(15000, 60000) > silenceSamples(0, 60000));
assert.ok(silenceSamples(0, 80000) > silenceSamples(0, 60000));
assert.equal(silenceSamples(50000, 80000), 38400);
console.log("Adaptive silence timing passed");
