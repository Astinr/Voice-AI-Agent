const $ = (id) => document.getElementById(id);
const icon = (d) =>
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  d +
  '"/></svg>';
const root = document.documentElement;
root.dataset.theme =
  localStorage.getItem("relayTheme") ||
  (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
function highlight() {
  const links = [...$("nav").children];
  const target = links.find((a) => a.hash === location.hash);
  const top = target
    ? $(target.hash.slice(1)).getBoundingClientRect().top
    : Infinity;
  const bottom = scrollY + innerHeight >= root.scrollHeight - 2;
  const current =
    top >= -2 && (top <= 110 || (bottom && top < innerHeight))
      ? target
      : bottom
        ? links.at(-1)
        : links
            .filter(
              (a) => $(a.hash.slice(1)).getBoundingClientRect().top <= 110,
            )
            .at(-1) || links[0];
  for (const a of links)
    a.setAttribute("aria-current", a === current ? "location" : "false");
}
addEventListener("hashchange", highlight);
addEventListener("scroll", highlight, { passive: true });
export function workspace({
  t,
  data,
  profile,
  status,
  home,
  allowed,
  pending,
  pick,
  esc,
}) {
  const pages = [
    [
      "overview",
      t("Overview", "डैशबोर्ड"),
      "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    ],
    [
      "sim",
      t("Call simulator", "कॉल सिमुलेटर"),
      "M3 12v2m4-7v10m5-14v18m5-14v10m4-5v2",
    ],
    [
      "schedule",
      t("Schedule", "समय सारणी"),
      "M3 5h18v16H3zM7 3v4m10-4v4M3 10h18",
    ],
    [
      "queue",
      t("Handoffs", "समीक्षा"),
      "M3 16v-4a9 9 0 0118 0v4q0 5-7 5M3 12h4v6H3zM21 12h-4v6h4z",
    ],
    ["analytics", t("Analytics", "विश्लेषण"), "M4 3v17h17M9 15V9m5 6V4m5 11v-4"],
    [
      "history",
      t("Call history", "कॉल इतिहास"),
      "M3 10a9 9 0 119 11 9 9 0 01-8-5M3 4v6h6m3-3v6l4 2",
    ],
    [
      "customers",
      t("Customers", "ग्राहक"),
      "M3 21v-2a7 6 0 0114 0v2M14 7a4 4 0 11-8 0 4 4 0 018 0M18 5q5 3 0 6m1 3q3 1 3 6",
    ],
    [
      "scenarios",
      t("Test scenarios", "परीक्षण"),
      "M8 3h8m-6 0v7L3 21h18l-7-11V3M8 15h8",
    ],
  ];
  $("nav").innerHTML = pages
    .map(([id, name, d]) => '<a href="#' + id + '">' + icon(d) + name + "</a>")
    .join("");
  requestAnimationFrame(highlight);
  function theme() {
    $("theme").innerHTML =
      root.dataset.theme === "dark"
        ? icon(
            "M17 12a5 5 0 11-10 0 5 5 0 0110 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
          ) + t("Light mode", "लाइट मोड")
        : icon("M21 13A9 9 0 1111 3a8 8 0 0010 10Z") +
          t("Dark mode", "डार्क मोड");
  }
  theme();
  $("theme").onclick = () => {
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    localStorage.setItem("relayTheme", root.dataset.theme);
    theme();
  };
  $("customers").innerHTML =
    "<h2>" +
    t("Customer profiles", "ग्राहक प्रोफ़ाइल") +
    '</h2><div class="profiles">' +
    data.schedule
      .map((s) => {
        const { name, appliance } = profile(s),
          review = pending().some((c) => c.id === s.id),
          usable = allowed().some((c) => c.id === s.id);
        return (
          '<section><div class="person"><b>' +
          name[0] +
          "</b><div><strong>" +
          name +
          "</strong><small>" +
          home(s.id) +
          " · " +
          appliance +
          "</small></div></div><p>" +
          esc(s.tech) +
          " · " +
          s.day +
          " · " +
          s.slot +
          '</p><div class="bar"><small>' +
          status(s.status) +
          '</small><button data-client="' +
          s.id +
          '" ' +
          (!review && !usable ? "disabled" : "") +
          ">" +
          (review
            ? t("Review", "समीक्षा")
            : usable
              ? t("Open call", "कॉल खोलें")
              : t("Blocked", "ब्लॉक")) +
          "</button></div></section>"
        );
      })
      .join("") +
    "</div>";
  $("customers")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          const id = Number(b.dataset.client),
            item = $("case" + id);
          if (item) {
            item.open = true;
            item.scrollIntoView({ block: "center" });
          } else if (allowed().some((c) => c.id === id)) {
            pick(id);
            location.hash = "sim";
            $("sim").scrollIntoView();
          }
        }),
    );
  tests(t, esc);
}
export function microphone(id, profile, home) {
  const voice = $("sim").querySelector(".voice");
  if (!voice) return;
  voice
    .querySelector(".bar")
    .insertAdjacentHTML(
      "afterbegin",
      '<span class="mic">' +
        icon(
          "M9 5a3 3 0 016 0v7a3 3 0 01-6 0ZM5 11a7 7 0 0014 0M12 18v4m-4 0h8",
        ) +
        "</span>",
    );
  if (!id) return;
  const { name, appliance } = profile({ id });
  voice.insertAdjacentHTML(
    "beforebegin",
    '<div class="person"><b>' +
      name[0] +
      "</b><strong>" +
      name +
      "</strong><small>" +
      home(id) +
      " · " +
      appliance +
      "</small></div>",
  );
}
export function calendar(data, day, locale) {
  const select = $("viewDay"),
    fmt = (opts) => new Intl.DateTimeFormat(locale, opts);
  const week = document.createElement("div");
  week.className = "week";
  week.innerHTML = [...select.options]
    .map(({ value }) => {
      const date = new Date(value + "T12:00:00"),
        count = data.schedule.filter((s) => s.day === value).length;
      return (
        '<button aria-pressed="' +
        (day === value) +
        '" title="' +
        value +
        " · " +
        count +
        '" value="' +
        value +
        '">' +
        fmt({ weekday: "short" }).format(date) +
        "<b>" +
        fmt({ day: "numeric" }).format(date) +
        "</b><span>" +
        fmt({ month: "short" }).format(date) +
        "</span>" +
        (count ? "<em></em>" : "") +
        "</button>"
      );
    })
    .join("");
  $("schedule").querySelector(".grid").before(week);
  week.onclick = (e) => {
    const btn = e.target.closest("button");
    if (btn) {
      select.value = btn.value;
      select.dispatchEvent(new Event("change"));
      $("schedule")
        .querySelector("[aria-pressed=true]")
        .focus({ preventScroll: true });
    }
  };
}
let busy = false,
  results = [];
