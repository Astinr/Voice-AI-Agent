import { provider, gemini } from "./provider.mjs";
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { FakeListChatModel } from "@langchain/core/utils/testing";
import { ChatOpenAI } from "@langchain/openai";
export async function groundedAnswer(question, context) {
  if (!context) return "I do not know the cost. I will ask a specialist.";
  const prompt = ChatPromptTemplate.fromMessages([
    [
      "system",
      "Copy the supplied FAQ sentence exactly if it answers the question. Otherwise return UNKNOWN. FAQ: {context}",
    ],
    ["human", "{question}"],
  ]);
  const model =
    provider() === "gemini"
      ? gemini(false)
      : provider() === "openai"
        ? new ChatOpenAI({
            model: "gpt-4o-mini",
            timeout: 15000,
            temperature: 0,
          })
        : new FakeListChatModel({ responses: [context] });
  try {
    const reply = await prompt.pipe(model).invoke({ question, context });
    if (reply.content === context) return context;
  } catch {
    // Never invent an answer on model failure.
  }
  return "I do not know. I will ask a specialist.";
}
