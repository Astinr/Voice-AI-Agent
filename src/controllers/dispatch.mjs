import { speech } from "../services/speech.mjs";
import { resetSimulation } from "../database/store.mjs";
import { understand } from "../services/dialog.mjs";
import { provider } from "../services/provider.mjs";

import { reviewers } from "../../public/js/callTools.js";
import { choices, apply } from "../services/schedule.mjs";
import { flush, save } from "../database/store.mjs";
import { q, logs, run, processCall } from "../services/dispatch.mjs";
import { cases, graph } from "../agents/index.mjs";
import { z } from "zod";
const dateField = (z) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional();
async function dates() {
  return (
    await q(
      "SELECT (current_date+i)::text AS day FROM generate_series(1,7) i ORDER BY i",
    )
  ).map((x) => x.day);
}
const input = z.object({
  id: z.number().int().min(1).max(14),
  key: z.enum(["1", "2", "3", "7"]).nullable(),
  retry: z.string().uuid().optional(),
  day: dateField(z),
  language: z.enum(["hi", "en", "hinglish"]).optional(),
  confidence: z.number().min(0).max(1).optional(),
  durationMs: z.number().int().min(0).max(86400000).optional(),
  turns: z.array(z.string().max(1000)).max(20).optional(),
  text: z.string().max(1500),
});
const review = z.object({
  day: dateField(z),
  ticket: z.string().uuid(),
  action: z.enum(["hold", "cancel", "book"]).default("hold"),
  slot: z.string().optional(),
  note: z.string().trim().min(1).max(500),
});
export async function state() {
  await flush();
  const schedule = await q(
    "SELECT s.day::text AS day, visit AS id, t.name AS tech,slot,status,blocked FROM schedule s JOIN technicians t ON t.id=s.tech JOIN customers c ON c.id=s.visit ORDER BY visit",
  );
  const calls = await logs.find({ run }).sort({ seq: -1 }).toArray();
  return {
    run,
    days: await dates(),
    day: schedule[0]?.day || (await dates())[0],
    schedule,
    calls,
    live: provider() !== "local",
    provider: provider(),
    waiting: Number(
      (
        await q("SELECT count(*) AS n FROM waiting_list WHERE status='ready'")
      )[0].n,
    ),
  };
}
export async function post(path, body, send) {
  if (path === "/speech") return speech(body, send);
  if (body.run && body.run !== run)
    return send(409, { error: "Simulation changed. Please refresh." });
  if (path === "/scenario") {
    const n = z.number().int().min(1).max(cases.length).parse(body.number);
    const [key, text] = cases[n - 1];
    // Exercise the actual decision graph without dispatching or saving a call.
    const { action, reason, engine, warning, answer } = await graph.invoke(
      { id: n, key, text, full: n === 5 ? ["09:00"] : [] },
      { runName: "Scenario " + n },
    );
    const expected = [
      /Invalid/,
      /No answer/,
      /withdrawn/,
      /Clarify/,
      /slot full/,
      /Urgent/,
      /estimate/,
      /No further/,
    ];
    const passed =
      action === (n === 8 ? "suppress" : "human") &&
      expected[n - 1].test(reason);
    return send(200, {
      passed,
      action,
      reason,
      engine: engine || "keypad",
      warning,
      answer,
    });
  }
  if (path === "/reset") {
    if (body.confirm !== true || body.run !== run)
      return send(409, { error: "Confirmation required" });
    await resetSimulation();
  } else if (path === "/understand") {
    const turn = z
      .object({
        text: z.string().trim().min(1).max(1500),
        field: z.enum(["problem", "landmark", "slot"]).optional(),
        language: z.enum(["hi", "en", "hinglish"]).optional(),
        known: z
          .object({
            problem: z.string().max(800).nullish(),
            landmark: z.string().max(650).nullish(),
            slot: z.enum(["09:00", "11:00", "14:00", "16:00"]).nullish(),
          })
          .optional(),
      })
      .parse(body);
    return send(200, await understand(turn));
  } else if (path === "/call") {
    const {
      id,
      key,
      text,
      turns,
      retry,
      durationMs,
      language,
      day,
      confidence,
    } = input.parse(body);
    const { schedule, calls } = await state();
    if (day && (!(await dates()).includes(day) || key !== "3"))
      return send(400, { error: "Choose a future date for rescheduling." });
    const previous = retry
      ? calls.find(
          (c) =>
            c.ticket === retry &&
            c.id === id &&
            c.key === null &&
            c.human &&
            !c.resolution,
        )
      : null;
    if (retry && !previous)
      return send(409, { error: "Retry unavailable. Refresh the dashboard." });
    if (
      !schedule.some((x) => x.id === id && !x.blocked) ||
      calls.some(
        (c) => c.id === id && c.human && !c.resolution && c.ticket !== retry,
      )
    )
      return send(409, { error: "Visit unavailable. Check the review queue." });
    await processCall(
      id,
      key,
      text,
      turns,
      previous,
      durationMs,
      language,
      day,
      confidence,
    );
  } else if (path === "/assign") {
    const { ticket, assignee } = z
      .object({
        ticket: z.string().uuid(),
        assignee: z.enum([...reviewers, ""]),
      })
      .parse(body);
    await flush();
    const item = await logs.findOne({
      run,
      ticket,
      human: true,
      resolution: { $exists: false },
    });
    if (!item) return send(409, { error: "Review already closed." });
    const { _id, ...doc } = item;
    await save({
      ...doc,
      assignee,
      assignments: [
        ...(doc.assignments || []),
        { name: assignee, at: new Date() },
      ],
    });
  } else if (path === "/resolve") {
    const { ticket, note, action, slot, day } = review.parse(body);
    const item = await logs.findOne({
      run,
      ticket,
      human: true,
      resolution: { $exists: false },
    });
    if (!item) return send(409, { error: "Review already closed." });
    if (
      action === "book" &&
      (item.action === "suppress" ||
        (day && !(await dates()).includes(day)) ||
        !(await choices(item.id, day)).some((x) => x.slot === slot))
    )
      return send(409, { error: "Time unavailable or contact blocked." });
    await apply(item.id, { action, day, details: { slot } }, { item, note });
  } else if (path === "/batch") {
    if (await logs.countDocuments({ run }))
      return send(409, { error: "Start a new session for the sample batch." });
    for (const [i, [key, text]] of cases.entries())
      await processCall(i + 1, key, text);
  } else return send(404, {});
  send(200, await state());
}
