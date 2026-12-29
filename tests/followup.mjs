import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { open, close, logs, run, q, processCall } from "../src/services/dispatch.mjs";
import { apply } from "../src/services/schedule.mjs";
import { followup } from "../src/services/followup.mjs";
import { translatePrompt, timeline } from "../public/js/transcript.js";
delete process.env.OPENAI_API_KEY;
delete process.env.DATABASE_URL;
delete process.env.MONGO_URL;
process.env.RELAY_DATA_DIR = mkdtempSync(join(tmpdir(), "relay-followup-"));
const get = (id) => logs.findOne({ run, id });
try {
  await open(true);
  for (const id of [1, 2, 3]) await processCall(id, null, "");
  await q("UPDATE customers SET blocked=true WHERE id=2");
  await apply(3, { action: "hold" }, { item: await get(3), note: "checked" });
  const now = Date.parse((await get(1)).retryAt);
  await followup(now - 1);
  assert.equal((await get(1)).followup, undefined);
  await close();
  await open(true);
  await followup(now + 10000);
  const message = (await get(1)).followup;
  assert.ok(message.en && message.hi);
  await followup(now + 60000);
  assert.equal((await get(1)).followup.at, message.at);
  assert.equal((await get(2)).followup, undefined);
  assert.equal((await get(3)).followup, undefined);
  assert.match(timeline(await get(3), (a) => a).at(-1), /Closed/);
  assert.equal(
    translatePrompt("What landmark is nearby?", (a, b) => b),
    "पास में कौन सी जगह है?",
  );
  assert.equal(
    (await processCall(4, "1", "जलने की गंध")).details.intent,
    "urgent",
  );
  assert.equal(
    (await processCall(6, "1", "Fridge smells burnt")).details.intent,
    "urgent",
  );
  console.log(
    "One-time follow-up, restart, blocked and closed cases, bilingual prompts, alerts passed",
  );
} finally {
  await close();
}
