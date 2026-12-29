import assert from "node:assert/strict";
import { open, close, q, logs, run, processCall } from "../src/services/dispatch.mjs";
import { apply } from "../src/services/schedule.mjs";
import { retrieve } from "../src/services/retrieval.mjs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
delete process.env.DATABASE_URL;
delete process.env.MONGO_URL;
delete process.env.OPENAI_API_KEY;
process.env.RELAY_DATA_DIR = mkdtempSync(join(tmpdir(), "relay-test-"));
try {
  await open(true);
  assert.match((await retrieve("Can I pay using UPI?")).answer, /cash/);
  assert.match((await retrieve("जाँच कितनी है?")).answer, /299/);
  assert.equal(await retrieve("repair cost?"), null);
  const r = await processCall(5, "3", "Leak | Park | 09:00");
  assert.deepEqual(r.alternatives, ["11:00", "16:00"]);
  const item = await logs.findOne({ run, id: 5 });
  await assert.rejects(
    apply(
      5,
      { action: "book", details: { slot: "09:00" } },
      { item, note: "full" },
    ),
  );
  await apply(
    5,
    { action: "book", details: { slot: "16:00" } },
    { item, note: "verified" },
  );
  await processCall(8, "1", "Do not call me again");
  await close();
  await open(true);
  assert.equal(
    (await logs.findOne({ run, id: 5 })).resolution.note,
    "verified",
  );
  assert.equal(
    (await q("SELECT slot FROM schedule WHERE visit=5"))[0].slot,
    "16:00",
  );
  assert.equal(
    (await q("SELECT slot FROM schedule WHERE visit=11"))[0].slot,
    "11:00",
  );
  assert.equal(
    (await q("SELECT blocked FROM customers WHERE id=8"))[0].blocked,
    true,
  );
  console.log(
    "Restart, review, conflict rollback, standby, suppression and retrieval passed",
  );
} finally {
  await close();
}
