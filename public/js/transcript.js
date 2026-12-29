// Translate only agent prompts. Customer speech stays verbatim.
const prompts = [
  ["Say confirm, cancel, or reschedule.", "पुष्टि, रद्द या समय बदलें बोलें।"],
  ["Cancel this visit? Say yes to proceed.", "विज़िट रद्द करनी है? हाँ बोलें।"],
  ["What is wrong with the appliance?", "उपकरण में क्या समस्या है?"],
  ["What landmark is nearby?", "पास में कौन सी जगह है?"],
  [
    "Choose nine AM, eleven AM, two PM or four PM.",
    "सुबह नौ, ग्यारह, दोपहर दो या चार बजे चुनें।",
  ],
];
export function translatePrompt(text, t) {
  const pair = prompts.find((row) => row.includes(text));
  return pair ? t(...pair) : text;
}
export function timeline(c, t) {
  const lines = [];
  const time = (at) =>
    new Date(at).toLocaleString(t("en-IN", "hi-IN"), {
      dateStyle: "medium",
      timeStyle: "short",
    });
  if (c.human && c.created)
    lines.push(time(c.created) + " · " + t("Review opened", "समीक्षा शुरू"));
  for (const step of c.assignments || [])
    lines.push(
      time(step.at) +
        " · " +
        (step.name
          ? t("Assigned to ", "सौंपी गई ") + step.name
          : t("Unassigned", "समीक्षक हटाया गया")),
    );
  if (c.followup)
    lines.push(
      time(c.followup.at) + " · " + t("Simulated follow-up", "सिमुलेटेड फ़ॉलो-अप"),
    );
  const r = c.resolution;
  if (r) {
    const action = {
      book: t("Confirmed", "पुष्ट"),
      hold: t("Kept on hold", "लंबित रखा"),
      cancel: t("Cancelled", "रद्द"),
      retry: t("Retried", "दोबारा कॉल"),
    }[r.action];
    const minutes = c.created
      ? Math.max(
          0,
          Math.round((Date.parse(r.at) - Date.parse(c.created)) / 60000),
        )
      : 0;
    lines.push(
      [
        r.at && time(r.at),
        t("Closed", "बंद"),
        action,
        r.assignment?.slot,
        c.assignee,
        c.created && r.at ? minutes + t(" min to close", " मिनट में बंद") : null,
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  return lines;
}
