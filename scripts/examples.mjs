import { parse } from "../src/agents/index.mjs";
import { writeFileSync } from "node:fs";
const inputs = [
  "AC leaks | Green Park | 09:00",
  "फ्रिज बंद है | स्कूल | 11:00",
  "Washer stuck | Lake | 14:00",
  "पंखा खराब है | मंदिर | 16:00",
  "Actually, I will not be home",
  "शायद दोपहर बाद",
  "Burning smell",
  "फोन मत करना",
  "कितना खर्च होगा?",
  "जलने की गंध | बैंक | 09:00",
];
writeFileSync(
  new URL("../data/samples.jsonl", import.meta.url),
  inputs
    .map((input) => JSON.stringify({ input, output: parse(input) }))
    .join("\n") + "\n",
);
