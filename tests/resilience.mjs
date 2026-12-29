import assert from "node:assert/strict";
import { retryTransient } from "../src/services/resilience.mjs";
import { detect, timeFrom } from "../public/js/language.js";
for (const status of [429, 503, 401]) {
  let attempts = 0;
  await retryTransient(
    async () => {
      attempts++;
      return new Response(null, { status });
    },
    async () => {},
  );
  assert.equal(attempts, status === 401 ? 1 : 3);
}
let attempts = 0;
await assert.rejects(
  retryTransient(
    async () => {
      attempts++;
      throw new TypeError("offline");
    },
    async () => {},
  ),
);
assert.equal(attempts, 3);
assert.equal(detect("मेरा फ्रिज बंद है"), "hi");
assert.equal(detect("My refrigerator is leaking"), "en");
assert.equal(timeFrom("around 4"), null);
assert.equal(timeFrom("four PM"), "16:00");
console.log("Retries and language detection passed");
