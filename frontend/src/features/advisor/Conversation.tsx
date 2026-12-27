import { SendHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ErrorNotice } from "../../components/ui";
import GuestCheck from "./GuestCheck";
import type { AdvisorChat } from "./useAdvisorChat";
import "./advisor.css";

/** Models use **bold**. Show it as bold, and leave everything else as plain text. */
export function AnswerText({ text }: { text: string }) {
  return text
    .split(/\*\*(.+?)\*\*/g)
    .map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part));
}

type Props = { compact?: boolean; chat: AdvisorChat; fieldId?: string };

export default function Conversation({ compact = false, chat, fieldId }: Props) {
  const { t } = useTranslation("advisor");
  const { messages, loading, error, blocked } = chat;
  const [question, setQuestion] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages, loading, error]);

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (await chat.sendQuestion(question, fieldId)) setQuestion("");
    input.current?.focus();
  }

  return (
    <div className={compact ? "chat is-compact" : "chat"}>
      <div className="chat-messages" ref={list} role="log" aria-live="polite" tabIndex={0} aria-label={t("title")}>
        {messages.length === 0 && !loading && (
          <div className="chat-empty">
            <h2>{t("emptyTitle")}</h2>
            <p>{t("emptyBody")}</p>
            {["rust", "water", "scout"].map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  setQuestion(t(`suggest.${name}`));
                  input.current?.focus();
                }}
              >
                {t(`suggest.${name}`)}
              </button>
            ))}
          </div>
        )}
        {messages.map((message, index) => (
          <article key={index} className={`chat-message from-${message.role}`}>
            <h3>{t(message.role === "user" ? "you" : "advisor")}</h3>
            <p dir="auto">
              <AnswerText text={message.content} />
            </p>
          </article>
        ))}
        {loading && (
          <p className="chat-thinking">
            <span aria-hidden="true" />
            <span aria-hidden="true" />
            <span aria-hidden="true" />
            {t("thinking")}
          </p>
        )}
        {error !== null && <ErrorNotice error={error} />}
      </div>
      <GuestCheck captcha={chat.captcha} />
      <form className="chat-form" onSubmit={submit}>
        <textarea
          ref={input}
          dir="auto"
          rows={compact ? 1 : 2}
          maxLength={2000}
          value={question}
          readOnly={loading}
          aria-label={t("question")}
          placeholder={t("question")}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            // isComposing: Enter may only be confirming a word in an Urdu keyboard.
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void submit();
            }
          }}
        />
        <button className="chat-send" type="submit" aria-label={t("send")} disabled={loading || blocked || !question.trim()}>
          <SendHorizontal size={22} aria-hidden="true" />
        </button>
      </form>
      <p className="chat-disclaimer">{t("disclaimer")}</p>
    </div>
  );
}
