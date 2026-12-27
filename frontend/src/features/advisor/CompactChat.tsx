import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { ErrorNotice, photo } from "../../components/ui";
import { api } from "../../lib/api";
import { topicIn, TOPICS, type Asked } from "./ask";
import { AnswerText } from "./Conversation";
import GuestCheck from "./GuestCheck";
import ListenButton from "./ListenButton";
import type { SpokenLanguage } from "./speech";
import { useAdvisorChat } from "./useAdvisorChat";
import { useReadAloud } from "./useReadAloud";
import { useSpokenQuestion } from "./useSpokenQuestion";
import VoiceBar from "./VoiceBar";

type Props = {
  asked: Asked | null;
  /** The farmer wants to speak: show the large voice button. */
  voice: boolean;
  /** The words in the ask box. Speech writes into it. */
  text: string;
  onText: (text: string) => void;
  onSpoken: () => void;
  onSettled: (ok: boolean) => void;
  onLeave: () => void;
};

/** The answer card above the ask box: the last question, its answer and the page that shows more. */
export default function CompactChat({ asked, voice, text, onText, onSpoken, onSettled, onLeave }: Props) {
  const { t, i18n } = useTranslation();
  const { status, user } = useAuth();
  const { pathname } = useLocation();
  const chat = useAdvisorChat();
  const { sendQuestion, blocked, loading, messages, error } = chat;
  const [result, setResult] = useState({ id: 0, ok: false });
  const [opened, setOpened] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const sent = useRef(0);

  // The same query as in useAdvisorChat. Until it is answered nobody knows if a guest must pass a check.
  const rules = useQuery({ queryKey: ["advisor-config"], enabled: !user, queryFn: () => api("/advisor/config") });
  const ready = opened && status === "ready" && (Boolean(user) || !rules.isPending) && !blocked && !loading;

  // The chat restores its earlier messages when it opens. A question goes after them.
  useEffect(() => setOpened(true), []);

  useEffect(() => {
    if (!asked || !ready || sent.current === asked.id) return;
    sent.current = asked.id;
    void sendQuestion(asked.text).then((ok) => {
      setResult({ id: asked.id, ok });
      onSettled(ok);
    });
  }, [asked, onSettled, ready, sendQuestion]);

  const aloud = useReadAloud(chat.sessionId);
  const heard = useRef("");
  const typed = useRef("");
  const spoken = useSpokenQuestion({
    chatId: chat.sessionId,
    language: i18n.language as SpokenLanguage,
    canSend: !blocked && !loading,
    onWords: (words) => {
      heard.current = `${typed.current} ${words}`.trim();
      onText(heard.current);
    },
    onSend: onSpoken,
  });

  // Whoever changes the words by hand does not want them sent by themselves.
  const { phase, cancel } = spoken;
  useEffect(() => {
    if (phase !== "idle" && text !== heard.current) cancel();
  }, [cancel, phase, text]);

  useEffect(() => {
    if (voice) card.current?.querySelector<HTMLElement>(".voice-button")?.focus();
  }, [voice]);

  const last = messages.length - 1;
  const settled = asked?.id === result.id;
  const answer = settled && result.ok ? (messages[last]?.content ?? null) : null;
  const { read, voices } = aloud;
  const readFor = useRef(0);
  useEffect(() => {
    if (!asked?.spoken || !answer || !voices || readFor.current === asked.id) return;
    readFor.current = asked.id;
    read(last, answer);
  }, [answer, asked, last, read, voices]);

  const topic = asked ? (asked.topic ?? topicIn(asked.text)) : undefined;
  const target = topic && `/${topic}`;

  function leave() {
    onLeave();
    document.getElementById("main")?.focus({ preventScroll: true });
  }

  return (
    <div className="ask-answer" ref={card}>
      {topic && <img {...photo(TOPICS[topic].photo)} sizes="140px" alt="" />}
      <div className="ask-words">
        <div aria-live="polite">
          {asked && <h2 dir="auto">{asked.text}</h2>}
          {answer && (
            <p dir="auto">
              <AnswerText text={answer} />
            </p>
          )}
          {asked && !settled && !blocked && <p>{t("ask.thinking")}</p>}
          {!asked && <p>{t("ask.start")}</p>}
        </div>
        {error !== null && !loading && <ErrorNotice error={error} />}
        <GuestCheck captcha={chat.captcha} />
        {answer && <ListenButton aloud={aloud} index={last} text={answer} isLatest={asked!.spoken} />}
        {voice && (
          <VoiceBar
            voice={spoken}
            disabled={loading || chat.captcha.signInRequired}
            onStart={() => {
              aloud.stop();
              typed.current = text === heard.current ? "" : text.trim();
              heard.current = text;
            }}
          />
        )}
        {asked && (
          <div className="actions">
            {topic && target !== pathname && (
              <Link className="button button-soft" to={target!} onClick={leave}>
                {t("ask.show", { page: t(`titles.${TOPICS[topic].title}`) })}
              </Link>
            )}
            <Link className="ask-more" to="/advisor">
              {t("ask.more")}
            </Link>
          </div>
        )}
        <p className="ask-note">{t("advisor:disclaimer")}</p>
      </div>
    </div>
  );
}
