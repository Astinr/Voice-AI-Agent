// These demo profiles describe the original booking, not extracted speech.
const profiles = [
  ["Aarav", "Air conditioner"],
  ["Diya", "Refrigerator"],
  ["Kabir", "Washing machine"],
  ["Ananya", "Microwave"],
  ["Rohan", "Air conditioner"],
  ["Meera", "Refrigerator"],
  ["Vihaan", "Water purifier"],
  ["Isha", "Ceiling fan"],
  ["Arjun", "Oven"],
  ["Nisha", "Refrigerator"],
  ["Aditya", "Washing machine"],
  ["Sana", "Dishwasher"],
  ["Kiran", "Air conditioner"],
  ["Tara", "Microwave"],
];
export function profile(c) {
  const [name, appliance] = profiles[c.id - 1] || ["", ""];
  return { name, appliance, problem: c.details?.problem || "" };
}
export const reviewers = ["Riya", "Vikram", "Farah"];
export const retryTime = (c) =>
  c.key === null && !c.followup && !c.resolution && !c.retryOf && c.created
    ? c.retryAt
      ? Date.parse(c.retryAt)
      : Date.parse(c.created) + 900000
    : null;
export function duration(c) {
  if (!Number.isFinite(c.durationMs)) return "—";
  const seconds = Math.floor(c.durationMs / 1000);
  return [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export function filterCalls(calls, query, filter) {
  const term = query.trim().toLowerCase();
  return calls.filter((c) => {
    const { name, appliance, problem } = profile(c);
    const matches = [
      "Home " + c.id,
      "घर " + c.id,
      name,
      appliance,
      problem,
      c.text,
      c.assignee,
      c.reason,
      c.resolution?.note,
      ...(c.turns || []),
    ]
      .join(" ")
      .toLowerCase()
      .includes(term);
    const flags = {
      all: true,
      missed: c.key === null,
      open: c.human && !c.resolution,
      urgent: c.details?.intent === "urgent",
      closed: !!c.resolution,
      book: c.action === "book",
      cancel: c.action === "cancel",
      suppress: c.action === "suppress",
      due: !!retryTime(c) && retryTime(c) <= Date.now(),
    };
    return matches && flags[filter];
  });
}
function cell(value) {
  let s = String(value ?? "");
  if (/^\s*[=+@-]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export function csv(calls) {
  const rows = [
    [
      "Home",
      "Mock name",
      "Booked appliance",
      "Problem",
      "Logged UTC",
      "Duration (ms)",
      "Key",
      "Action",
      "Reason",
      "Reviewer",
      "Retry due UTC",
      "Resolution",
      "Note",
      "Transcript",
    ],
  ];
  for (const c of calls) {
    const { name, appliance, problem } = profile(c);
    rows.push([
      c.id,
      name,
      appliance,
      problem,
      c.created,
      c.durationMs,
      c.key ?? "No answer",
      c.action,
      c.reason,
      c.assignee,
      retryTime(c) ? new Date(retryTime(c)).toISOString() : "",
      c.resolution?.action,
      c.resolution?.note,
      (c.turns || c.transcript).join(" / "),
    ]);
  }
  return "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n");
}
export function download(calls) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([csv(calls)], { type: "text/csv;charset=utf-8" }),
  );
  link.download = "relay-calls.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
export const recordings = new Map();
export async function recordMic() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
    throw Error("Microphone recording unavailable");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  try {
    const recorder = new MediaRecorder(stream),
      chunks = [];
    const done = new Promise((resolve) => {
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = () =>
        resolve(
          chunks.length ? new Blob(chunks, { type: recorder.mimeType }) : null,
        );
    });
    recorder.start();
    return () => {
      if (recorder.state !== "inactive") recorder.stop();
      stream.getTracks().forEach((track) => track.stop());
      return done;
    };
  } catch (e) {
    stream.getTracks().forEach((track) => track.stop());
    throw e;
  }
}

// Generate a text-selectable A4 summary locally. Keep the PDF stream ASCII
// so string lengths and byte offsets match. No transcripts or notes are sent.
export function callReport(calls, now = new Date()) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
  ];
  const pages = [],
    size = 16;
  const navy = "0.06 0.14 0.23",
    teal = "0.02 0.43 0.38",
    grey = "0.31 0.39 0.48",
    pale = "0.94 0.96 0.98",
    white = "1 1 1";
  function date(value) {
    const d = new Date(value);
    return value && Number.isFinite(+d)
      ? d.toISOString().slice(0, 16).replace("T", " ")
      : "-";
  }
  const summary = [
    ["Calls", calls.length],
    ["Booked", calls.filter((c) => c.action === "book").length],
    ["Open reviews", calls.filter((c) => c.human && !c.resolution).length],
    ["Closed reviews", calls.filter((c) => c.resolution).length],
  ];
  for (let start = 0; start < Math.max(1, calls.length); start += size) {
    let stream = "";
    function rect(x, y, w, h, color) {
      stream += color + " rg " + [x, y, w, h].join(" ") + " re f\n";
    }
    function text(x, y, value, font = 10, color = navy, bold = false) {
      const content = String(value)
        .replace(/[^\x20-\x7e]/g, "-")
        .replace(/[\\()]/g, "\\$&");
      stream +=
        "BT " +
        color +
        " rg /F" +
        (bold ? 2 : 1) +
        " " +
        font +
        " Tf " +
        x +
        " " +
        y +
        " Td (" +
        content +
        ") Tj ET\n";
    }
    rect(0, 740, 595, 102, navy);
    text(32, 808, "RELAY    /    VOICE AI AGENT", 10, "0.45 0.92 0.82", true);
    text(32, 769, "Call history", 25, white, true);
    text(390, 774, date(now) + " UTC", 11, white);
    summary.forEach(([label, n], i) => {
      const x = 32 + i * 134;
      rect(x, 656, 128, 64, pale);
      text(x + 12, 699, label, 10, grey);
      text(x + 12, 670, n, 19, teal, true);
    });
    rect(32, 610, 531, 29, teal);
    const columns = [42, 169, 292, 397, 492];
    ["Time (UTC)", "Customer", "Call outcome", "Review", "Duration"].forEach(
      (v, i) => text(columns[i], 621, v, 10, white, true),
    );
    calls.slice(start, start + size).forEach((c, i) => {
      const y = 589 - i * 32;
      if (i % 2) rect(32, y - 14, 531, 32, pale);
      const { name, appliance } = profile(c);
      const outcome =
        c.key === null
          ? "No answer"
          : {
              book: "Confirmed",
              human: "Referred",
              suppress: "Do not call",
              cancel: "Cancelled",
            }[c.action] || "Other";
      const review = c.resolution ? "Closed" : c.human ? "Open" : "-";
      text(42, y, date(c.created), 10, grey);
      text(169, y + 4, name + " / Home " + c.id, 10, navy, true);
      text(169, y - 7, appliance, 9, grey);
      text(292, y, outcome, 10, navy, true);
      text(397, y, review);
      text(492, y, duration(c));
    });
    rect(32, 76, 531, 1, pale);
    text(
      32,
      53,
      "Simulation  /  Selected calls only  /  Original outcomes shown",
      9,
      grey,
    );
    text(
      477,
      53,
      "Page " +
        (pages.length + 1) +
        " of " +
        Math.max(1, Math.ceil(calls.length / size)),
      9,
      grey,
    );
    const id = objects.length + 1;
    pages.push(id + " 0 R");
    objects.push(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " +
        (id + 1) +
        " 0 R >>",
      "<< /Length " + stream.length + " >>\nstream\n" + stream + "endstream",
    );
  }
  objects[1] =
    "<< /Type /Pages /Count " +
    pages.length +
    " /Kids [" +
    pages.join(" ") +
    "] >>";
  let pdf = "%PDF-1.4\n",
    index = "0000000000 65535 f \n";
  objects.forEach((obj, i) => {
    index += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += i + 1 + " 0 obj\n" + obj + "\nendobj\n";
  });
  const offset = pdf.length;
  pdf +=
    "xref\n0 " +
    (objects.length + 1) +
    "\n" +
    index +
    "trailer\n<< /Size " +
    (objects.length + 1) +
    " /Root 1 0 R >>\nstartxref\n" +
    offset +
    "\n%%EOF\n";
  return new Blob([pdf], { type: "application/pdf" });
}
export function downloadReport(calls) {
  if (!calls.length) return;
  const url = URL.createObjectURL(callReport(calls));
  const link = document.createElement("a");
  link.href = url;
  link.download =
    "Relay-calls-" + new Date().toISOString().slice(0, 10) + ".pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