function tests(t, esc) {
  const labels = t(
    [
      "Invalid key",
      "No answer",
      "Withdrawn confirmation",
      "Unclear timing",
      "Slot full",
      "Appliance hazard",
      "Unknown price",
      "Do not call",
    ],
    [
      "गलत अंक",
      "कोई जवाब नहीं",
      "पुष्टि वापस",
      "अस्पष्ट समय",
      "स्लॉट भरा",
      "ख़तरा",
      "अज्ञात कीमत",
      "कॉल बंद",
    ],
  );
  const panel = $("scenarios");
  panel.innerHTML =
    '<div class="bar"><h2>' +
    t("Test scenarios", "परीक्षण") +
    '</h2><button class="primary" data-test="0">' +
    t("Run all 8", "सभी चलाएँ") +
    "</button></div><p>" +
    t(
      "Tests leave bookings and history unchanged. Configured AI and tracing services may receive sample inputs and use quota.",
      "बुकिंग और इतिहास नहीं बदलेंगे। परीक्षण में AI और ट्रेसिंग का कोटा इस्तेमाल हो सकता है।",
    ) +
    '</p><div role="status">' +
    results.filter((r) => r?.passed).length +
    " / 8 " +
    t("passed", "सफल") +
    '</div><div class="suite">' +
    labels
      .map((name, i) => {
        const r = results[i];
        return (
          '<section><div class="bar"><b>0' +
          (i + 1) +
          " · " +
          name +
          '</b><button data-test="' +
          (i + 1) +
          '">' +
          t("Run", "चलाएँ") +
          "</button></div><small>" +
          t("Expected", "अपेक्षित") +
          " · " +
          (i === 7 ? t("Stop calls", "कॉल बंद") : t("Human review", "समीक्षा")) +
          "</small><p>" +
          (r?.running
            ? t("Running…", "जारी…")
            : r
              ? '<b class="' +
                (r.passed ? "ok" : "fail") +
                '">' +
                (r.passed ? t("Passed", "सफल") : t("Failed", "असफल")) +
                "</b> · " +
                esc(
                  [r.engine, r.action, r.reason, r.answer, r.warning]
                    .filter(Boolean)
                    .join(" · "),
                )
              : t("Not run", "लंबित")) +
          "</p></section>"
        );
      })
      .join("") +
    "</div>";
  panel.querySelectorAll("button").forEach((b) => {
    b.disabled = busy;
    b.onclick = async () => {
      if (busy) return;
      busy = true;
      const n = +b.dataset.test;
      if (!n) results = [];
      for (const number of n ? [n] : labels.map((_, i) => i + 1)) {
        results[number - 1] = { running: true };
        tests(t, esc);
        try {
          const res = await fetch("/scenario", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ number }),
          });
          if (!res.ok) throw Error();
          results[number - 1] = await res.json();
        } catch {
          results[number - 1] = {
            reason: t("Request failed. Retry.", "फिर कोशिश करें।"),
          };
        }
      }
      busy = false;
      tests(t, esc);
    };
  });
}
