import assert from "node:assert/strict";
import { guidance, level } from "../public/js/microphone.js";
import { converse } from "../public/js/voice.js";
const t = (a) => a;
assert.equal(level(new Float32Array(32)), 0);
assert.ok(level(new Float32Array([0.06, -0.06])) > 0);
assert.match(guidance("not-allowed", t), /Allow/);
assert.match(guidance("network", t), /connection/);
globalThis.window = globalThis;
globalThis.document = {
  querySelector: () => ({ classList: { add() {}, remove() {} } }),
};
globalThis.SpeechSynthesisUtterance = class {};
globalThis.speechSynthesis = {
  speak(msg) {
    queueMicrotask(() => msg.onend());
  },
  cancel() {},
};
for (const [code, total] of [
  ["no-speech", 2],
  ["network", 1],
  ["not-allowed", 1],
]) {
  let attempts = 0;
  const output = {};
  globalThis.SpeechRecognition = class {
    start() {
      attempts++;
      queueMicrotask(() => {
        this.onerror({ error: code });
        this.onend?.();
      });
    }
    abort() {}
  };
  await converse({
    button: {},
    output,
    t,
    locale: "en-IN",
    submit() {
      throw Error("Unexpected submission");
    },
  });
  assert.equal(attempts, total);
  assert.ok(output.textContent.includes(guidance(code, t)));
}
console.log("Input level, silence retry, permission and network checks passed");

