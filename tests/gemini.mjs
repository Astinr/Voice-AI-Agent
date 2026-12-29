import {
  provider,
  geminiModel,
  vectorsFor,
} from "../src/services/provider.mjs";
import { graph } from "../src/agents/index.mjs";
if (provider() !== "gemini") throw Error("Gemini not configured");
console.log("Model", geminiModel);
const sample = await graph.invoke({
  key: "1",
  text: "Mera AC cooling nahi kar raha hai, SBI Bank ke paas ghar hai, shaam ko 4 baje aana.",
  full: [],
});
console.log(sample.action, sample.reason, sample.details);
const faq = await graph.invoke({
  key: "1",
  text: "What is the technician visit fee?",
  full: [],
});
console.log(faq.answer, faq.retrieval);
if (!faq.retrieval?.method?.startsWith("gemini"))
  try {
    await vectorsFor(["inspection"]);
  } catch (e) {
    console.log(e.message);
  }
if (
  sample.action !== "book" ||
  sample.details.slot !== "16:00" ||
  !faq.answer?.includes("299") ||
  !faq.retrieval?.method?.startsWith("gemini")
)
  process.exitCode = 1;
