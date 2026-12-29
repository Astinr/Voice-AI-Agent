import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const child = spawn(process.execPath, ["server.mjs"], {
  stdio: ["pipe", "pipe", "inherit", "ipc"],
  env: {
    ...process.env,
    OPENAI_API_KEY: "",
    MONGO_URL: "",
    DATABASE_URL: "",
    PORT: "0",
    RELAY_DATA_DIR: mkdtempSync(join(tmpdir(), "relay-api-")),
  },
});
try {
  const url = await new Promise((ok, fail) => {
    child.stdout.on("data", (chunk) => {
      if (chunk.toString().includes("http"))
        ok(chunk.toString().trim().split(" ").at(-1));
    });
    child.on("exit", () => fail(Error("Server stopped")));
  });
  const request = async (path, body) =>
    fetch(
      url + path,
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
  for (const path of [
    "/",
    "/js/history.js",
    "/js/app.js",
    "/js/speech.js",
    "/css/style.css",
    "/css/ui.css",
    "/assets/relay.svg",
    "/history.js",
    "/voice.js",
    "/analytics.js",
    "/app.js",
    "/style.css",
  ])
    assert.equal((await request(path)).status, 200);
  const before = await (await request("/state")).json();
  for (let number = 1; number <= 8; number++) {
    const test = await (await request("/scenario", { number })).json();
    assert.equal(test.passed, true, "scenario " + number + " " + test.reason);
  }
  const preview = await (await request("/state")).json();
  assert.deepEqual(preview.calls, before.calls);
  assert.deepEqual(preview.schedule, before.schedule);
  const batch = await (await request("/batch", {})).json();
  assert.equal(batch.calls.length, 10);
  const ticket = batch.calls.find((c) => c.id === 5).ticket;
  const assigned = await (
    await request("/assign", { ticket, assignee: "Riya" })
  ).json();
  assert.equal(
    assigned.calls.find((c) => c.ticket === ticket).assignee,
    "Riya",
  );
  const change = { ticket, note: "Confirmed", action: "book", slot: "09:00" };
  assert.equal((await request("/resolve", change)).status, 409);
  change.slot = "16:00";
  const updated = await (await request("/resolve", change)).json();
  assert.equal(updated.schedule.find((x) => x.id === 5).slot, "16:00");
  assert.equal((await request("/resolve", change)).status, 409);
  const call = await (
    await request("/call", {
      key: "1",
      id: 10,
      text: "What is the visit fee?",
      turns: ["test"],
      durationMs: 12345,
    })
  ).json();
  assert.equal(call.calls[0].durationMs, 12345);
  assert.match(call.calls[0].answer, /299/);
  assert.equal(call.calls[0].turns[0], "test");

  const retry = batch.calls.find((c) => c.id === 2).ticket;
  const attempt = { id: 2, key: null, text: "", retry };
  assert.equal((await request("/call", { ...attempt, id: 8 })).status, 409);
  assert.equal(
    (
      await request("/call", {
        ...attempt,
        id: 8,
        retry: batch.calls.find((c) => c.id === 8).ticket,
      })
    ).status,
    409,
  );
  const after = await (await request("/call", attempt)).json();
  assert.equal(after.calls[0].retryOf, retry);
  assert.equal(
    after.calls.find((c) => c.ticket === retry).resolution.action,
    "retry",
  );
  assert.equal(
    after.calls.filter((c) => c.id === 2 && !c.resolution).length,
    1,
  );
  assert.equal((await request("/call", attempt)).status, 409);
  const health = await (await request("/health")).json();
  assert.equal(health.postgres && health.mongo, true);
  const first = await (
    await request("/understand", { text: "Mera AC kharab hai" })
  ).json();
  assert.equal(first.detected, "hinglish");
  assert.deepEqual(first.missing, ["landmark", "slot"]);
  const second = await (
    await request("/understand", {
      known: first.memory,
      field: "landmark",
      text: "SBI Bank",
    })
  ).json();
  assert.deepEqual(second.missing, ["slot"]);
  const third = await (
    await request("/understand", {
      known: second.memory,
      field: "slot",
      text: "shaam ko chaar baje",
    })
  ).json();
  assert.deepEqual(third.memory, {
    problem: "Mera AC kharab hai",
    landmark: "SBI Bank",
    slot: "16:00",
  });
  const day = batch.days[1];
  const moved = await (
    await request("/call", {
      id: 11,
      key: "3",
      text: "Fan broken | Park | 09:00",
      day,
    })
  ).json();
  assert.equal(moved.schedule.find((x) => x.id === 11).day, day);
  assert.equal(moved.schedule.find((x) => x.id === 11).slot, "09:00");
  assert.equal(moved.schedule.filter((x) => x.slot === "09:00").length, 4);
  assert.equal((await request("/reset", { run: batch.run })).status, 409);
  const reset = await (
    await request("/reset", { confirm: true, run: batch.run })
  ).json();
  assert.equal(reset.calls.length, 0);
  assert.equal(reset.schedule.length, 10);
  assert.notEqual(reset.run, batch.run);
  assert.equal(
    (await request("/call", { run: batch.run, id: 1, key: null, text: "" }))
      .status,
    409,
  );
  const checked = async (body) => (await request("/call", body)).json();
  const confirmed = await checked({
    id: 1,
    key: "1",
    text: "Fan broken | Park | 09:00",
  });
  const uncertain = await checked({
    id: 1,
    key: "2",
    text: "",
    confidence: 0.4,
  });
  assert.equal(uncertain.calls[0].action, "human");
  assert.equal(uncertain.calls[0].verifyOnly, true);
  assert.deepEqual(confirmed.schedule, uncertain.schedule);
  assert.ok(Number.isFinite(uncertain.calls[0].decisionMs));
  const urgent = await checked({
    id: 2,
    key: "1",
    text: "Burning smell",
    confidence: 0.2,
  });
  assert.match(urgent.calls[0].reason, /Urgent/);
  console.log("Verified low confidence handoff and urgent routing");
  console.log("Health, dialogue, dates and reset passed");

  console.log("Dashboard endpoints and retry safeguards passed");
} finally {
  if (child.connected) child.send("shutdown");
}
