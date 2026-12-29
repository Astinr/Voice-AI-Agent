import {
  filterCalls,
  csv,
  retryTime,
  duration,
  recordMic,
} from "../public/js/callTools.js";
import assert from "node:assert/strict";
const c = {
  id: 2,
  key: null,
  created: new Date(Date.now() - 920000).toISOString(),
  text: "=test",
  transcript: ["हिन्दी"],
  durationMs: 62500,
};
assert.equal(duration(c), "01:02");
assert.equal(filterCalls([c], "Diya", "due").length, 1);
assert.equal(filterCalls([c], "washing machine", "all").length, 0);
assert.equal(retryTime({ ...c, resolution: { action: "hold" } }), null);
assert.equal(retryTime({ ...c, retryOf: "abc" }), null);
assert.ok(csv([{ ...c, reason: "=cmd" }]).includes("'=cmd"));
let stopped = false;
globalThis.window = globalThis;
Object.defineProperty(globalThis, "navigator", {
  value: {
    mediaDevices: {
      getUserMedia: async () => ({
        getTracks: () => [
          {
            stop() {
              stopped = true;
            },
          },
        ],
      }),
    },
  },
  configurable: true,
});
globalThis.MediaRecorder = class {
  start() {}
  stop() {
    this.ondataavailable({ data: new Blob(["audio"]) });
    this.onstop();
  }
};
const finish = await recordMic();
assert.equal((await finish()).size, 5);
assert.equal(stopped, true);
console.log("Filters, CSV, duration, retry deadlines and mock recorder passed");
