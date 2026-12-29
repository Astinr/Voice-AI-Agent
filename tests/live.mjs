import { graph, cases } from "../src/agents/index.mjs";
import { provider, geminiModel } from "../src/services/provider.mjs";
import { writeFileSync } from "node:fs";
if (provider() !== "gemini") throw Error("Configure Gemini first");
const expected = [
  /Invalid/,
  /No answer/,
  /withdrawn/,
  /Clarify/,
  /slot full/,
  /Urgent/,
  /estimate/,
  /No further/,
];
const rows = [];
for (const [i, [key, text]] of cases.slice(0, 8).entries()) {
  const s = await graph.invoke(
    { id: i + 1, key, text, full: i === 4 ? ["09:00"] : [] },
    { runName: "Scenario " + (i + 1) },
  );
  const engine = s.engine || "keypad";
  const pass =
    expected[i].test(s.reason) &&
    s.action === (i === 7 ? "suppress" : "human") &&
    (i !== 6 || /do not know/.test(s.answer));
  rows.push({
    scenario: i + 1,
    engine,
    pass,
    reason: s.reason,
    warning: s.warning,
  });
  console.log(i + 1, engine, pass ? "PASS" : "FAIL", s.warning || "");
}
const report = { model: geminiModel, date: new Date(), rows };
writeFileSync(
  new URL("../reports/live-results.json", import.meta.url),
  JSON.stringify(report, null, 2),
);
if (rows.some((x) => !x.pass || x.warning)) process.exitCode = 1;
