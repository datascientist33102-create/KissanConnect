import { Mic, X } from "lucide-react";
import { lazy, Suspense, useCallback, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { ErrorBoundary, Skeleton } from "../../components/ui";
import { canSpeakTo, topicOf, type Asked } from "./ask";
import "./widget.css";

const loadCard = () => import("./CompactChat");
const Card = lazy(loadCard);

/**
 * The ask box at the bottom of the page. It is only an input until somebody uses it:
 * the chat itself is loaded with the first question.
 */
export default function ChatWidget() {
  const { t } = useTranslation();
  const topic = topicOf(useLocation().pathname);
  const suggestion = t(`ask.suggest.${topic}`);
  const [text, setText] = useState("");
  const [asked, setAsked] = useState<Asked | null>(null);
  const [voice, setVoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const open = asked !== null || voice;

  function ask(spoken: boolean) {
    if (busy) return;
    // An empty box asks the question that it suggests.
    const own = text.trim();
    setAsked((last) => ({ id: (last?.id ?? 0) + 1, text: own || suggestion, topic: own ? undefined : topic, spoken }));
    setBusy(true);
  }

  const settle = useCallback((ok: boolean) => {
    setBusy(false);
    if (ok) setText(""); // otherwise the words stay, to be sent again
  }, []);

  function close() {
    setAsked(null);
    setVoice(false);
    setBusy(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    ask(false);
  }

  return (
    <div
      className="ask"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        close();
        input.current?.focus();
      }}
    >
      <form className="ask-form" onSubmit={submit}>
        <input
          ref={input}
          dir="auto"
          autoComplete="off"
          maxLength={2000}
          value={text}
          readOnly={busy}
          aria-label={t("ask.label")}
          placeholder={suggestion}
          onFocus={() => void loadCard().catch(() => undefined)}
          onChange={(event) => setText(event.target.value)}
        />
        {canSpeakTo() && (
          <button type="button" className="ask-icon" aria-label={t("ask.speak")} aria-pressed={voice} onClick={() => setVoice(!voice)}>
            <Mic size={20} aria-hidden="true" />
          </button>
        )}
        {/* aria-disabled keeps the keyboard focus here while the answer is prepared. */}
        <button type="submit" className="button button-primary" aria-disabled={busy || undefined}>
          {t("ask.send")}
        </button>
      </form>
      {open && (
        <section className="ask-card" aria-label={t("ask.card")}>
          <button
            type="button"
            className="ask-icon ask-close"
            aria-label={t("ask.close")}
            onClick={() => {
              close();
              input.current?.focus();
            }}
          >
            <X size={20} aria-hidden="true" />
          </button>
          <ErrorBoundary>
            <Suspense fallback={<Skeleton />}>
              <Card
                asked={asked}
                voice={voice}
                text={text}
                onText={setText}
                onSpoken={() => ask(true)}
                onSettled={settle}
                onLeave={close}
              />
            </Suspense>
          </ErrorBoundary>
        </section>
      )}
    </div>
  );
}
