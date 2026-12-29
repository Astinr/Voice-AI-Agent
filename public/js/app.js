import { say, hear } from "./speech.js";
import { workspace, calendar, microphone } from "./ui.js";
import { detect } from "./language.js";
let viewDay;
const drafts = new Map();
import { guidance, microphoneCheck, closeCheck } from "./microphone.js";
import { activity, showAlerts, notifications } from "./activity.js";
import { reviewers, recordings, profile } from "./callTools.js";
let started;
import { renderHistory } from "./history.js";
let retryCase = null;
import { converse, endConversation } from "./voice.js";
import { analytics } from "./analytics.js";
function recommended(c) {
  return (c.alternatives || []).filter(
    (slot) =>
      data.schedule.filter(
        (s) =>
          s.day === (c.day || dayOf(c.id)) && s.id !== c.id && s.slot === slot,
      ).length < 3,
  );
}
function selectAlternative(c, slot) {
  const item = $("case" + c.id);
  if (!item) return;
  item.open = true;
  const day = $("reviewDay" + c.id);
  if (day) {
    day.value = c.day || dayOf(c.id);
    day.onchange({ target: day });
  }
  item.querySelector("select:not([data-owner])").value = slot;
  item.scrollIntoView({ block: "center" });
  item.querySelector("textarea").focus({ preventScroll: true });
}
function reviewControls(c) {
  const open = slots.filter(
    (slot) =>
      data.schedule.filter(
        (s) =>
          s.day === (c.day || dayOf(c.id)) && s.id !== c.id && s.slot === slot,
      ).length < 3,
  );
  const original = data.schedule.find((s) => s.id === c.id)?.slot;
  return (
    "<label>" +
    t("Review decision", "निर्णय") +
    '<select><option value="hold">' +
    t("Close and keep on hold", "लंबित रखें") +
    "</option>" +
    (c.action === "suppress"
      ? ""
      : open
          .map(
            (slot) =>
              '<option value="' +
              slot +
              '">' +
              (slot === original
                ? t("Confirm ", "पुष्टि ")
                : t("Move to ", "बदलें ")) +
              slot +
              "</option>",
          )
          .join("")) +
    '<option value="cancel">' +
    t("Cancel and release slot", "रद्द करें") +
    "</option></select></label>"
  );
}
const $ = (id) => document.getElementById(id);
let data,
  selected,
  key,
  result,
  recognition,
  busy = false,
  voice = true;
const hi = () => $("lang").value === "hi";
const t = (a, b) => (hi() ? b : a);
const locale = () => t("en-IN", "hi-IN");
const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const home = (id) => t("Home ", "घर ") + id;
const slots = ["09:00", "11:00", "14:00", "16:00"];
const pending = () =>
  data.calls
    .filter((c) => c.human && !c.resolution)
    .sort(
      (a, b) =>
        Number(b.details?.intent === "urgent") -
        Number(a.details?.intent === "urgent"),
    );
const allowed = () =>
  data.schedule.filter(
    (s) =>
      !s.blocked &&
      !pending().some((c) => c.id === s.id && c.ticket !== retryCase?.ticket),
  );
