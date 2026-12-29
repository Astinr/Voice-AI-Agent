import { parse, extract } from "../agents/graph.mjs";
import { detect, timeFrom } from "../../public/js/language.js";
import { provider } from "./provider.mjs";
import { isFAQ } from "./retrieval.mjs";
export async function understand({
  text,
  known = {},
  field = "problem",
  language = "en",
}) {
  const detected = detect(text, language);
  const local = parse(text);
  if (local.intent !== "visit" || isFAQ(text))
    return { direct: true, detected };
  let details = local,
    fallback = false;
  if (provider() !== "local" && field === "problem") {
    try {
      details = await extract(text);
    } catch {
      fallback = true;
    }
  }
  if (!["visit", "unclear"].includes(details.intent))
    return { direct: true, detected };
  const memory = { ...known };
  if (field === "slot") memory.slot = timeFrom(text);
  else if (field === "landmark") memory.landmark = text;
  else {
    const [problem, landmark, slot] = text.split("|").map((x) => x.trim());
    memory.problem = details.problem || problem;
    memory.landmark = landmark || details.landmark || known.landmark;
    memory.slot = slot || details.slot || known.slot;
  }
  const missing = ["problem", "landmark", "slot"].filter((k) => !memory[k]);
  return { memory, missing, detected, fallback };
}
