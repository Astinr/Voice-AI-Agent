export * from "../database/store.mjs";
import { graph, slots } from "../agents/index.mjs";
import { choices, apply } from "./schedule.mjs";
export async function processCall(
  id,
  key,
  text,
  turns,
  previous,
  durationMs,
  language,
  day,
  confidence,
) {
  const available = await choices(id, day);
  const full = slots.filter((s) => !available.some((x) => x.slot === s));
  const started = performance.now();
  const result = await graph.invoke(
    { id, key, text, full },
    { runName: "Repair " + id },
  );
  result.decisionMs = Math.round(performance.now() - started);
  if (confidence !== undefined) result.confidence = confidence;
  const replies = turns?.filter((_, i) => i % 2 === 1) || [];
  const uncertain =
    confidence < 0.65 ||
    [text, ...replies].some((v) =>
      /\b(maybe|unsure|not sure|not certain|do not confirm|don't confirm)\b|शायद|पता नहीं|पक्का नहीं/i.test(
        v,
      ),
    );
  // Never replace emergency or do-not-call decisions.
  if (uncertain && ["book", "cancel"].includes(result.action)) {
    result.action = "human";
    result.reason = "Uncertain reply. Verify with customer.";
    result.verifyOnly = true;
    result.transcript = [...(result.transcript || []), result.reason];
  }
  if (day) result.day = day;
  result.language = language || (/[ऀ-ॿ]/.test(text) ? "hi" : "en");
  if (result.reason.includes("slot full"))
    result.alternatives = available
      .map((x) => x.slot)
      .sort(
        (a, b) =>
          Math.abs(parseInt(a) - parseInt(result.details.slot)) -
          Math.abs(parseInt(b) - parseInt(result.details.slot)),
      );
  if (key === null && !previous)
    result.retryAt = new Date(Date.now() + 900000).toISOString();
  if (durationMs !== undefined) result.durationMs = durationMs;
  if (previous?.assignee && result.action === "human")
    result.assignee = previous.assignee;
  if (turns) result.turns = turns;
  await apply(id, result, null, previous);
  return result;
}
