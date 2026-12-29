import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { MongoClient } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
export const read = (f) =>
  readFileSync(new URL("../../sql/" + f, import.meta.url), "utf8");

let db, local, mongo, persistent;
export let logs, run;
export const q = async (sql, ...args) => (await db.query(sql, args)).rows;
export async function open(persist = false) {
  persistent = persist;
  const root = resolve(process.env.RELAY_DATA_DIR || ".relay");
  const external = persist && process.env.DATABASE_URL;
  if (persist) mkdirSync(resolve(root, "mongo"), { recursive: true });
  db = external
    ? new pg.Client({ connectionString: external })
    : new PGlite(persist ? resolve(root, "postgres") : undefined);
  if (external) await db.connect();
  const exec = (sql) => (external ? db.query(sql) : db.exec(sql));
  if (persist) {
    await exec(
      "CREATE SCHEMA IF NOT EXISTS relay_dispatch; SET search_path TO relay_dispatch;",
    );
    if (
      external &&
      !(await q("SELECT pg_try_advisory_lock(884621) AS locked"))[0].locked
    )
      throw Error("Another dispatch server is active");
  }
  if (!(await q("SELECT to_regclass('relay_outbox') AS name"))[0].name) {
    const sql = read("schema.sql");
    await exec(
      "BEGIN;" +
        (persist ? sql.replaceAll("CREATE TEMP TABLE", "CREATE TABLE") : sql) +
        " CREATE TABLE relay_outbox(seq bigserial PRIMARY KEY,ticket text UNIQUE,doc jsonb, sent boolean DEFAULT false); CREATE TABLE relay_config(id text); COMMIT;",
    );
  }
  let [config] = await q("SELECT id FROM relay_config");
  if (!config)
    [config] = await q(
      "INSERT INTO relay_config VALUES ($1) RETURNING id",
      crypto.randomUUID(),
    );
  run = config.id;
  const uri = persist && process.env.MONGO_URL;
  if (!uri)
    local = await MongoMemoryServer.create({
      binary: { version: "8.0.12" },
      instance: persist
        ? { dbPath: resolve(root, "mongo"), storageEngine: "wiredTiger" }
        : {},
    });
  mongo = new MongoClient(uri || local.getUri());
  await mongo.connect();
  logs = mongo.db("repair_demo").collection("calls");
  await logs.createIndex({ run: 1, ticket: 1 });
  // Rebuild the small mock log from committed SQL snapshots after an abrupt exit.
  if (persist) await q("UPDATE relay_outbox SET sent=false WHERE sent");
  await flush();
}
export async function save(doc) {
  await q(
    "INSERT INTO relay_outbox(ticket,doc) VALUES($1,$2::jsonb) ON CONFLICT(ticket) DO UPDATE SET doc=excluded.doc,sent=false",
    doc.ticket,
    JSON.stringify(doc),
  );
}
export async function flush() {
  for (const { ticket, doc, seq } of await q(
    "SELECT * FROM relay_outbox WHERE NOT sent ORDER BY seq",
  )) {
    await logs.replaceOne(
      { run, ticket },
      { ...doc, seq: Number(seq) },
      { upsert: true, writeConcern: { w: 1, j: true } },
    );
    await q("UPDATE relay_outbox SET sent=true WHERE ticket=$1", ticket);
  }
}
export async function close() {
  await mongo?.close();
  await local?.stop({ doCleanup: !persistent });
  if (db instanceof pg.Client) await db.end();
  else await db?.close();
}

export async function health() {
  const [sql, documents] = await Promise.allSettled([
    q("SELECT 1"),
    mongo.db("repair_demo").command({ ping: 1 }, { timeoutMS: 3000 }),
  ]);
  return {
    postgres: sql.status === "fulfilled",
    mongo: documents.status === "fulfilled",
    checkedAt: new Date(),
  };
}
export async function resetSimulation() {
  await flush();
  const next = crypto.randomUUID();
  await q("BEGIN");
  try {
    await q(
      "CREATE TABLE IF NOT EXISTS relay_archive(id text PRIMARY KEY,saved timestamptz DEFAULT now(),snapshot jsonb)",
    );
    const snapshot = {};
    for (const table of [
      "schedule",
      "responses",
      "visits",
      "waiting_list",
      "customers",
      "technicians",
      "relay_outbox",
    ]) {
      snapshot[table] = await q("SELECT * FROM " + table);
    }
    await q(
      "INSERT INTO relay_archive(id,snapshot) VALUES($1,$2::jsonb)",
      run,
      JSON.stringify(snapshot),
    );
    for (const table of Object.keys(snapshot)) await q("DELETE FROM " + table);
    for (const statement of read("schema.sql")
      .split(";")
      .map((x) => x.trim())
      .filter((x) => x.startsWith("INSERT INTO")))
      await q(statement);
    await q("UPDATE relay_config SET id=$1", next);
    await q("COMMIT");
    run = next;
  } catch (error) {
    await q("ROLLBACK");
    throw error;
  }
}
