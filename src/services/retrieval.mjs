import { provider, embeddingModel, vectorsFor } from "./provider.mjs";
import { OpenAIEmbeddings } from "@langchain/openai";
// Each offline vector axis represents a bilingual FAQ concept.
const topics = [
  [
    "Inspection costs INR 299.",
    "What is the technician visit fee? How much for diagnosis or inspection? जांच शुल्क",
    /inspection|visit fee|visit cost|diagnos|check.up|call.out|जांच|जाँच|निरीक्षण|विजिट शुल्क/i,
  ],
  [
    "We accept cash and UPI.",
    "Which payment methods are accepted? Can I pay with cash or UPI? भुगतान कैसे करें",
    /pay(ment| by| with| using)|cash|upi|भुगतान|नकद|यूपीआई/i,
  ],
  [
    "Basic AC cleaning costs INR 499.",
    "What does basic air conditioner cleaning cost? एसी सफाई शुल्क",
    /cleaning|clean (the |my )?(ac|air conditioner)|सफाई/i,
  ],
];
const embed = (text) =>
  topics.map(([, , pattern]) => Number(pattern.test(text)));
const cosine = (a, b) =>
  a.reduce((sum, x, i) => sum + x * b[i], 0) /
  (Math.hypot(...a) * Math.hypot(...b) || 1);
export const isFAQ = (text) =>
  !text.includes("|") &&
  (embed(text).some(Boolean) ||
    /how much|what (is|does)|can i pay|कितन|शुल्क/i.test(text));
let index, geminiIndex;
export async function retrieve(text) {
  if (
    /repair (cost|price|charge)|total (cost|bill)|warranty|refund|मरम्मत.*(खर्च|कीमत)/i.test(
      text,
    )
  )
    return null;
  let query = embed(text),
    vectors = topics.map(([, example]) => embed(example)),
    method = "local concepts",
    threshold = 0.9;
  if (provider() === "gemini") {
    try {
      const [question, ...docs] = await vectorsFor([
        text,
        ...(geminiIndex ? [] : topics.map(([, example]) => example)),
      ]);
      geminiIndex ??= docs;
      vectors = geminiIndex;
      query = question;
      method = embeddingModel;
      threshold = 0.48;
    } catch {
      /* deterministic FAQ fallback */
    }
  } else if (provider() === "openai") {
    try {
      const model = new OpenAIEmbeddings({
        model: "text-embedding-3-small",
        maxRetries: 0,
        timeout: 10000,
      });
      index ??= await model.embedDocuments(
        topics.map(([, example]) => example),
      );
      query = await model.embedQuery(text);
      vectors = index;
      method = "text-embedding-3-small";
      threshold = 0.48;
    } catch {
      /* use local concept vectors */
    }
  }
  const ranked = vectors
    .map((v, i) => ({ answer: topics[i][0], score: cosine(query, v), method }))
    .sort((a, b) => b.score - a.score);
  return ranked[0].score >= threshold &&
    ranked[0].score - ranked[1].score > 0.08
    ? ranked[0]
    : null;
}
