/** The speech features of the browser. Nothing here stores sound or sends it to our server. */

export type SpokenLanguage = "en" | "ur";
export type ListenError = "denied" | "silent" | "microphone" | "network" | "language" | "failed";
export type Listening = { stop: () => void; cancel: () => void };

type Recognition = {
  lang: string;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionClass = new () => Recognition;
type SpeechWindow = { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };

// Google knows ur-PK, but Microsoft only ur-IN. Both know en-IN, and Microsoft has no en-PK.
const LISTEN_TAGS: Record<SpokenLanguage, string[]> = { ur: ["ur-PK", "ur-IN"], en: ["en-IN", "en-US"] };
const VOICE_TAGS: Record<SpokenLanguage, string[]> = { ur: ["ur-PK", "ur"], en: ["en-IN", "en"] };
const ERRORS: Record<string, ListenError> = {
  "not-allowed": "denied",
  "service-not-allowed": "denied",
  "no-speech": "silent",
  "audio-capture": "microphone",
  network: "network",
  "language-not-supported": "language",
};
// Some browsers go silent in the middle of a longer text.
const MAX_SPOKEN_PART = 180;

function recognitionClass() {
  const { SpeechRecognition, webkitSpeechRecognition } = window as SpeechWindow;
  return SpeechRecognition ?? webkitSpeechRecognition;
}

export const canListen = () => recognitionClass() !== undefined;
export const canSpeak = () => "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

type ListenHandlers = {
  onWords: (words: string) => void;
  onHeard: () => void;
  onError: (error: ListenError) => void;
};

/** Listen to one question. After it ends, exactly one of onHeard and onError is called. */
export function listen(language: SpokenLanguage, handlers: ListenHandlers): Listening {
  const RecognitionApi = recognitionClass()!;
  const tags = [...LISTEN_TAGS[language]];
  let recognition: Recognition;
  let words = "";
  let stopping = false;
  let finished = false;

  function finish(error?: ListenError) {
    if (finished) return;
    finished = true;
    const problem = error ?? (words ? undefined : "silent");
    if (problem) handlers.onError(problem);
    else handlers.onHeard();
  }

  function begin() {
    let failure: ListenError | undefined;
    recognition = new RecognitionApi();
    recognition.lang = tags.shift()!;
    recognition.interimResults = true;
    recognition.onresult = ({ results }) => {
      if (finished) return;
      const heard = Array.from(results, (result) => result[0].transcript).join(" ");
      words = heard.replace(/\s+/g, " ").trim();
      handlers.onWords(words);
    };
    recognition.onerror = ({ error }) => {
      failure = ERRORS[error] ?? "failed";
    };
    recognition.onend = () => {
      if (failure === "language" && tags.length > 0 && !finished && !stopping) begin();
      else finish(failure);
    };
    try {
      recognition.start();
    } catch {
      finish("failed");
    }
  }

  begin();
  return {
    stop() {
      if (stopping) {
        // The browser did not react to the first tap.
        recognition.abort();
        finish();
        return;
      }
      stopping = true;
      recognition.stop();
    },
    cancel() {
      finished = true;
      recognition.abort();
    },
  };
}

/** The language of a text, judged by its script. */
export function languageOf(text: string): SpokenLanguage {
  const urdu = text.match(/[\u0600-\u06ff]/g)?.length ?? 0;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  return urdu > latin ? "ur" : "en";
}

/** A voice that really speaks this language, or nothing. Android writes tags as ur_PK. */
export function findVoice(voices: SpeechSynthesisVoice[], language: SpokenLanguage) {
  const tagOf = (voice: SpeechSynthesisVoice) => voice.lang.replace("_", "-").toLowerCase();
  for (const tag of VOICE_TAGS[language]) {
    const wanted = tag.toLowerCase();
    const voice = voices.find((item) => tagOf(item) === wanted || tagOf(item).startsWith(`${wanted}-`));
    if (voice) return voice;
  }
  return undefined;
}

/** The words without the markdown signs that a voice would read out. */
export function withoutMarkdown(text: string) {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:#{1,6}|[-*+>]|-{3,})\s+/gm, "")
    .replace(/[*`~|]+/g, " ")
    .replace(/_{2,}/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/^ | $/gm, "");
}

/** Split at sentences, then at commas and spaces if a sentence is still too long. */
export function splitForSpeech(text: string, limit = MAX_SPOKEN_PART): string[] {
  return text
    .split(/(?<=[.!?؟۔])\s+|\n+/)
    .flatMap((sentence) => {
      const parts: string[] = [];
      let rest = sentence.trim();
      while (rest.length > limit) {
        const start = rest.slice(0, limit);
        const comma = Math.max(start.lastIndexOf("،"), start.lastIndexOf(", "));
        const space = start.lastIndexOf(" ");
        const end = comma > limit / 3 ? comma + 1 : space > 0 ? space : limit;
        parts.push(rest.slice(0, end).trim());
        rest = rest.slice(end).trim();
      }
      return [...parts, rest];
    })
    .filter((part) => /[\p{L}\p{N}]/u.test(part));
}

/** Read a text aloud. Returns a function that stops it; onEnd is then not called. */
export function readAloud(text: string, voice: SpeechSynthesisVoice, onEnd: () => void) {
  const parts = splitForSpeech(withoutMarkdown(text));
  let active = true;
  // Chrome forgets an utterance, and its end event, if nothing refers to it.
  let current: SpeechSynthesisUtterance | undefined;

  function finish() {
    if (!active) return;
    active = false;
    onEnd();
  }
  function next() {
    if (!active) return;
    const part = parts.shift();
    if (part === undefined) {
      finish();
      return;
    }
    current = new SpeechSynthesisUtterance(part);
    current.voice = voice;
    current.lang = voice.lang;
    current.onend = next;
    current.onerror = finish;
    window.speechSynthesis.speak(current);
  }

  window.speechSynthesis.cancel();
  next();
  return () => {
    if (!active) return;
    active = false;
    current = undefined;
    window.speechSynthesis.cancel();
  };
}
