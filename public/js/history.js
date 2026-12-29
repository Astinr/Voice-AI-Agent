import { timeline, translatePrompt } from "./transcript.js";
import {
  duration,
  profile,
  retryTime,
  recordings,
  downloadReport,
  download,
  filterCalls,
} from "./callTools.js";
let query = "",
  filter = "all",
  timer;
export function renderHistory({
  root,
  data,
  t,
  home,
  esc,
  reply,
  retry,
  resolve,
}) {
  const missed = t("No Answer", "जवाब नहीं");
  const review = t("Human review", "मानवीय समीक्षा");
  function conversation(c) {
    const agent = t("AI Agent", "एआई एजेंट"),
      customer = t("Customer", "ग्राहक");
    const lines = [];
    const add = (who, text) => {
      if (text)
        lines.push(
          '<div class="bubble ' +
            (who === customer ? "customer" : "agent") +
            '"><b>' +
            who +
            "</b><div>" +
            esc(text) +
            "</div></div>",
        );
    };
    if (c.turns?.length) {
      c.turns.forEach((line, i) => {
        const text = line.replace(/^(Agent|You|एजेंट|आप) · /, "");
        if (i % 2) add(customer, text);
        else add(agent, translatePrompt(text, t));
      });
    } else {
      add(
        agent,
        t(
          c.transcript[0],
          "विज़िट पक्की करने के लिए एक, रद्द करने के लिए दो या समय बदलने के लिए तीन दबाएँ।",
        ),
      );
      add(
        customer,
        c.key === null
          ? t("No response.", "कोई जवाब नहीं।")
          : t("Pressed ", "बटन दबाया ") + c.key,
      );
      if (c.text) {
        add(
          agent,
          t(
            "What is the problem, nearby landmark and preferred slot?",
            "समस्या, नज़दीकी जगह और समय बताएं।",
          ),
        );
        add(customer, c.text);
      }
    }
    if (c.key !== null) add(agent, reply(c));
    if (c.followup) add(agent, t(c.followup.en, c.followup.hi));
    return (
      '<div class="turnbar"><b>' +
      t("Conversation", "बातचीत") +
      '</b><button data-step="-1" aria-label="' +
      t("Previous turn", "पिछला संवाद") +
      '">‹</button><output aria-live="polite"></output><button data-step="1" aria-label="' +
      t("Next turn", "अगला संवाद") +
      '">›</button><button data-all>' +
      t("Step through", "एक-एक देखें") +
      "</button></div>" +
      lines.join("")
    );
  }
  function card(c, i) {
    const open = c.human && !c.resolution,
      urgent = c.details?.intent === "urgent";
    const no = c.key === null,
      blocked = c.action === "suppress";
    const canRetry =
      open && no && data.schedule.some((s) => s.id === c.id && !s.blocked);
    const title = no
      ? missed
      : blocked
        ? t("Do not call", "कॉल बंद")
        : urgent
          ? t("Urgent", "तत्काल")
          : c.action === "book"
            ? t("Confirmed", "पुष्ट")
            : c.action === "cancel"
              ? t("Cancelled", "रद्द")
              : c.key === "7"
                ? t("Invalid key", "गलत बटन")
                : t("Review required", "समीक्षा आवश्यक");
    const outcome = no
      ? t("Unsuccessful", "असफल")
      : c.key === "7"
        ? t("Incomplete", "अधूरा")
        : t("Connected", "संपर्क हुआ");
    const owner = c.assignee
      ? esc(c.assignee)
      : open
        ? review
        : c.resolution
          ? t("Review closed", "समीक्षा बंद")
          : t("AI Agent", "एआई एजेंट");
    const next =
      c.followup && !c.resolution
        ? t(
            "Follow-up sent · Awaiting response",
            "संदेश भेजा गया · जवाब की प्रतीक्षा",
          )
        : c.resolution
          ? {
              retry: t("See newer attempt", "अगली कोशिश देखें"),
              book: t("Visit confirmed", "विज़िट पक्की"),
              cancel: t("Visit cancelled", "विज़िट रद्द"),
              hold: t("Keep on hold", "लंबित रखें"),
            }[c.resolution.action]
          : blocked
            ? t("Review offline", "ऑफ़लाइन समीक्षा")
            : urgent
              ? t("Escalate immediately", "तुरंत समीक्षा करें")
              : no
                ? t("Retry later", "बाद में प्रयास करें")
                : open
                  ? t("Review details", "विवरण देखें")
                  : c.action === "book"
                    ? t("Attend scheduled visit", "तय समय पर जाएँ")
                    : t("No further action", "कोई कार्रवाई नहीं");
    const due = c.followup ? null : retryTime(c);
    const info = profile(c);
    const audio = recordings.get(c.ticket);
    const stamp = c.created
      ? new Date(c.created).toLocaleString(t("en-IN", "hi-IN"), {
          dateStyle: "medium",
          timeStyle: "short",
        })
      : "";
    return `<details class="record" ${i === 0 ? "open" : ""}><summary><b>${home(c.id)} · ${info.name}</b><span class="badge ${no || urgent ? "red" : c.action === "book" ? "green" : "amber"}">${title}</span><time>${esc(stamp)}</time></summary>
 <div class="record-body"><dl>${[
   [t("Booked appliance", "उपकरण"), info.appliance],
   [
     t("Language", "भाषा"),
     c.language === "hinglish"
       ? "Hinglish"
       : (c.language || (/[ऀ-ॿ]/.test(c.text) ? "hi" : "en")) === "hi"
         ? "हिन्दी"
         : "English",
   ],
   [t("Duration", "अवधि"), duration(c)],
   [
     t("Decision time", "निर्णय समय"),
     Number.isFinite(c.decisionMs) ? c.decisionMs + " ms" : "—",
   ],
   [
     t("Lowest speech confidence", "न्यूनतम आवाज़ विश्वास अंक"),
     Number.isFinite(c.confidence) ? Math.round(c.confidence * 100) + "%" : "—",
   ],
   [t("Reported problem", "समस्या"), esc(info.problem) || "—"],
   [t("Call status", "कॉल स्थिति"), outcome],
   [t("Assigned to", "ज़िम्मेदारी"), owner],
   [
     t("Next action", "अगला कदम"),
     due ? '<span data-due="' + due + '"></span>' : next,
   ],
 ]
   .map(([a, b]) => "<div><dt>" + a + "</dt><dd>" + b + "</dd></div>")
   .join("")}</dl>
 <p class="decision"><b>${t("Call summary", "कॉल सारांश")}</b> · ${esc([info.name, info.problem || info.appliance, title, c.assignment?.day, c.assignment?.slot, next].filter(Boolean).join(" · "))}</p>
 ${audio ? '<audio controls preload="none" src="' + audio + '"></audio>' : ""}<div class="messages">${conversation(c)}</div>
 ${c.retrieval ? '<div class="match">' + t("FAQ similarity", "FAQ समानता") + " · " + Number(c.retrieval.score).toFixed(3) + " / 1 · " + esc(c.retrieval.method) + "<br><small>" + t("Cosine similarity, not a probability", "कोसाइन समानता, संभावना नहीं") + "</small></div>" : ""}
 ${c.warning ? "<p>" + esc(c.warning) + " · " + esc(c.engine) + "</p>" : ""}
 <div class="decision"><b>${t("Decision", "निर्णय")}</b> ${esc(no ? t("Customer unavailable. Visit held for review.", "ग्राहक उपलब्ध नहीं। विज़िट समीक्षा के लिए लंबित है।") : t(c.reason, reply(c)))}
 ${c.resolution?.note ? "<p>" + esc(c.resolution.note) + "</p>" : ""}</div>
 ${
   c.human
     ? '<div class="timeline"><b>' +
       t("Review timeline", "समीक्षा क्रम") +
       "</b>" +
       timeline(c, t)
         .map((line) => "<p>" + esc(line) + "</p>")
         .join("") +
       "</div>"
     : ""
 }
 <div class="actions">${canRetry ? '<button class="primary" data-retry>' + t("Retry Call", "फिर कॉल करें") + "</button>" : ""}
 <button data-json aria-expanded="false" aria-controls="json-${i}">${t("View JSON", "JSON देखें")}</button>
 ${open ? "<button data-review>" + t("Resolve Case", "मामला सुलझाएँ") + "</button>" : ""}</div>
 <pre hidden id="json-${i}">${esc(JSON.stringify(c, null, 2))}</pre></div></details>`;
  }
  function draw() {
    const calls = filterCalls(data.calls, query, filter);
    const list = root.querySelector?.("[data-list]") || root;
    list.innerHTML =
      calls.map(card).join("") ||
      '<p class="empty">' +
        (data.calls.length
          ? t("No matching calls", "कोई मेल नहीं")
          : t("Completed calls will appear here.", "पूरी कॉल यहाँ दिखेंगी।")) +
        "</p>";
    root.querySelectorAll(".record").forEach((el, i) => {
      const bubbles = Array.from(el.querySelectorAll?.(".bubble") || []);
      if (bubbles.length) {
        let index = -1;
        const all = el.querySelector("[data-all]"),
          label = el.querySelector("output");
        function select(n) {
          index = n;
          bubbles.forEach((b, j) => {
            b.hidden = index !== -1 && index !== j;
            b.dataset.turn = j + 1;
          });
          label.textContent =
            index < 0
              ? bubbles.length + " " + t("turns", "संवाद")
              : index + 1 + " / " + bubbles.length;
          all.textContent =
            index < 0 ? t("Step through", "एक-एक देखें") : t("Show all", "सभी देखें");
          el.querySelector('[data-step="-1"]').disabled = index === 0;
          el.querySelector('[data-step="1"]').disabled =
            index === bubbles.length - 1;
        }
        all.onclick = () => select(index < 0 ? 0 : -1);
        el.querySelectorAll("[data-step]").forEach(
          (b) =>
            (b.onclick = () => {
              const delta = Number(b.dataset.step);
              select(
                index < 0
                  ? delta > 0
                    ? 0
                    : bubbles.length - 1
                  : index + delta,
              );
            }),
        );
        select(-1);
      }
      const json = el.querySelector("[data-json]"),
        pre = el.querySelector("pre");
      json.onclick = () => {
        pre.hidden = !pre.hidden;
        json.setAttribute("aria-expanded", String(!pre.hidden));
        json.textContent = pre.hidden
          ? t("View JSON", "JSON देखें")
          : t("Hide JSON", "JSON छिपाएँ");
      };
      el.querySelector("[data-retry]")?.addEventListener("click", () =>
        retry(calls[i]),
      );
      el.querySelector("[data-review]")?.addEventListener("click", () =>
        resolve(calls[i]),
      );
    });

    if (root.querySelector) {
      root.querySelector("[data-report]").disabled = root.querySelector(
        "[data-download]",
      ).disabled = !calls.length;
      root.querySelector("[data-count]").textContent =
        calls.length + " / " + data.calls.length;
    }
    update();
  }
  let fetching = false;
  async function syncFollowups() {
    if (
      fetching ||
      !data.calls.some(
        (c) => !c.followup && retryTime(c) && retryTime(c) <= Date.now(),
      )
    )
      return;
    fetching = true;
    try {
      const response = await fetch("/state");
      if (!response.ok || !root.isConnected) return;
      const fresh = await response.json();
      let changed = false;
      for (const c of data.calls) {
        const item = fresh.calls.find((x) => x.ticket === c.ticket);
        if (item?.followup && !c.followup) {
          c.followup = item.followup;
          changed = true;
        }
      }
      if (changed && root.querySelector("[data-list]") === container) draw();
    } catch {
    } finally {
      fetching = false;
    }
  }
  let container;
  function update() {
    const now = Date.now();
    root.querySelectorAll("[data-due]").forEach((node) => {
      if (!node.dataset) return;
      const when = Number(node.dataset.due);
      node.textContent =
        when <= now
          ? t("Retry due now", "अब कॉल करें")
          : t("Retry at ", "फिर कॉल ") +
            new Date(when).toLocaleTimeString(t("en-IN", "hi-IN"), {
              hour: "2-digit",
              minute: "2-digit",
            });
    });
  }
  if (root.querySelector) {
    clearInterval(timer);
    const options = {
      all: t("All calls", "सभी कॉल"),
      missed: t("No answer", "जवाब नहीं"),
      due: t("Retries due", "दोबारा कॉल"),
      open: t("Open reviews", "समीक्षा बाकी"),
      urgent: t("Urgent", "तत्काल"),
      closed: t("Closed reviews", "बंद समीक्षा"),
      book: t("Confirmed", "पुष्ट"),
      cancel: t("Cancelled", "रद्द"),
      suppress: t("Do not call", "कॉल बंद"),
    };
    root.innerHTML =
      '<div class="bar" style="flex-wrap:wrap"><h2>' +
      t("Call history", "कॉल इतिहास") +
      " <small data-count></small></h2><div class=actions><button class=primary data-report>" +
      t("Download PDF", "PDF डाउनलोड") +
      "</button><button data-download>" +
      t("Export CSV", "CSV डाउनलोड") +
      '</button></div></div><div class="filters"><input type="search" aria-label="Search calls" placeholder="' +
      t("Search name, home, appliance or notes", "नाम या उपकरण खोजें") +
      '"><select aria-label="Filter calls">' +
      Object.entries(options)
        .map(([k, v]) => '<option value="' + k + '">' + v + "</option>")
        .join("") +
      "</select></div><p data-reminder></p><div data-list></div>";
    const field = root.querySelector("input"),
      choice = root.querySelector("select");
    root.onOpenCall && root.removeEventListener("open-call", root.onOpenCall);
    root.onOpenCall = (e) => {
      const index = data.calls.findIndex((c) => c.ticket === e.detail);
      if (index < 0) return;
      field.value = query = "";
      choice.value = filter = "all";
      draw();
      const cards = root.querySelectorAll(".record");
      cards.forEach((card, i) => (card.open = i === index));
      cards[index].scrollIntoView({ block: "start" });
      cards[index].querySelector("summary").focus({ preventScroll: true });
    };
    root.addEventListener("open-call", root.onOpenCall);
    field.value = query;
    choice.value = filter;
    field.oninput = () => {
      query = field.value;
      draw();
    };
    choice.onchange = () => {
      filter = choice.value;
      draw();
    };
    root.querySelector("[data-report]").onclick = () =>
      downloadReport(filterCalls(data.calls, query, filter));
    root.querySelector("[data-download]").onclick = () =>
      download(filterCalls(data.calls, query, filter));
    let previous = -1;
    const tick = () => {
      const n = filterCalls(data.calls, "", "due").length;
      root.querySelector("[data-reminder]").textContent = n
        ? n + t(" missed calls ready to retry", " कॉल फिर से करें")
        : "";
      if (filter === "due" && previous !== n) draw();
      previous = n;
      update();
    };
    container = root.querySelector("[data-list]");
    tick();
    timer = setInterval(() => {
      tick();
      syncFollowups();
    }, 10000);
  }
  draw();
}
