import { useState, useEffect, useRef } from "react";
import { CalendarDays, Mic, Volume2, Square } from "lucide-react";
import { say } from "../copy";

type Recognition = {
  processLocally: boolean;
  lang: string;
  start(): void;
  abort(): void;
  onresult: (event: { results: { transcript: string }[][] }) => void;
  onerror: () => void;
  onend: () => void;
};
type Recognizer = {
  new (): Recognition;
  install?(options: {
    langs: string[];
    processLocally: true;
  }): Promise<boolean>;
  available?(options: {
    langs: string[];
    processLocally: true;
  }): Promise<string>;
};
const speech = window as Window & {
  SpeechRecognition?: Recognizer;
  webkitSpeechRecognition?: Recognizer;
};
const Recognizer = speech.SpeechRecognition || speech.webkitSpeechRecognition;
const labels: Record<string, string[]> = {
  en: [
    "Pick time",
    "Listen",
    "Speak",
    "Cancel",
    "Review your message before sending.",
    "Voice unavailable on this device. Type your reply.",
    "Download offline speech",
    "Ready. Tap Speak.",
  ],
  hi: [
    "समय चुनें",
    "सुनें",
    "बोलें",
    "रोकें",
    "भेजने से पहले जाँच लें।",
    "इस डिवाइस पर आवाज़ उपलब्ध नहीं है। जवाब लिखें।",
    "ऑफ़लाइन स्पीच डाउनलोड करें",
    "तैयार है। बोलें दबाएँ।",
  ],
  ta: [
    "நேரம்",
    "கேட்க",
    "பேச",
    "நிறுத்து",
    "அனுப்பும் முன் சரிபார்க்கவும்.",
    "குரல் வசதி இல்லை. பதிலைத் தட்டச்சு செய்யவும்.",
    "குரல் தொகுப்பைப் பதிவிறக்கவும்",
    "தயார். பேச அழுத்தவும்.",
  ],
  hinglish: [
    "Slot chunein",
    "Sunein",
    "Bolein",
    "Rokein",
    "Bhejne se pehle check karein.",
    "Voice available nahi hai. Reply type karein.",
    "Offline speech download karein",
    "Ready. Bolein dabayein.",
  ],
};
export function ChatTools({
  lang,
  dates,
  reply,
  draft,
  busy,
  setDraft,
  listening,
  listen,
}: {
  lang: string;
  dates: string[];
  reply?: string;
  draft: string;
  busy: boolean;
  setDraft: (s: string) => void;
  listening: boolean;
  listen: (v: boolean) => void;
}) {
  const [pick, hear, speak, cancel, review, unavailable, download, installed] =
    labels[lang] || labels.en;
  const locale = lang === "hi" ? "hi-IN" : lang === "ta" ? "ta-IN" : "en-IN";
  const [open, toggle] = useState(false),
    [date, select] = useState(""),
    [note, info] = useState(""),
    [pack, offer] = useState(""),
    [installing, setInstalling] = useState(false),
    [playing, play] = useState(false);
  const mic = useRef<Recognition | null>(null),
    audio = useRef<SpeechSynthesisUtterance | null>(null);
  const generation = useRef(0);
  async function installPack() {
    if (!pack || !Recognizer?.install || installing) return;
    const current = generation.current;
    setInstalling(true);
    let success = false;
    try {
      success = await Recognizer.install({
        langs: [pack],
        processLocally: true,
      });
    } catch {
      /* The browser can deny the download. */
    }
    if (current !== generation.current) return;
    setInstalling(false);
    offer("");
    info(success ? installed : unavailable);
  }
  function stopAudio() {
    if (audio.current) {
      audio.current = null;
      window.speechSynthesis.cancel();
      play(false);
    }
  }
  function stopMic() {
    const active = mic.current;
    mic.current = null;
    listen(false);
    active?.abort();
  }
  useEffect(() => {
    function reset() {
      generation.current++;
      offer("");
      setInstalling(false);
      stopMic();
      stopAudio();
      info("");
      toggle(false);
    }
    function hide() {
      if (document.hidden) reset();
    }
    window.speechSynthesis?.getVoices();
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      reset();
    };
  }, [lang, reply]);
  function read() {
    if (playing) return stopAudio();
    info("");
    const voices = window.speechSynthesis
      ?.getVoices()
      .filter(
        (v) => v.localService && v.lang.split(/[-_]/)[0] === locale.slice(0, 2),
      );
    if (!voices?.length) return info(unavailable);
    const utterance = new SpeechSynthesisUtterance(reply);
    utterance.voice = voices.find((v) => v.lang === locale) || voices[0];
    utterance.lang = utterance.voice.lang;
    audio.current = utterance;
    utterance.onend = utterance.onerror = (event: SpeechSynthesisEvent) => {
      if (audio.current !== utterance) return;
      audio.current = null;
      play(false);
      if (event.type === "error") info(unavailable);
    };
    play(true);
    window.speechSynthesis.speak(utterance);
  }
  async function dictate() {
    if (listening) return stopMic();
    stopAudio();
    info("");
    toggle(false);
    offer("");
    if (!Recognizer?.available) return info(unavailable);
    let session: Recognition | undefined;
    try {
      session = new Recognizer();
      if (!("processLocally" in session)) return info(unavailable);
      session.lang = locale;
      session.processLocally = true;
      mic.current = session;
      listen(true);
      let ready = false,
        downloadable = "";
      for (const langCode of locale === "en-IN"
        ? [locale, "en-US"]
        : [locale]) {
        const state = await Recognizer.available({
          langs: [langCode],
          processLocally: true,
        });
        if (mic.current !== session) return;
        if (state === "downloadable" && !downloadable) downloadable = langCode;
        if (state === "available") {
          session.lang = langCode;
          ready = true;
          break;
        }
      }
      if (!ready) {
        stopMic();
        if (downloadable && Recognizer.install) offer(downloadable);
        else info(unavailable);
        return;
      }
      session.onresult = (e) => {
        if (mic.current !== session) return;
        const text = e.results[0][0].transcript.trim();
        stopMic();
        if (text && text.length <= 1500) {
          setDraft(text);
          info(review);
        } else info(unavailable);
      };
      session.onerror = () => {
        if (mic.current === session) {
          stopMic();
          info(unavailable);
        }
      };
      session.onend = () => {
        if (mic.current === session) {
          mic.current = null;
          listen(false);
        }
      };
      session.start();
    } catch {
      if (session && mic.current !== session) return;
      stopMic();
      info(unavailable);
    }
  }
  return (
    <section className="chatTools">
      {open && dates.length > 0 && !draft && (
        <div className="slotPicker">
          <div>
            {dates.map((d) => (
              <button
                key={d}
                aria-pressed={date === d}
                onClick={() => select(d)}
              >
                {new Date(d).toLocaleDateString(locale, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  timeZone: "Asia/Kolkata",
                })}
              </button>
            ))}
          </div>
          <div>
            {["morning", "afternoon", "evening"].map((slot) => (
              <button
                key={slot}
                disabled={!dates.includes(date) || busy}
                onClick={() => {
                  setDraft(date + " " + say(lang, slot) + "?");
                  toggle(false);
                  info(review);
                }}
              >
                {say(lang, slot)}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="shortcuts">
        {!!dates.length && (
          <button
            disabled={busy || listening || !!draft}
            aria-expanded={open}
            onClick={() => {
              toggle(!open);
              info("");
              select("");
            }}
          >
            <CalendarDays />
            {pick}
          </button>
        )}
        {reply && (
          <button disabled={listening} onClick={read}>
            {playing ? <Square /> : <Volume2 />}
            {playing ? cancel : hear}
          </button>
        )}
        <button
          disabled={busy || !!draft || installing}
          aria-pressed={listening}
          onClick={dictate}
        >
          {listening ? <Square /> : <Mic />}
          {listening ? cancel : speak}
        </button>
      </div>
      {pack && !draft && !open && (
        <div>
          <button disabled={installing} onClick={installPack}>
            {download} · {pack}
            {installing ? " …" : ""}
          </button>
        </div>
      )}
      <small role="status">{note === review && !draft ? "" : note}</small>
    </section>
  );
}