const words = {
  hold: "लंबित",
  confirmed: "पुष्ट",
  waitlist: "प्रतीक्षा सूची",
  human: "समीक्षा",
  book: "पुष्ट",
  cancel: "रद्द",
  suppress: "कॉल बंद",
};
const status = (s) => t(s, words[s] || s);
function reply(c) {
  const hindi = {
    "Inspection costs INR 299.": "जाँच का शुल्क 299 रुपये है।",
    "We accept cash and UPI.": "नकद और यूपीआई स्वीकार हैं।",
    "Basic AC cleaning costs INR 499.": "एसी की सामान्य सफाई का शुल्क 499 रुपये है।",
    "Uncertain reply. Verify with customer.":
      "जवाब स्पष्ट नहीं है। हमारी टीम आपसे पुष्टि करेगी।",
    "No answer. Retry later.": "जवाब नहीं मिला। बाद में प्रयास करें।",
    "Invalid keypad response": "गलत बटन दबाया गया। हमारी टीम संपर्क करेगी।",
    "Confirmation withdrawn. Arrange another day.":
      "पुष्टि वापस ली गई। दूसरे दिन का समय तय करें।",
    "No further calls. Review visit offline.": "हम आपको दोबारा कॉल नहीं करेंगे।",
    "Urgent appliance hazard. Escalate immediately.":
      "खतरे की सूचना तुरंत हमारी टीम को भेजी गई है।",
    "Requested slot full. Offer another time.":
      "यह समय उपलब्ध नहीं है। हमारी टीम दूसरा समय सुझाएगी।",
    "Clarify problem, landmark or exact time":
      "समस्या, नज़दीकी जगह या समय की पुष्टि के लिए हमारी टीम मदद करेगी।",
    "Extraction failed. Verify manually.":
      "जानकारी समझ नहीं आई। हमारी टीम जाँच करेगी।",
  };
  if (c.action === "book")
    return (
      t("Your visit is confirmed for ", "आपकी विज़िट का समय तय हो गया है। ") +
      (c.assignment?.day ? c.assignment.day + " · " : "") +
      c.details.slot
    );
  if (c.action === "cancel")
    return t("Your visit has been cancelled.", "आपकी विज़िट रद्द हो गई है।");
  const msg = c.answer || c.reason;
  return t(msg, hindi[msg] || "मुझे इसका जवाब नहीं पता। हमारी टीम सहायता करेगी।");
}
function stop() {
  endConversation();
  recognition?.abort();
  recognition = null;
  window.speechSynthesis?.cancel();
}
async function speak() {
  stop();
  const job = (recognition = new AbortController()),
    wave = $("wave");
  activity("speaking");
  wave.classList.add("speaking");
  try {
    await say($("prompt").textContent, locale(), job.signal);
  } catch (e) {
    if (!job.signal.aborted) $("error").textContent = e.message;
  } finally {
    wave.classList.remove("speaking");
    if (job === recognition)
      activity(result ? "done" : key ? "details" : "ready");
  }
}
async function listen(field) {
  stop();
  const job = (recognition = new AbortController());
  try {
    const text = await hear(locale(), job.signal, (state, engine) => {
      activity(state);
      $("error").textContent =
        engine +
        " · " +
        (state === "listening"
          ? t("Listening…", "सुन रहे हैं…")
          : t("Processing…", "जाँच जारी…"));
    });
    if (job === recognition) {
      $(field).value = text;
      $("error").textContent = "";
      activity("details");
    }
  } catch (e) {
    if (!job.signal.aborted) {
      $("error").textContent = e.code ? guidance(e.code, t) : e.message;
      activity("error");
    }
  }
}
async function request(route, body, clip) {
  if (busy) return;
  if (route === "/call" && retryCase?.id === body.id)
    body.retry = retryCase.ticket;
  if (route === "/call" && started != null)
    body.durationMs = Math.min(
      86400000,
      Math.round(performance.now() - started),
    );
  if (body && data) body.run = data.run;
  if (route === "/call") {
    body.language ??= detect(body.text, $("lang").value);
    if ($("autoLang").checked && body.text)
      $("lang").value = body.language === "en" ? "en" : "hi";
    if (body.key === "3" && $("targetDay")?.value)
      body.day = $("targetDay").value;
  }

  busy = true;
  stop();
  activity("processing");
  $("error").textContent = t("Working…", "प्रक्रिया जारी है…");
  $("sim").inert =
    $("queue").inert =
    $("schedule").inert =
    $("lang").disabled =
    $("batch").disabled =
      true;
  try {
    const res = await fetch(
      route,
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
    const next = await res.json();
    if (!res.ok) throw Error(next.error || "Request failed");
    if (route === "/call" && clip) {
      const blob = await clip;
      if (blob) recordings.set(next.calls[0].ticket, URL.createObjectURL(blob));
    }
    started = null;
    if (route === "/resolve" && result?.ticket === body.ticket) result = null;
    if (route === "/reset") {
      recordings.forEach((url) => URL.revokeObjectURL(url));
      recordings.clear();
      key = result = selected = viewDay = started = null;
      drafts.clear();
      location.reload();
      return;
    }
    if (route === "/call") drafts.delete(selected);
    if (route === "/call" || route === "/resolve")
      viewDay =
        next.schedule.find(
          (x) =>
            x.id ===
            (body.id || next.calls.find((c) => c.ticket === body.ticket)?.id),
        )?.day || viewDay;
    data = next;
    retryCase = null;
    if (route === "/call") {
      result = data.calls[0];
      key = null;
    }
    $("error").textContent = "";
    render();
    if (result?.warning)
      $("error").textContent =
        t(
          "AI unavailable. Local rules used. ",
          "AI उपलब्ध नहीं है। स्थानीय नियम लागू। ",
        ) + result.warning;
    if (route === "/call" && voice && result.key !== null) speak();
  } catch (e) {
    activity("error");
    $("error").textContent = e.message;
  } finally {
    busy = false;
    $("sim").inert =
      $("queue").inert =
      $("schedule").inert =
      $("lang").disabled =
        false;
    $("batch").disabled = !!data?.calls.length;
  }
}
function pick(id) {
  started = null;
  stop();
  if (retryCase?.id !== id) retryCase = null;
  selected = id;
  result = key = null;
  sim();
}
function sim() {
  endConversation();
  const list = allowed();
  if (!list.some((s) => s.id === selected)) selected = list[0]?.id;
  const prompt = result
    ? reply(result)
    : key
      ? t(
          "Tell me the appliance problem, a nearby landmark and your preferred time.",
          "समस्या, नज़दीकी जगह और पसंदीदा समय बताएं।",
        )
      : t(
          "Press 1 to confirm the visit, 2 to cancel, or 3 to reschedule.",
          "विज़िट पक्की करने के लिए एक, रद्द करने के लिए दो या समय बदलने के लिए तीन दबाएँ।",
        );
  const field = (id, name) =>
    '<label for="' +
    id +
    '">' +
    name +
    '</label><div class="field"><input maxlength="650" id="' +
    id +
    '"><button data-mic="' +
    id +
    '">' +
    t("Speak", "बोलें") +
    "</button></div>";
  $("sim").innerHTML =
    `<div class="bar"><h2>${t("Call simulator", "कॉल सिम्युलेटर")}</h2><button id="audio">${voice ? t("Voice on", "आवाज़ चालू") : t("Voice off", "आवाज़ बंद")}</button></div>
 ${result ? "<p>" + home(result.id) + " · " + status(result.action) + "</p>" : list.length ? '<label for="customer">' + t("Customer", "ग्राहक") + '</label><select id="customer">' + list.map((s) => '<option value="' + s.id + '" ' + (selected === s.id ? "selected" : "") + ">" + home(s.id) + " · " + s.day + " · " + s.tech + " · " + s.slot + "</option>").join("") + "</select>" : ""}
 <div class="voice"><div class="bar">● &nbsp; ${t("Voice agent", "वॉइस एजेंट")}<button id="play">▶ ${t("Listen", "सुनें")}</button></div><div class="wave" id="wave">${Array.from({ length: 47 }, (_, i) => '<span style="height:' + (6 + Math.abs(Math.sin(i * 2.7)) * Math.sin((i / 47) * Math.PI) * 46) + "px;animation-delay:-" + i / 10 + 's"></span>').join("")}</div><p id="prompt">${esc(prompt)}</p></div>
 ${
   result
     ? `<p>${result.fill ? t("Standby assigned to ", "नई बुकिंग ") + home(result.fill.customer) : ""}</p><div class="actions"><button id="back" class="primary">${t("Next call", "अगली कॉल")}</button></div>`
     : !list.length
       ? t(
           "No eligible visits. Check handoffs.",
           "कोई विज़िट उपलब्ध नहीं है। समीक्षा देखें।",
         )
       : key
         ? `
 ${field("problem", t("Problem or full reply", "समस्या या पूरा जवाब"))}
 ${field("landmark", t("Nearby landmark", "नज़दीकी जगह"))}
 <label for="slot">${t("Preferred time", "पसंदीदा समय")}</label><select id="slot"><option value="">${t("Unspecified", "तय नहीं")}</option>${slots.map((s) => "<option>" + s + "</option>").join("")}</select>
 <div class="actions"><button id="back">${t("Back", "वापस")}</button><button id="submit" class="primary">${t("Send reply", "जवाब भेजें")}</button></div>`
         : `
 <div class="keys">${[t("Confirm", "पुष्टि"), t("Cancel", "रद्द"), t("Reschedule", "समय बदलें")].map((v, i) => '<button data-key="' + (i + 1) + '"><b>' + (i + 1) + "</b>" + v + "</button>").join("")}</div>
 <div class="actions"><button data-key="7">${t("Wrong key · 7", "गलत बटन · 7")}</button><button data-key="">${t("No answer", "जवाब नहीं")}</button></div>`
 }
 `;

  if (!result && list.length && (!key || key === "3")) {
    const original = dayOf(selected);
    $("sim")
      .querySelector(".voice")
      .insertAdjacentHTML(
        "beforebegin",
        "<label>" +
          t("Date for rescheduling", "नई तारीख") +
          dayPicker("targetDay", drafts.get(selected)?.day || original, true) +
          "</label>",
      );
    $("targetDay").onchange = (e) => {
      drafts.set(selected, { ...drafts.get(selected), day: e.target.value });
    };
  }
  if (key && drafts.get(selected)?.memory) {
    const d = drafts.get(selected);
    for (const field of ["problem", "landmark", "slot"])
      $(field).value = d.memory[field] || "";
    $("prompt").textContent = question(d.missing[0]);
  }
  microphone(result?.id || selected, profile, home);
  const lastTimed =
    result || data.calls.find((c) => Number.isFinite(c.decisionMs));
  const panel = document.createElement("div");
  panel.className = "signalPanel";
  panel.innerHTML =
    '<div class="signalRow"><span id="connection" role="status">' +
    t("Voice idle", "माइक बंद") +
    "</span><small>" +
    (result ? t("Decision", "निर्णय") : t("Last decision", "पिछला निर्णय")) +
    " · <b>" +
    (Number.isFinite(lastTimed?.decisionMs)
      ? lastTimed.decisionMs + " ms"
      : "—") +
    '</b></small></div><div class="signalRow"><small>' +
    t("Mic level", "माइक स्तर") +
    '</small><meter data-input-level min="0" max="100" aria-label="' +
    t("Microphone level", "माइक स्तर") +
    '"></meter></div>';
  const voiceBox = $("sim").querySelector(".voice");
  if (voiceBox) voiceBox.after(panel);
  const chip = document.createElement("span");
  chip.id = "activity";
  chip.setAttribute("role", "status");
  $("sim").querySelector(".bar").append(chip);
  activity(result ? "done" : key ? "details" : "ready");
  if (!result && list.length && !key) {
    const controls = document.createElement("div");
    controls.innerHTML =
      '<button id="checkMic">' +
      t("Check microphone & speaker", "माइक्रोफ़ोन और स्पीकर जाँचें") +
      "</button>" +
      '<label class="rec"><input type="checkbox" id="record">' +
      t(
        "Record my microphone for playback until refresh",
        "रीफ़्रेश तक माइक्रोफ़ोन रिकॉर्ड करें",
      ) +
      "</label>" +
      '<label class="rec"><input type="checkbox" id="barge">' +
      t(
        "Interrupt prompts by speaking (use headphones)",
        "बोलकर एजेंट को रोकें (हेडफ़ोन लगाएँ)",
      ) +
      "</label>" +
      '<button class="primary hands" id="talk">' +
      t("Start voice conversation", "बातचीत शुरू करें") +
      '</button><div aria-live="polite" id="turns"></div><small>' +
      t(
        "Voice may use browser services or Gemini for short clips and spoken replies.",
        "आवाज़ के लिए ब्राउज़र या Gemini का उपयोग हो सकता है।",
      ) +
      "</small>";
    panel.after(controls);
    $("checkMic").onclick = () => {
      stop();
      microphoneCheck(t, locale());
    };
    $("talk").onclick = () => {
      recognition?.abort();
      window.speechSynthesis?.cancel();
      voice = true;
      started = performance.now();
      converse({
        phase: activity,
        understand: async (text) => {
          const parsed = await askDetails(text);
          return parsed.memory;
        },
        auto: $("autoLang").checked,
        record: $("record").checked,
        barge: $("barge").checked,
        button: $("talk"),
        output: $("turns"),
        t,
        locale: locale(),
        submit: (key, text, turns, clip, confidence) =>
          request(
            "/call",
            { id: selected, key, text, turns, confidence },
            clip,
          ),
      });
    };
  }
  if (result?.alternatives?.length)
    $("prompt").textContent +=
      t(" Available: ", " उपलब्ध समय: ") + result.alternatives.join(", ");
  if (result?.alternatives?.length && !result.resolution) {
    const row = document.createElement("div");
    row.className = "actions";
    for (const slot of recommended(result)) {
      const button = document.createElement("button");
      button.textContent = t("Review ", "समीक्षा ") + slot;
      button.onclick = () => selectAlternative(result, slot);
      row.append(button);
    }
    $("sim").querySelector(".voice").after(row);
  }
  if (retryCase) {
    const banner = document.createElement("p");
    banner.className = "decision";
    banner.textContent = t(
      "Retry in progress. Choose the new call outcome.",
      "फिर से कॉल। नया परिणाम चुनें।",
    );
    $("sim").querySelector(".voice").before(banner);
  }
  $("play").onclick = () => {
    started ??= performance.now();
    speak();
  };
  $("audio").onclick = () => {
    activity(result ? "done" : key ? "details" : "ready");
    voice = !voice;
    stop();
    $("audio").textContent = voice
      ? t("Voice on", "आवाज़ चालू")
      : t("Voice off", "आवाज़ बंद");
  };
  if ($("customer")) $("customer").onchange = (e) => pick(+e.target.value);
  if ($("back")) $("back").onclick = () => pick(selected);
  if ($("submit")) $("submit").onclick = submitTurn;
  document
    .querySelectorAll("[data-mic]")
    .forEach((b) => (b.onclick = () => listen(b.dataset.mic)));
  document.querySelectorAll("[data-key]").forEach(
    (b) =>
      (b.onclick = () => {
        started ??= performance.now();
        const k = b.dataset.key || null;
        if (["1", "3"].includes(k)) {
          key = k;
          sim();
          if (voice) speak();
        } else request("/call", { id: selected, key: k, text: "" });
      }),
  );
}
function render() {
  document.documentElement.lang = $("lang").value;
  $("brand").textContent = t("Voice AI Agent", "वॉइस एआई एजेंट");
  $("model").textContent =
    data.provider === "gemini"
      ? t("● Gemini configured", "● Gemini सेट")
      : data.live
        ? t("● OpenAI configured", "● OpenAI सेट")
        : t("● Local model", "● स्थानीय मॉडल");
  const tomorrow = new Date(data.day + "T12:00:00");
  viewDay ??= data.day;
  drawAnalytics();
  showAlerts(pending(), t, home);
  notifications(data, t, home);
  workspace({ t, data, profile, status, home, allowed, pending, pick, esc });
  $("date").textContent =
    t("First visit · ", "पहली विज़िट · ") +
    tomorrow.toLocaleDateString(locale(), {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
  $("reset").textContent = t("Reset simulation", "सिमुलेशन रीसेट");
  $("autoLabel").textContent = t("Auto-detect language", "भाषा पहचानें");
  $("title").textContent = t("Repair dispatch", "मरम्मत प्रबंधन");
  $("batch").textContent = t("Run sample calls", "नमूना कॉल चलाएँ");
  $("batch").hidden = !!data.calls.length;
  $("stats").innerHTML = [
    [t("Calls logged", "दर्ज कॉल"), data.calls.length],
    [
      t("Confirmed visits", "पुष्ट विज़िट"),
      data.schedule.filter((s) => s.status !== "hold").length,
    ],
    [t("Open handoffs", "समीक्षा बाकी"), pending().length],
    [t("Waiting list", "प्रतीक्षा सूची"), data.waiting],
  ]
    .map(
      ([name, n]) => "<div><small>" + name + "</small><b>" + n + "</b></div>",
    )
    .join("");
  sim();
  drawSchedule();
  $("queue").innerHTML =
    '<div class="bar"><h2>' +
    t("Human handoffs", "मानवीय समीक्षा") +
    '</h2><span class="tag">' +
    pending().length +
    '</span></div><div class="list">' +
    (pending()
      .map(
        (c) =>
          `<details class="entry" id="case${c.id}"><summary>${home(c.id)} · ${profile(c).name} ${c.assignee ? "→ " + esc(c.assignee) : ""} · <span class="${c.details?.intent === "urgent" ? "urgent" : ""}">${esc(hi() ? reply(c) : c.reason)}</span></summary><p>${esc(c.text)}</p><label>${t("Reviewer", "समीक्षक")}<select data-owner="${c.ticket}"><option value="">${t("Unassigned", "कोई नहीं")}</option>${reviewers.map((name) => "<option " + (c.assignee === name ? "selected" : "") + ">" + name + "</option>").join("")}</select></label>${reviewControls(c)}<textarea maxlength="500" aria-label="Review note" placeholder="${t("Add review note", "समीक्षा लिखें")}"></textarea><button data-ticket="${c.ticket}">${t("Save decision", "निर्णय सहेजें")}</button></details>`,
      )
      .join("") ||
      '<p class="empty">' +
        t("No cases awaiting review", "कोई समीक्षा बाकी नहीं") +
        "</p>") +
    "</div>";
  for (const c of pending()) {
    const node = $("case" + c.id);
    const decision = node.querySelector("select:not([data-owner])");
    if (c.action !== "suppress") {
      const label = document.createElement("label");
      label.textContent = t("Booking date", "तारीख");
      label.insertAdjacentHTML(
        "beforeend",
        dayPicker("reviewDay" + c.id, c.day || dayOf(c.id), true),
      );
      node.querySelector("textarea").before(label);
      label.querySelector("select").onchange = (e) => {
        const temp = document.createElement("div");
        temp.innerHTML = reviewControls({ ...c, day: e.target.value });
        decision.innerHTML = temp.querySelector("select").innerHTML;
      };
    }
    if (c.alternatives?.length) {
      const row = document.createElement("div");
      row.className = "actions";
      row.textContent = t("Closest openings", "निकटतम समय");
      for (const slot of recommended(c)) {
        const button = document.createElement("button");
        button.textContent = slot;
        button.onclick = () => selectAlternative(c, slot);
        row.append(button);
      }
      node.querySelector("p").after(row);
    }
  }
  document.querySelectorAll("[data-owner]").forEach(
    (select) =>
      (select.onchange = async () => {
        const parent = select.closest("details"),
          note = parent.querySelector("textarea").value,
          savedDay = parent.querySelector("[id^=reviewDay]")?.value,
          decision = parent.querySelector("select:not([data-owner])").value;
        await request("/assign", {
          ticket: select.dataset.owner,
          assignee: select.value,
        });
        const item = $(parent.id);
        if (item) {
          item.open = true;
          const day = item.querySelector("[id^=reviewDay]");
          if (day && savedDay) {
            day.value = savedDay;
            day.dispatchEvent(new Event("change"));
          }
          item.querySelector("textarea").value = note;
          item.querySelector("select:not([data-owner])").value = decision;
        }
      }),
  );
  document.querySelectorAll("[data-ticket]").forEach(
    (b) =>
      (b.onclick = () => {
        const note = b.previousElementSibling.value.trim();
        const value = b.parentElement.querySelector(
          "select:not([data-owner])",
        ).value;
        if (note)
          request("/resolve", {
            ticket: b.dataset.ticket,
            note,
            action: slots.includes(value) ? "book" : value,
            slot: value,
            day: slots.includes(value)
              ? b.closest("details").querySelector("[id^=reviewDay]")?.value
              : undefined,
          });
        else b.previousElementSibling.focus();
      }),
  );

  renderHistory({
    root: $("history"),
    data,
    t,
    home,
    esc,
    reply,
    retry: (c) => {
      if (busy) return;
      retryCase = c;
      pick(c.id);
      $("sim").scrollIntoView({ block: "start" });
      $("customer")?.focus({ preventScroll: true });
    },
    resolve: (c) => {
      if (busy) return;
      const item = $("case" + c.id);
      if (!item) return;
      item.open = true;
      item.scrollIntoView({ block: "center" });
      item.querySelector("select").focus({ preventScroll: true });
    },
  });
  const privacy = t("Speech privacy", "आवाज़ की गोपनीयता");
  $("foot").innerHTML = `
    <b>Voice AI Agent v1.0</b>
    <span>· ${t("Simulation Mode", "सिमुलेशन मोड")}</span>
    <span>· ${t("Database status above", "डेटाबेस स्थिति ऊपर देखें")}</span>
    <details>
      <summary aria-label="${privacy}" title="${privacy}">ⓘ</summary>
      <p>${t(
        "Browser speech services may process audio. If unavailable, short voice clips and playback text may be sent to Gemini. Optional microphone recordings stay in this tab until you refresh or close it.",
        "ब्राउज़र की आवाज़ सेवा विफल होने पर छोटे ऑडियो और बोलने का पाठ Gemini को भेजे जा सकते हैं। वैकल्पिक माइक्रोफ़ोन रिकॉर्डिंग इस टैब को रीफ़्रेश या बंद करने तक ही रहती हैं।",
      )}</p>
    </details>`;
}
$("lang").onchange = () => {
  stop();
  const fields = ["problem", "landmark", "slot"]
    .filter((id) => $(id))
    .map((id) => [id, $(id).value]);
  if (data) render();
  for (const [id, value] of fields) if ($(id)) $(id).value = value;
};
$("batch").onclick = () => request("/batch", {});
request("/state");

window.addEventListener("pagehide", () => {
  closeCheck();
  stop();
});

function drawSchedule() {
  const techs = ["Asha", "Dev", "Neel"];

  $("schedule").innerHTML =
    '<div class="bar"><h2>' +
    t("Technician schedule", "तकनीशियन समय सारणी") +
    "</h2><small>" +
    dayPicker("viewDay", viewDay) +
    '</small></div><div class="grid"><small>' +
    t("Time", "समय") +
    "</small>" +
    techs.map((x) => "<b>" + x + "</b>").join("") +
    slots
      .map(
        (slot) =>
          "<small>" +
          slot +
          "</small>" +
          techs
            .map((tech) => {
              const s = data.schedule.find(
                (r) => r.day === viewDay && r.slot === slot && r.tech === tech,
              );
              return s
                ? '<button class="tag ' +
                    s.status +
                    '" data-id="' +
                    s.id +
                    '">' +
                    home(s.id) +
                    "<br>" +
                    status(s.status) +
                    "</button>"
                : "<small>—</small>";
            })
            .join(""),
      )
      .join("") +
    "</div><small>" +
    t(
      "Select a visit to simulate a call or view its review status.",
      "कॉल या समीक्षा के लिए विज़िट चुनें।",
    ) +
    "</small>";
  calendar(data, viewDay, locale());
  document.querySelectorAll("[data-id]").forEach(
    (b) =>
      (b.onclick = () => {
        const id = +b.dataset.id;
        if (allowed().some((x) => x.id === id)) {
          pick(id);
          $("sim").scrollIntoView({ block: "nearest" });
        } else {
          const item = $("case" + id);
          if (item) {
            item.open = true;
            item.scrollIntoView({ block: "center" });
          } else
            $("error").textContent = t(
              "Calls blocked by customer.",
              "ग्राहक ने कॉल बंद की हैं।",
            );
        }
      }),
  );

  $("viewDay").onchange = (e) => {
    viewDay = e.target.value;
    drawSchedule();
    drawAnalytics();
  };
}
function drawAnalytics() {
  $("analytics").innerHTML = analytics(
    { ...data, schedule: data.schedule.filter((s) => s.day === viewDay) },
    t,
  );
}

function dayOf(id) {
  return data.schedule.find((s) => s.id === id)?.day || data.day;
}
function dayPicker(id, value, future = false) {
  const days = future
    ? data.days
    : [...new Set([...data.days, ...data.schedule.map((s) => s.day)])].sort();
  return (
    '<select aria-label="' +
    t("Visit date", "विज़िट तारीख") +
    '" id="' +
    id +
    '">' +
    days
      .map(
        (day) =>
          "<option " +
          (day === value ? "selected" : "") +
          ">" +
          day +
          "</option>",
      )
      .join("") +
    "</select>"
  );
}
function question(field) {
  return {
    problem: t("What is wrong with the appliance?", "उपकरण में क्या समस्या है?"),
    landmark: t("What landmark is nearby?", "पास में कौन सी जगह है?"),
    slot: t("Which time works for you?", "कौन सा समय ठीक रहेगा?"),
  }[field];
}
async function askDetails(text) {
  const response = await fetch("/understand", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, language: $("lang").value, run: data.run }),
  });
  if (!response.ok)
    throw Error(
      t(
        "Unable to read reply. Please try again.",
        "जवाब समझ नहीं आया। फिर प्रयास करें।",
      ),
    );
  return response.json();
}
async function submitTurn() {
  if (busy) return;
  const p = $("problem").value.trim(),
    l = $("landmark").value.trim(),
    s = $("slot").value;
  if (!p) return $("problem").focus();
  const id = selected,
    prior = drafts.get(id) || {};
  const text = l || s ? [p, l, s].join(" | ") : p;
  const turns = [...(prior.turns || []), $("prompt").textContent, text];
  const language = detect(text, $("lang").value);
  if ($("autoLang").checked) $("lang").value = language === "en" ? "en" : "hi";
  if ((!l || !s) && turns.length < 8) {
    busy = true;
    stop();
    activity("processing");
    $("sim").inert =
      $("queue").inert =
      $("schedule").inert =
      $("lang").disabled =
        true;
    let parsed;
    try {
      parsed = await askDetails(text);
    } catch (e) {
      $("error").textContent = e.message;
      activity("error");
      return;
    } finally {
      busy = false;
      $("sim").inert =
        $("queue").inert =
        $("schedule").inert =
        $("lang").disabled =
          false;
    }
    if (parsed.missing?.length) {
      drafts.set(id, {
        ...prior,
        turns,
        memory: parsed.memory,
        missing: parsed.missing,
      });
      render();
      const field = parsed.missing[0];
      $(field).focus();
      $("error").textContent = parsed.fallback
        ? t(
            "Using local fields. AI unavailable.",
            "AI उपलब्ध नहीं। स्थानीय फ़ील्ड का उपयोग।",
          )
        : "";
      if (voice) speak();
      return;
    }
    if (parsed.memory) {
      const { problem, landmark, slot } = parsed.memory;
      return request("/call", {
        id,
        key,
        text: [problem, landmark, slot].join(" | "),
        turns,
        language,
      });
    }
  }
  return request("/call", { id, key, text, turns, language });
}
$("reset").onclick = () => {
  if (!data || busy) return;
  if (
    confirm(
      t(
        "Archive the current simulation and start fresh with 10 mock bookings? Unfinished replies and local recordings will be cleared.",
        "वर्तमान सिमुलेशन सुरक्षित करके 10 नई बुकिंग शुरू करें? अधूरे जवाब और रिकॉर्डिंग हट जाएँगे।",
      ),
    )
  )
    request("/reset", { confirm: true });
};
async function checkHealth() {
  const node = $("health");
  try {
    const response = await fetch("/health", {
      signal: AbortSignal.timeout(6000),
    });
    const status = await response.json();
    node.textContent = [
      "PostgreSQL " + (status.postgres ? "✓" : "×"),
      "MongoDB " + (status.mongo ? "✓" : "×"),
    ].join(" · ");
    node.className = status.postgres && status.mongo ? "ok" : "bad";
    node.title = status.checkedAt;
  } catch {
    node.textContent = t(
      "Database status unavailable",
      "डेटाबेस की स्थिति उपलब्ध नहीं",
    );
    node.className = "bad";
  }
}
checkHealth();
setInterval(checkHealth, 30000);
