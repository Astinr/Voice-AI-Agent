import { q, save, flush, run } from "../database/store.mjs";
import { slots } from "../agents/graph.mjs";
export async function choices(id, day) {
  const occupied = await q(
    "SELECT tech,slot,status FROM schedule WHERE visit<>$1 AND day=COALESCE($2::date,(SELECT day FROM schedule WHERE visit=$1))",
    id,
    day || null,
  );
  const load = (t) =>
    occupied
      .filter((x) => x.tech === t)
      .reduce((n, x) => n + (x.status === "hold" ? 1 : 2), 0);
  return slots
    .map((slot) => ({
      slot,
      tech: [1, 2, 3]
        .filter((t) => !occupied.some((x) => x.tech === t && x.slot === slot))
        .sort((a, b) => load(a) - load(b))[0],
    }))
    .filter((x) => x.tech);
}
export async function apply(id, s, review = null, previous = null) {
  const { action, details } = s;
  await q("BEGIN");
  try {
    if (!review)
      await q(
        "INSERT INTO responses VALUES($1,$2,$3)",
        id,
        s.key ?? "no answer",
        s.text,
      );
    if (!s.verifyOnly && ["human", "suppress"].includes(action))
      await q("UPDATE schedule SET status='hold' WHERE visit=$1", id);
    if (action === "suppress")
      await q("UPDATE customers SET blocked=true WHERE id=$1", id);
    if (action === "cancel" || action === "book") {
      const [old] = await q(
        "DELETE FROM schedule WHERE visit=$1 RETURNING tech,slot,day::text AS day",
        id,
      );
      const target = s.day || old.day;
      const moved = target !== old.day || old.slot !== details?.slot;
      if (action === "book") {
        const choice = (await choices(id, target)).find(
          (x) => x.slot === details.slot,
        );
        if (!choice) throw Error("Time unavailable");
        const tech = !moved ? old.tech : choice.tech;
        await q("UPDATE visits SET day=$1 WHERE id=$2", target, id);
        s.assignment = {
          day: target,
          tech,
          slot: details.slot,
          reason: !moved
            ? "Kept existing technician"
            : "Lowest weighted workload among available technicians",
        };
        await q(
          "INSERT INTO schedule(visit,tech,slot,day,status) VALUES($1,$2,$3,$4,'confirmed')",
          id,
          tech,
          details.slot,
          target,
        );
      }
      if (action === "cancel" || moved) {
        const [next] = await q(
          "SELECT customer FROM waiting_list WHERE status='ready' ORDER BY position LIMIT 1 FOR UPDATE",
        );
        if (next) {
          await q(
            "INSERT INTO visits(id,customer,day) VALUES($1,$1,$2)",
            next.customer,
            old.day,
          );
          await q(
            "UPDATE waiting_list SET status='assigned' WHERE customer=$1",
            next.customer,
          );
          await q(
            "INSERT INTO schedule(visit,tech,slot,day,status) VALUES($1,$2,$3,$4,'waitlist')",
            next.customer,
            old.tech,
            old.slot,
            old.day,
          );
          s.fill = {
            customer: next.customer,
            reason: "First preapproved standby for released slot",
          };
        }
      }
    }

    if (previous) {
      const { _id, ...original } = previous;
      await save({
        ...original,
        resolution: {
          action: "retry",
          note: "Retry completed",
          at: new Date(),
        },
      });
      s.retryOf = previous.ticket;
    }
    if (review) {
      const { _id, ...original } = review.item;
      await save({
        ...original,
        resolution: {
          note: review.note,
          action,
          assignment: s.assignment,
          fill: s.fill,
          at: new Date(),
        },
      });
    } else
      await save({
        run,
        ...s,
        ticket: crypto.randomUUID(),
        created: new Date(),
        human: ["human", "suppress"].includes(action),
      });
    await q("COMMIT");
  } catch (e) {
    await q("ROLLBACK");
    throw e;
  }
  await flush();
}
