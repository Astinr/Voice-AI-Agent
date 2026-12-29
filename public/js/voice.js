import { say, hear } from "./speech.js";
import { detect, timeFrom } from "./language.js";
import { guidance } from "./microphone.js";
import { recordMic } from "./callTools.js";
// By default the microphone waits for playback. Headset users can opt into overlapping turns.
let current;
export function endConversation() {
  if (!current) return;

  const session = current;
  current = null;
  session.controller.abort();
  window.speechSynthesis?.cancel();
  session.finish();
}
export async function converse({
  button,
  output,
  t,
  locale,
  submit,
  phase = () => {},
  record = false,
  barge = false,
  auto = false,
  understand,
}) {
  if (current) return endConversation();
  let finishRecording, clip;
  const original = button.textContent;
  const session = (current = {
    controller: new AbortController(),
    finish() {
      session.playback?.abort();
      phase("ready");
      clip = finishRecording?.();
      button.textContent = original;
      document.querySelector(".wave")?.classList.remove("speaking");
    },
  });
  const turns = [];
  let confidence;
  button.textContent = t("End conversation", "बातचीत रोकें");
  const show = (line) => (output.textContent = [...turns, line].join("\n"));
  const active = () => {
    if (current !== session) throw Error("stopped");
  };
  async function ask(prompt) {
    active();
    turns.push(t("Agent · ", "एजेंट · ") + prompt);
    show("");
    const wave = document.querySelector(".wave");
    phase("speaking");
    wave.classList.add("speaking");
    const playback = (session.playback = new AbortController());
    let speaking = true;
    const interrupt = () => {
      if (!speaking || playback.signal.aborted) return;
      playback.abort();
      phase("listening");
    };
    const spoken = say(prompt, locale, playback.signal)
      .catch((e) => {
        if (!playback.signal.aborted) {
          if (!barge) throw e;
          show(prompt);
        }
      })
      .finally(() => {
        speaking = false;
        wave.classList.remove("speaking");
        if (barge && session === current && listening) phase("listening");
      });
    let listening = false;
    if (!barge) await spoken;
    active();
    let answer;
    for (let attempt = 0; attempt < 2; attempt++) {
      active();
      try {
        answer = await hear(
          locale,
          session.controller.signal,
          (state, engine) => {
            listening = state === "listening";
            if (speaking && listening) return;
            phase(state);
            show(
              engine +
                " · " +
                (state === "listening"
                  ? t("Listening…", "सुन रहे हैं…")
                  : t("Processing…", "जाँच जारी…")),
            );
          },
          show,
          {
            onset: interrupt,
            confidence: (value) => {
              if (value >= 0 && value <= 1)
                confidence = Math.min(confidence ?? 1, value);
            },
          },
        );
        interrupt();
        await spoken;
        if (
          barge &&
          answer.trim().toLowerCase() === prompt.trim().toLowerCase()
        )
          throw Object.assign(Error("echo"), { code: "no-speech" });
        break;
      } catch (e) {
        if (e.code !== "no-speech" || attempt === 1) throw e;
      }
    }
    active();
    turns.push(t("You · ", "आप · ") + answer);
    show("");
    if (auto) {
      const lang = detect(answer, locale.startsWith("hi") ? "hi" : "en");
      locale = lang === "en" ? "en-IN" : "hi-IN";
      t = (en, hi) => (lang === "en" ? en : hi);
    }
    return answer;
  }
  const special =
    /burning|burnt smell|smells? burnt|जल रही|जली हुई|smoke|spark|do not call|don.t call|stop calling|not be home|away|how much|payment|fee|cost|[?]|जलने|चिंगारी|धुआ|मत कर|घर पर नहीं|कितन|शुल्क/i;
  function send(key, text) {
    active();
    endConversation();
    submit(key, text, turns, clip, confidence);
  }
  try {
    if (record) {
      finishRecording = await recordMic();
      if (current !== session) {
        finishRecording();
        return;
      }
      button.textContent = t("Recording microphone · Stop", "रिकॉर्डिंग बंद करें");
    }
    let key;
    for (let i = 0; i < 2 && !key; i++) {
      const choice = await ask(
        t("Say confirm, cancel, or reschedule.", "पुष्टि, रद्द या समय बदलें बोलें।"),
      );
      if (/not sure|maybe|unsure|पता नहीं|शायद/i.test(choice))
        return send("1", choice);
      if (special.test(choice)) return send("1", choice);
      key = /reschedule|change|बदल|तीन|^3/i.test(choice)
        ? "3"
        : /cancel|रद्द|कैंसल|दो|^2/i.test(choice)
          ? "2"
          : /confirm|yes|पुष्टि|पक्की|कन्फर्म|हां|हाँ|एक|^1/i.test(choice)
            ? "1"
            : null;
    }
    if (!key) return send("7", "");
    if (key === "2") {
      const yes = await ask(
        t(
          "Cancel this visit? Say yes to proceed.",
          "विज़िट रद्द करनी है? हाँ बोलें।",
        ),
      );
      if (special.test(yes)) return send("1", yes);
      if (/^(yes|हाँ|हां|जी हाँ)/i.test(yes)) return send("2", "");
      return;
    }
    const problem = await ask(
      t("What is wrong with the appliance?", "उपकरण में क्या समस्या है?"),
    );
    if (special.test(problem)) return send(key, problem);
    let known = {};
    if (understand) {
      phase("processing");
      try {
        known = (await understand(problem)) || {};
      } catch {
        known = {};
      }
      active();
    }
    const place =
      known.landmark ||
      (await ask(t("What landmark is nearby?", "पास में कौन सी जगह है?")));
    if (special.test(place)) return send(key, place);
    let time = known.slot;
    for (let i = 0; i < 2 && !time; i++) {
      const value = await ask(
        t(
          "Choose nine AM, eleven AM, two PM or four PM.",
          "सुबह नौ, ग्यारह, दोपहर दो या चार बजे चुनें।",
        ),
      );
      if (special.test(value)) return send(key, value);
      time = timeFrom(value);
      if (time) break;
    }
    send(key, [known.problem || problem, place, time || ""].join(" | "));
  } catch (e) {
    if (current === session)
      show(
        t("Voice stopped. Use the keypad. ", "आवाज़ रुकी। बटन चुनें। ") +
          (e.code || e.name === "NotAllowedError"
            ? guidance(e.code || e, t)
            : e.message),
      );
  } finally {
    if (current === session) endConversation();
  }
}
