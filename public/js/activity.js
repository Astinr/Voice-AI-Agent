const labels = {
  ready: ["Ready", "तैयार"],
  speaking: ["Agent speaking", "एजेंट बोल रहा है"],
  listening: ["Listening", "सुन रहे हैं"],
  details: ["Collecting details", "विवरण लिया जा रहा है"],
  processing: ["Checking response", "जवाब की जाँच"],
  done: ["Call complete", "कॉल पूरी हुई"],
  error: ["Call interrupted", "कॉल रुकी"],
};
let phase = "ready",
  since = null;
export function activity(name) {
  phase = name;
  if (name === "ready" || name === "done" || name === "error") since = null;
  else since ??= performance.now();
  update();
}
function update() {
  const node = document.getElementById("activity");
  if (!node) return;
  const elapsed =
    since === null ? 0 : Math.floor((performance.now() - since) / 1000);
  const label = labels[phase][document.documentElement.lang === "hi" ? 1 : 0];
  node.dataset.phase = phase;
  node.textContent =
    label +
    (since === null
      ? ""
      : " · " +
        [Math.floor(elapsed / 60), elapsed % 60]
          .map((n) => String(n).padStart(2, "0"))
          .join(":"));
}
setInterval(update, 1000);
export function showAlerts(calls, t, home) {
  const root = document.getElementById("alerts");
  root.replaceChildren();
  for (const c of calls.filter(
    (c) => !c.resolution && c.details?.intent === "urgent",
  )) {
    const button = document.createElement("button");
    button.textContent =
      t("Urgent appliance hazard", "उपकरण में तत्काल खतरा") +
      " · " +
      home(c.id) +
      " — " +
      t("Open review", "समीक्षा खोलें");
    button.onclick = () => {
      const item = document.getElementById("case" + c.id);
      item.open = true;
      item.scrollIntoView({ block: "center" });
      item.querySelector("summary").focus({ preventScroll: true });
    };
    root.append(button);
  }
}

let inboxTimer;
export function notifications(data, t, home) {
  const bell = document.getElementById("bell"),
    box = document.getElementById("inbox");
  const key = "relay-notices-" + data.run;
  const seen = new Set(JSON.parse(localStorage.getItem(key) || "[]"));
  const save = () =>
    localStorage.setItem(key, JSON.stringify([...seen].slice(-500)));
  const heading = t("Notifications", "सूचनाएँ");
  box.querySelector("h2").textContent = heading;
  box.querySelector("[data-close]").textContent = t("Close", "बंद करें");
  box.querySelector("[data-close]").onclick = () => box.close();
  const mark = box.querySelector("[data-read]");
  mark.textContent = t("Mark all read", "सभी पढ़ी गईं");
  let last = "";
  function draw(force = false) {
    const items = data.calls
      .map((c) => {
        const open = c.human && !c.resolution;
        const urgent = open && c.details?.intent === "urgent";
        const due =
          open &&
          c.key === null &&
          (c.followup || Date.parse(c.retryAt) <= Date.now());
        const type = urgent
          ? "urgent"
          : due
            ? "due"
            : c.resolution
              ? "resolved"
              : open
                ? "review"
                : c.action;
        const title =
          {
            urgent: t("Urgent hazard", "तत्काल खतरा"),
            due: t("Retry due", "कॉल करें"),
            review: t("Review needed", "समीक्षा आवश्यक"),
            resolved: t("Review closed", "समीक्षा पूरी"),
            book: t("Visit confirmed", "विज़िट पक्की"),
            cancel: t("Visit cancelled", "विज़िट रद्द"),
            suppress: t("Calls blocked", "कॉल बंद"),
          }[type] || t("Call completed", "कॉल पूरी");
        return { c, open, urgent, title, id: c.ticket + "-" + type };
      })
      .sort(
        (a, b) =>
          Number(b.urgent) - Number(a.urgent) ||
          Number(b.open) - Number(a.open),
      );
    const signature = items.map((x) => x.id).join(",");
    if (!force && signature === last) return;
    last = signature;
    const unread = items.filter((x) => !seen.has(x.id)).length;
    bell.querySelector("span").textContent = unread;
    bell.title = heading + " · " + unread;
    bell.setAttribute("aria-label", bell.title);
    mark.disabled = !unread;
    mark.onclick = () => {
      items.forEach((x) => seen.add(x.id));
      save();
      draw(true);
    };
    const list = box.querySelector("[data-notices]");
    list.replaceChildren();
    if (!items.length)
      list.textContent = t("No notifications yet", "अभी कोई सूचना नहीं");
    for (const { c, open, urgent, title, id } of items) {
      const row = document.createElement("button");
      row.className =
        "notice" + (seen.has(id) ? "" : " unread") + (urgent ? " hazard" : "");
      const stamp = document.createElement("small");
      stamp.textContent = new Date(
        c.resolution?.at || c.created,
      ).toLocaleString(t("en-IN", "hi-IN"), {
        dateStyle: "medium",
        timeStyle: "short",
      });
      row.textContent = home(c.id) + " · " + title;
      row.append(stamp);
      row.onclick = () => {
        seen.add(id);
        save();
        box.close();
        draw(true);
        const item = open && document.getElementById("case" + c.id);
        if (item) {
          item.open = true;
          item.scrollIntoView({ block: "center" });
          item.querySelector("summary").focus({ preventScroll: true });
        } else
          document
            .getElementById("history")
            .dispatchEvent(new CustomEvent("open-call", { detail: c.ticket }));
      };
      list.append(row);
    }
  }
  bell.onclick = () => {
    draw(true);
    box.showModal();
  };
  clearInterval(inboxTimer);
  draw(true);
  inboxTimer = setInterval(draw, 10000);
}
