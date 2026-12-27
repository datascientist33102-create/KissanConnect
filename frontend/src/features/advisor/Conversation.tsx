import { SendHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ErrorNotice } from "../../components/ui";
import GuestCheck from "./GuestCheck";
import ListenButton from "./ListenButton";
import { canListen, type SpokenLanguage } from "./speech";
import type { AdvisorChat } from "./useAdvisorChat";
import { useReadAloud } from "./useReadAloud";
import { useSpokenQuestion } from "./useSpokenQuestion";
import VoiceBar from "./VoiceBar";
import "./advisor.css";

/** Models use **bold**. Show it as bold, and leave everything else as plain text. */
export function AnswerText({ text }: { text: string }) {
  return text
    .split(/\*\*(.+?)\*\*/g)
    .map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part));
}

const MAX_QUESTION = 2000;

type Props = { compact?: boolean; chat: AdvisorChat; fieldId?: string };

export default function Conversation({ compact = false, chat, fieldId }: Props) {
  const { t, i18n } = useTranslation("advisor");
  const { messages, loading, error, blocked } = chat;
  const [question, setQuestion] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  // What the voice wrote into the box. A new recording replaces it, but never typed words.
  const heard = useRef("");
  // The place in the chat of an answer that must be read aloud, because the question was spoken.
  const readNext = useRef<number | null>(null);
  const typed = useRef("");

  const aloud = useReadAloud(chat.sessionId);
  const voice = useSpokenQuestion({
    chatId: chat.sessionId,
    language: i18n.language as SpokenLanguage,
    canSend: !blocked && !loading,
    onWords: (words) => {
      heard.current = `${typed.current} ${words}`.trim().slice(0, MAX_QUESTION);
      setQuestion(heard.current);
    },
    onSend: () => void submit(),
  });
  const isListening = voice.phase === "listening";

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages, loading, error]);

  const { read, voices } = aloud;
  useEffect(() => {
    if (readNext.current === null || !voices) return;
    const answer = messages[readNext.current];
    if (answer?.role !== "assistant") return;
    read(readNext.current, answer.content);
    readNext.current = null;
  }, [messages, read, voices]);

  function edit(text: string) {
    voice.cancel();
    setQuestion(text);
  }

  function startVoice() {
    aloud.stop();
    typed.current = question === heard.current ? "" : question.trim();
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (isListening) return;
    voice.cancel();
    const wasSpoken = question !== "" && question === heard.current;
    readNext.current = wasSpoken ? messages.length + 1 : null;
    if (await chat.sendQuestion(question, fieldId)) setQuestion("");
    else readNext.current = null;
    // Focus would open the keyboard of a phone, which somebody who speaks does not need.
    if (!wasSpoken) input.current?.focus();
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
                  edit(t(`suggest.${name}`));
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
            {message.role === "assistant" && (
              <ListenButton
                aloud={aloud}
                index={index}
                text={message.content}
                isLatest={index === messages.length - 1}
              />
            )}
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
      {canListen() && (
        <VoiceBar voice={voice} disabled={loading || chat.captcha.signInRequired} onStart={startVoice} />
      )}
      <form className="chat-form" onSubmit={submit}>
        <textarea
          ref={input}
          dir="auto"
          rows={compact && voice.phase === "idle" ? 1 : 2}
          maxLength={MAX_QUESTION}
          value={question}
          readOnly={loading || isListening}
          aria-label={t("question")}
          placeholder={t("question")}
          onChange={(event) => edit(event.target.value)}
          onKeyDown={(event) => {
            // isComposing: Enter may only be confirming a word in an Urdu keyboard.
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void submit();
            }
          }}
        />
        <button className="chat-send" type="submit" aria-label={t("send")} disabled={loading || blocked || isListening || !question.trim()}>
          <SendHorizontal size={22} aria-hidden="true" />
        </button>
      </form>
      <p className="chat-disclaimer">{t("disclaimer")}</p>
    </div>
  );
}
