import { q, logs, run, flush, save } from "../database/store.mjs";
export function due(c, now = Date.now()) {
  return (
    c.human &&
    c.key === null &&
    !c.retryOf &&
    !c.resolution &&
    !c.followup &&
    Date.parse(c.retryAt) <= now
  );
}
// The simulator's outbound channel is the local call log. No reply is inferred.
export async function followup(now = Date.now()) {
  await flush();
  const candidates = await logs
    .find({
      run,
      key: null,
      retryAt: { $exists: true },
      resolution: { $exists: false },
      followup: { $exists: false },
    })
    .toArray();
  for (const { _id, ...c } of candidates) {
    if (!due(c, now)) continue;
    const [snapshot] = await q(
      "SELECT doc FROM relay_outbox WHERE ticket=$1",
      c.ticket,
    );
    if (!snapshot || !due(snapshot.doc, now)) continue;
    const [visit] = await q(
      "SELECT s.day::text AS day FROM schedule s JOIN visits v ON v.id=s.visit JOIN customers c ON c.id=v.customer WHERE s.visit=$1 AND NOT c.blocked AND s.status=$2 AND s.day>=current_date",
      c.id,
      "hold",
    );
    if (!visit) continue;
    await save({
      ...snapshot.doc,
      followup: {
        at: new Date(now),
        channel: "simulation",
        en:
          "We missed you. Please confirm, cancel or reschedule your repair visit on " +
          visit.day +
          ".",
        hi:
          visit.day +
          " की मरम्मत विज़िट के लिए संपर्क नहीं हो पाया। कृपया पुष्टि करें, रद्द करें या समय बदलें।",
      },
    });
  }
  await flush();
}
