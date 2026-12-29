import { graph, cases } from "../src/agents/index.mjs";
import { traceable } from "langsmith/traceable";
import { Client } from "langsmith";
if (!process.env.LANGSMITH_API_KEY || process.env.LANGSMITH_TRACING !== "true")
  throw Error("Configure LangSmith first");
const client = new Client();
const record = traceable(
  async (input) => {
    const result = await graph.invoke(input);
    if (result.action !== "book")
      throw Error("Booking rejected: " + result.reason);
    return result;
  },
  {
    client,
    name: "Attempt confirmation",
    on_end: async (run) => console.log(run.id),
  },
);
await record({ key: "1", text: cases[9][1], full: [] });
try {
  await record({ key: "3", text: cases[4][1], full: ["09:00"] });
} catch (e) {
  if (!e.message.includes("slot full")) throw e;
  console.log(e.message);
}
await client.awaitPendingTraceBatches();
