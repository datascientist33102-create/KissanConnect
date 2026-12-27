import { useCallback, useEffect, useRef, useState } from "react";
import { canSpeak, findVoice, languageOf, readAloud } from "./speech";

// Voices load late, and a device without any voice never says so.
const VOICES_WAIT_MS = 2000;

/** The voices of this device, or undefined while the browser may still be loading them. */
function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[] | undefined>(canSpeak() ? undefined : []);

  useEffect(() => {
    if (!canSpeak()) return undefined;
    const speech = window.speechSynthesis;
    const update = () => {
      if (speech.getVoices().length > 0) setVoices(speech.getVoices());
    };
    update();
    const timer = window.setTimeout(() => setVoices(speech.getVoices()), VOICES_WAIT_MS);
    speech.addEventListener("voiceschanged", update);
    return () => {
      window.clearTimeout(timer);
      speech.removeEventListener("voiceschanged", update);
    };
  }, []);
  return voices;
}

/** Reads answers aloud, one at a time. An answer is known by its place in the chat. */
export function useReadAloud(chatId: string) {
  const voices = useVoices();
  const [reading, setReading] = useState<number | null>(null);
  const stopSpeech = useRef<(() => void) | undefined>(undefined);

  const stop = useCallback(() => {
    stopSpeech.current?.();
    stopSpeech.current = undefined;
    setReading(null);
  }, []);

  const read = useCallback(
    (index: number, text: string) => {
      const voice = findVoice(voices ?? [], languageOf(text));
      if (!voice) return;
      stop();
      setReading(index);
      stopSpeech.current = readAloud(text, voice, () => setReading(null));
    },
    [stop, voices],
  );

  // Another chat, a closed chat and a reloaded page must all be silent.
  useEffect(() => {
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [chatId, stop]);

  return { reading, read, stop, voices };
}

export type ReadAloud = ReturnType<typeof useReadAloud>;
