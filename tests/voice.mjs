import assert from "node:assert/strict";
import { converse } from "../public/js/voice.js";
globalThis.document = {
  querySelector: () => ({ classList: { add() {}, remove() {} } }),
};
globalThis.SpeechSynthesisUtterance = class {};
globalThis.window = globalThis;
globalThis.speechSynthesis = {
  speak(msg) {
    queueMicrotask(() => msg.onend());
  },
  cancel() {},
};
async function simulate(answers, locale = "en-IN") {
  globalThis.SpeechRecognition = class {
    start() {
      const row = [{ transcript: answers.shift() }];
      row.isFinal = true;
      queueMicrotask(() => this.onresult({ results: [row], resultIndex: 0 }));
    }
    stop() {}
    abort() {}
  };
  let outcome;
  await converse({
    button: {},
    output: {},
    locale,
    t: (a, b) => (locale === "hi-IN" ? b : a),
    submit: (...args) => (outcome = args),
  });
  return outcome?.slice(0, 2);
}
assert.deepEqual(await simulate(["confirm", "AC leak", "Park", "four PM"]), [
  "1",
  "AC leak | Park | 16:00",
]);
assert.deepEqual(
  await simulate(["समय बदलें", "फ्रिज बंद", "मंदिर", "नौ बजे"], "hi-IN"),
  ["3", "फ्रिज बंद | मंदिर | 09:00"],
);
assert.deepEqual(await simulate(["cancel", "yes"]), ["2", ""]);
assert.equal(await simulate(["cancel", "no"]), undefined);
assert.deepEqual(await simulate(["confirm", "burning smell"]), [
  "1",
  "burning smell",
]);
assert.deepEqual(
  await simulate(["विज़िट पक्की करें", "फ्रिज बंद", "मंदिर", "नौ बजे"], "hi-IN"),
  ["1", "फ्रिज बंद | मंदिर | 09:00"],
);
console.log("Simulated voice turns passed");

// Keep playback pending until an interim result interrupts it.
let playing = false,
  interrupted = 0,
  partialSeen = false,
  submitted;
speechSynthesis.speak = () => {
  playing = true;
};
speechSynthesis.cancel = () => {
  if (playing) interrupted++;
  playing = false;
};
const replies = ["cancel", "yes"];
globalThis.SpeechRecognition = class {
  start() {
    const transcript = replies.shift();
    queueMicrotask(() => {
      const row = [{ transcript: transcript.slice(0, 2) }];
      row.isFinal = false;
      this.onresult({ results: [row], resultIndex: 0 });
      row[0] = { transcript, confidence: replies.length ? 0.94 : 0.46 };
      row.isFinal = true;
      this.onresult({ results: [row], resultIndex: 0 });
    });
  }
  abort() {}
};
await converse({
  barge: true,
  button: {},
  output: {
    set textContent(v) {
      if (v.endsWith("\nca")) partialSeen = true;
    },
  },
  locale: "en-IN",
  t: (a) => a,
  submit: (...args) => (submitted = args),
});
assert.equal(interrupted, 2);
assert.ok(partialSeen);
assert.equal(submitted[4], 0.46);
console.log(
  "Playback interruption, interim text and minimum confidence passed",
);
