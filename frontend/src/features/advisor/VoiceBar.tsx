import { Mic, Square, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Notice } from "../../components/ui";
import type { SpokenQuestion } from "./useSpokenQuestion";

const NOTE_KEY = "kc-voice-note-read";
const looks = {
  idle: { Icon: Mic, label: "voice.speak" },
  listening: { Icon: Square, label: "voice.finish" },
  sending: { Icon: X, label: "voice.cancel" },
  waiting: { Icon: X, label: "voice.cancel" },
};

type Props = { voice: SpokenQuestion; disabled: boolean; onStart: () => void };

/** One large button. It speaks, stops or cancels, so that nobody has to look for another one. */
export default function VoiceBar({ voice, disabled, onStart }: Props) {
  const { t } = useTranslation("advisor");
  const [noteIsNew] = useState(() => !localStorage.getItem(NOTE_KEY));
  const [used, setUsed] = useState(false);
  const { phase, error } = voice;
  const { Icon, label } = looks[phase];
  // It stays while the microphone is on. After that the answer needs the room.
  const showNote = noteIsNew && (!used || phase === "listening");

  function press() {
    if (disabled) return;
    if (phase === "listening") voice.stop();
    else if (phase !== "idle") voice.cancel();
    else {
      localStorage.setItem(NOTE_KEY, "1");
      setUsed(true);
      onStart();
      voice.start();
    }
  }

  return (
    <div className="voice-bar">
      {error && <Notice kind="error">{t(`voice.errors.${error}`)}</Notice>}
      {/* aria-disabled keeps the keyboard focus here while the answer is prepared. */}
      <button type="button" className={`voice-button is-${phase}`} aria-disabled={disabled || undefined} onClick={press}>
        <Icon size={28} aria-hidden="true" />
        {t(label)}
      </button>
      <p className="voice-status" role="status">
        {phase !== "idle" && t(`voice.${phase}`)}
      </p>
      {showNote && <p className="voice-note">{t("voice.privacy")}</p>}
    </div>
  );
}
