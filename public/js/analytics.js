export function analytics({ schedule, calls }, t) {
  const bar = (name, n, total, color) =>
    '<div class="metric"><span>' +
    name +
    '</span><div><i style="width:' +
    (100 * n) / Math.max(total, 1) +
    "%;background:" +
    color +
    '"></i></div><b>' +
    n +
    " / " +
    total +
    "</b></div>";
  const decisions = calls.filter((c) => Number.isFinite(c.decisionMs));
  const ready = (s) => s.status !== "hold";
  const count = (action) => calls.filter((c) => c.action === action).length;
  const resolved = calls.filter((c) => c.resolution).length;
  return (
    "<section><h2>" +
    t("Call outcomes", "कॉल परिणाम") +
    "</h2>" +
    bar(t("Booked", "पुष्ट"), count("book"), calls.length, "#07927d") +
    bar(
      t("Referred", "समीक्षा"),
      calls.filter((c) => c.human).length,
      calls.length,
      "#e69c43",
    ) +
    bar(t("Cancelled", "रद्द"), count("cancel"), calls.length, "#7989af") +
    (decisions.length
      ? "<small>" +
        t("Average decision time", "औसत निर्णय समय") +
        " · " +
        Math.round(
          decisions.reduce((n, c) => n + c.decisionMs, 0) / decisions.length,
        ) +
        " ms</small>"
      : "") +
    "</section><section><h2>" +
    t("Ready visits by technician", "तकनीशियन की तय विज़िट") +
    "</h2>" +
    ["Asha", "Dev", "Neel"]
      .map((name) =>
        bar(
          name,
          schedule.filter((s) => s.tech === name && ready(s)).length,
          4,
          "#5879d0",
        ),
      )
      .join("") +
    "</section><section><h2>" +
    t("Review progress", "समीक्षा प्रगति") +
    "</h2>" +
    bar(
      t("Closed", "बंद"),
      resolved,
      calls.filter((c) => c.human).length,
      "#07927d",
    ) +
    "<p>" +
    t("Urgent cases open", "तत्काल मामले") +
    " <b>" +
    calls.filter((c) => c.details?.intent === "urgent" && !c.resolution)
      .length +
    "</b></p><p>" +
    t("Standby assignments", "प्रतीक्षा से बुकिंग") +
    " <b>" +
    calls.filter((c) => c.fill || c.resolution?.fill).length +
    "</b></p></section>"
  );
}
