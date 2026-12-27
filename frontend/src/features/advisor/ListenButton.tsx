import { Square, Volume2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { findVoice, languageOf } from "./speech";
import type { ReadAloud } from "./useReadAloud";

type Props = { aloud: ReadAloud; index: number; text: string; isLatest: boolean };

/** Without a voice for the language there is no button; the latest answer says why. */
export default function ListenButton({ aloud, index, text, isLatest }: Props) {
  const { t } = useTranslation("advisor");
  if (!aloud.voices) return null;
  const language = languageOf(text);
  if (!findVoice(aloud.voices, language)) {
    return isLatest ? <p className="no-voice">{t(`voice.noVoice.${language}`)}</p> : null;
  }
  const isReading = aloud.reading === index;
  const Icon = isReading ? Square : Volume2;
  return (
    <button
      type="button"
      className="listen-button"
      onClick={() => (isReading ? aloud.stop() : aloud.read(index, text))}
    >
      <Icon size={20} aria-hidden="true" />
      {t(isReading ? "voice.stopReading" : "voice.listen")}
    </button>
  );
}
