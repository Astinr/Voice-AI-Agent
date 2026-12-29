import { retryTransient } from "./resilience.mjs";
import { RunnableLambda } from "@langchain/core/runnables";
import { AIMessage } from "@langchain/core/messages";
export function provider() {
  const choice = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (choice === "local") return "local";
  if (process.env.GEMINI_API_KEY && choice !== "openai") return "gemini";
  if (process.env.OPENAI_API_KEY && choice !== "gemini") return "openai";
  return "local";
}
export const geminiModel = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
export const embeddingModel =
  process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
async function google(model, method, body) {
  if (!/^[a-zA-Z0-9.-]+$/.test(model)) throw Error("Invalid Gemini model name");
  const response = await retryTransient(() =>
    fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" +
        model +
        ":" +
        method,
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": process.env.GEMINI_API_KEY,
        },
        body: JSON.stringify(body),
      },
    ),
  );
  if (!response.ok)
    throw Error("Gemini " + method + " HTTP " + response.status);
  return response.json();
}
export function gemini(json = false) {
  return RunnableLambda.from(async (prompt) => {
    const [system, user] = prompt.toChatMessages();
    const data = await google(geminiModel, "generateContent", {
      systemInstruction: { parts: [{ text: system.content }] },
      contents: [{ role: "user", parts: [{ text: user.content }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: json ? "application/json" : "text/plain",
      },
    });
    const text = data.candidates?.[0]?.content?.parts
      ?.filter((p) => !p.thought)
      .map((p) => p.text)
      .join("")
      .trim();
    if (!text) throw Error("Gemini returned no response");
    return new AIMessage(text);
  }).withConfig({ runName: "Gemini " + geminiModel });
}
export async function vectorsFor(texts) {
  const requests = texts.map((text) => ({
    model: "models/" + embeddingModel,
    content: { parts: [{ text }] },
  }));
  const response = await google(embeddingModel, "batchEmbedContents", {
    requests,
  });
  const vectors = response.embeddings.map((e) => e.values);
  if (vectors.length !== texts.length || vectors.some((v) => !v?.length))
    throw Error("Invalid Gemini vectors");
  return vectors;
}
