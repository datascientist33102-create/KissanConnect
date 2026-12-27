import { useCallback, useEffect, useRef, useState } from "react";
import { listen, type ListenError, type Listening, type SpokenLanguage } from "./speech";

/** Time to press Cancel before a spoken question is sent. */
export const SEND_DELAY_MS = 3000;

/** "waiting": the question would be sent now, but the check for guests is not finished. */
export type VoicePhase = "idle" | "listening" | "sending" | "waiting";

type Options = {
  chatId: string;
  language: SpokenLanguage;
  canSend: boolean;
  onWords: (words: string) => void;
  onSend: () => void;
};

export function useSpokenQuestion({ chatId, language, canSend, onWords, onSend }: Options) {
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [error, setError] = useState<ListenError | null>(null);
  const listening = useRef<Listening | undefined>(undefined);

  const cancel = useCallback(() => {
    listening.current?.cancel();
    listening.current = undefined;
    setPhase("idle");
    setError(null);
  }, []);

  useEffect(() => cancel, [cancel, chatId, language]);

  useEffect(() => {
    if (phase !== "sending") return undefined;
    const timer = window.setTimeout(() => setPhase("waiting"), SEND_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "waiting" || !canSend) return;
    setPhase("idle");
    onSend();
  }, [canSend, onSend, phase]);

  function start() {
    setError(null);
    setPhase("listening");
    listening.current = listen(language, {
      onWords,
      onHeard: () => setPhase("sending"),
      onError: (problem) => {
        setPhase("idle");
        setError(problem);
      },
    });
  }

  return { phase, error, start, cancel, stop: () => listening.current?.stop() };
}

export type SpokenQuestion = ReturnType<typeof useSpokenQuestion>;
