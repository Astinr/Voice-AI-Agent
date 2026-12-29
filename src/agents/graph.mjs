import { provider, gemini } from "../services/provider.mjs";
import { groundedAnswer } from "../services/answer.mjs";
import { retrieve, isFAQ } from "../services/retrieval.mjs";
import { StateGraph, Annotation, START, END } from "@langchain/langgraph";
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { FakeListChatModel } from "@langchain/core/utils/testing";
import { StructuredOutputParser } from "@langchain/core/output_parsers";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";

export const slots = ["09:00", "11:00", "14:00", "16:00"];
export const cases = [
  ["7", ""],
  [null, ""],
  ["1", "Actually, I will not be home"],
  ["1", "Come sometime after lunch, maybe"],
  ["3", "AC leaking | Park | 09:00"],
  ["1", "Burning smell from the fridge | Bank | 11:00"],
  ["1", "How much will the repair cost?"],
  ["1", "Do not call me again"],
  ["2", ""],
  ["1", "फ्रिज ठंडा नहीं करता | मंदिर के पास | 16:00"],
];
const schema = z.object({
  problem: z.string().nullable(),
  landmark: z.string().nullable(),
  slot: z.enum(slots).nullable(),
  intent: z.enum(["visit", "unclear", "absent", "urgent", "stop", "question"]),
});
export function parse(text) {
  const [problem, landmark, time] = text.split("|").map((s) => s.trim());
  const intent =
    /call mat|phone mat|do not call|stop calling|don.t call|फ़ोन मत|फोन मत|कॉल मत/i.test(
      text,
    )
      ? "stop"
      : /jalne ki|jal raha|burning|burnt smell|smells? burnt|smoke|spark|जलने|जल रही|जली हुई|धुआँ|धुआं|चिंगारी/i.test(
            text,
          )
        ? "urgent"
        : /ghar par nahi|not be home|away|घर पर नहीं|घर पे नहीं/i.test(text)
          ? "absent"
          : /\?|how much|कितना/.test(text.toLowerCase())
            ? "question"
            : /maybe|sometime|शायद/i.test(text)
              ? "unclear"
              : "visit";
  return schema.parse({
    problem: landmark || intent === "urgent" ? problem : null,
    landmark: landmark || null,
    slot: slots.includes(time) ? time : null,
    intent,
  });
}
const prompt = ChatPromptTemplate.fromMessages([
  [
    "system",
    "Extract Hindi, English or Hinglish repair details. Convert times to 24-hour HH:MM. Never select an approximate slot. Return only a JSON object without markdown. Keep exact problem and landmark wording. Missing or vague values are null. stop means no calls, absent means unavailable, urgent includes burning. {format}",
  ],
  ["human", "{text}"],
]);
export async function extract(text) {
  const parser = StructuredOutputParser.fromZodSchema(schema);
  const model =
    provider() === "gemini"
      ? gemini(true)
      : provider() === "openai"
        ? new ChatOpenAI({
            model: "gpt-4o-mini",
            timeout: 15000,
            temperature: 0,
            maxRetries: 1,
          })
        : new FakeListChatModel({ responses: [JSON.stringify(parse(text))] });
  const result = await prompt
    .pipe(model)
    .pipe(parser)
    .invoke({ text, format: parser.getFormatInstructions() });
  const rule = parse(text);
  if (rule.intent !== "visit") result.intent = rule.intent;
  return result;
}
const State = Annotation.Root(
  Object.fromEntries(
    "id key text full transcript details action reason answer retrieval engine warning"
      .split(" ")
      .map((k) => [k, Annotation()]),
  ),
);
const decision = (action, reason) => ({ action, reason });
function call({ key }) {
  const message = {
    1: "Confirmed.",
    2: "Cancelled.",
    3: "Let us find another time.",
  }[key];
  return {
    transcript: [
      "Press 1 to confirm tomorrow’s visit, 2 to cancel, 3 to reschedule.",
      key ?? "No answer",
      message ??
        (key === null
          ? "No pickup"
          : "Invalid key. An operator will follow up."),
    ],
  };
}
async function detail({ text, transcript }) {
  const log = [
    ...transcript,
    "What is the problem, nearby landmark and preferred slot? / समस्या, नज़दीकी जगह और समय बताएं।",
    text,
  ];
  const local = parse(text);
  if (["urgent", "stop"].includes(local.intent))
    return { transcript: log, details: local, engine: "rules" };
  try {
    return {
      transcript: log,
      details: await extract(text),
      engine: provider(),
    };
  } catch (e) {
    const safe =
      local.problem &&
      local.landmark &&
      local.slot &&
      text.split("|").length === 3;
    return {
      transcript: log,
      details: local,
      engine: "local fallback",
      warning: e.message?.match(/HTTP [0-9]+/)?.[0] || "Model unavailable",
      ...(!safe && local.intent === "visit" && !isFAQ(text)
        ? { reason: "Extraction failed. Verify manually." }
        : {}),
    };
  }
}
async function decide({ details: d, key, text, full, reason }) {
  if (key === "2") return decision("cancel", "Customer cancelled");
  if (!d)
    return decision(
      "human",
      key === null ? "No answer. Retry later." : "Invalid keypad response",
    );
  if (d.intent === "stop")
    return decision("suppress", "No further calls. Review visit offline.");
  if (d.intent === "urgent")
    return decision("human", "Urgent appliance hazard. Escalate immediately.");
  if (reason) return decision("human", reason);
  if (d.intent === "absent")
    return decision("human", "Confirmation withdrawn. Arrange another day.");
  if (d.intent === "question" || isFAQ(text)) {
    const hit = await retrieve(text);
    return {
      ...decision(
        "human",
        hit
          ? "Collect remaining visit details"
          : "No matching price. Request estimate.",
      ),
      retrieval: hit,
      answer: await groundedAnswer(text, hit?.answer),
    };
  }
  if (d.intent === "unclear" || !d.slot || !d.problem || !d.landmark)
    return decision("human", "Clarify problem, landmark or exact time");
  if (full?.includes(d.slot))
    return decision("human", "Requested slot full. Offer another time.");
  return decision(
    "book",
    key === "3" ? "New time available" : "Confirmed with complete details",
  );
}
export const graph = new StateGraph(State)
  .addNode("calling", call)
  .addNode("detailsAgent", detail)
  .addNode("decision", decide)
  .addNode("handoff", (s) => ({
    transcript: [...s.transcript, s.answer ?? s.reason],
  }))
  .addEdge(START, "calling")
  .addConditionalEdges(
    "calling",
    (s) => (["1", "3"].includes(s.key) ? "detailsAgent" : "decision"),
    ["detailsAgent", "decision"],
  )
  .addEdge("detailsAgent", "decision")
  .addConditionalEdges(
    "decision",
    (s) => (["human", "suppress"].includes(s.action) ? "handoff" : END),
    ["handoff", END],
  )
  .addEdge("handoff", END)
  .compile();
