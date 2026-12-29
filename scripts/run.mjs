import { graph, cases } from "../src/agents/index.mjs";
import {
  open,
  close,
  q,
  logs,
  run,
  read,
  processCall,
} from "../src/services/dispatch.mjs";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
try {
  await open();
  const results = [];
  for (const [index, [key, text]] of cases.entries()) {
    const id = index + 1;
    const s = await processCall(id, key, text);
    const { action, reason } = s;
    results.push({
      id,
      key,
      text,
      action,
      reason,
      answer: s.answer,
      fill: s.fill,
    });
    console.log(id, action, reason);
  }
  const schedule = await q(read("schedule.sql"));
  console.table(schedule);
  await assert.rejects(
    q("INSERT INTO schedule(visit,tech,slot) VALUES(9,1,'09:00')"),
    (e) => e.code === "23505",
  );
  const human = await logs
    .find({ run, human: true })
    .project({ _id: 0, id: 1 })
    .toArray();
  const sample = await logs.findOne({ run, id: 6 });
  assert.deepEqual(human.map((x) => x.id).sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(schedule.find((r) => r.customer === "Home 11").slot, "14:00");
  assert.equal(
    (await q("SELECT blocked FROM customers WHERE id=8"))[0].blocked,
    true,
  );
  assert.equal(results[9].action, "book");
  assert.match(results[6].answer, /do not know/);
  for (const [i, pattern] of [
    /Invalid/,
    /No answer/,
    /withdrawn/,
    /Clarify/,
    /full/,
    /Urgent/,
    /estimate/,
    /No further/,
  ].entries())
    assert.match(results[i].reason, pattern);
  const ask = (text) => graph.invoke({ key: "1", text, full: [] });
  assert.match((await ask("What is the visit fee?")).answer, /299/);
  assert.equal(
    (await graph.invoke({ key: "3", text: "AC leak | Park | 14:00", full: [] }))
      .action,
    "book",
  );
  writeFileSync(
    new URL("../reports/results.json", import.meta.url),
    JSON.stringify(
      { results, schedule, human, sample, duplicate: "rejected 23505" },
      null,
      2,
    ),
  );
  console.log("All checks passed");
} finally {
  await close();
}
