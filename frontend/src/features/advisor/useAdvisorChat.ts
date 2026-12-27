import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../app/auth";
import { api, ApiError } from "../../lib/api";

export type ChatMessage = { role: "user" | "assistant"; content: string };
type Access = { guestsAllowed: boolean; captchaRequired: boolean };

const GUEST_HISTORY_KEY = "kc-chat-guest-history";
const SESSION_KEY = "kc-chat-session";

function startSession(id: string = crypto.randomUUID()) {
  sessionStorage.setItem(SESSION_KEY, id);
  return id;
}

// Kept only to redraw the page. The server owns the history that the model sees.
function getGuestHistory(): ChatMessage[] {
  try {
    const history = JSON.parse(sessionStorage.getItem(GUEST_HISTORY_KEY) ?? "[]");
    return Array.isArray(history) ? history.slice(-8) : [];
  } catch {
    return [];
  }
}

export function useAdvisorChat(enabled = true) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [sessionId, setSessionId] = useState(() => sessionStorage.getItem(SESSION_KEY) ?? startSession());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaRound, setCaptchaRound] = useState(0);

  const access = useQuery({
    queryKey: ["advisor-config"],
    enabled: enabled && !user,
    queryFn: () => api<Access>("/advisor/config"),
  }).data ?? { guestsAllowed: true, captchaRequired: false };

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    setError(null);
    if (!user) {
      setMessages(getGuestHistory());
      return undefined;
    }
    setMessages([]);
    user
      .getIdToken()
      .then((token) =>
        api<{ messages: ChatMessage[] }>(`/advisor/history/${sessionId}`, { token }),
      )
      .then((saved) => {
        // Do not overwrite a question asked while the history was loading.
        if (active) setMessages((now) => (now.length ? now : saved.messages));
      })
      .catch((failure: unknown) => {
        const isNewChat = failure instanceof ApiError && failure.status === 404;
        if (active && !isNewChat) setError(failure);
      });
    return () => {
      active = false;
    };
  }, [enabled, sessionId, user]);

  const captchaRequired = !user && access.guestsAllowed && access.captchaRequired;
  const signInRequired = !user && !access.guestsAllowed;
  const blocked = signInRequired || (captchaRequired && !captchaToken);

  const sendQuestion = useCallback(
    async (question: string, fieldId = "") => {
      const text = question.trim();
      if (!text || loading || blocked) return false;
      const previous = messages;
      const withQuestion = [...previous, { role: "user" as const, content: text }];
      setMessages(withQuestion);
      setLoading(true);
      setError(null);
      try {
        const response = await api<{ answer: string }>("/advisor", {
          method: "POST",
          token: user ? await user.getIdToken() : undefined,
          body: {
            question: text,
            sessionId,
            ...(user && fieldId && { fieldId }),
            ...(captchaRequired && { turnstileToken: captchaToken }),
          },
        });
        const complete = [...withQuestion, { role: "assistant" as const, content: response.answer }];
        setMessages(complete);
        if (user) void client.invalidateQueries({ queryKey: ["advisor-chats"] });
        else sessionStorage.setItem(GUEST_HISTORY_KEY, JSON.stringify(complete.slice(-8)));
        return true;
      } catch (failure) {
        // The question stays in the input box, so do not also leave it in the chat.
        setMessages(previous);
        setError(failure);
        return false;
      } finally {
        setLoading(false);
        if (captchaRequired) {
          // Each token works once, so ask for a new one.
          setCaptchaToken("");
          setCaptchaRound((round) => round + 1);
        }
      }
    },
    [blocked, captchaRequired, captchaToken, client, loading, messages, sessionId, user],
  );

  /** Without an ID this starts a new, empty chat. */
  const openChat = useCallback((id?: string) => {
    sessionStorage.removeItem(GUEST_HISTORY_KEY);
    setMessages([]);
    setError(null);
    setSessionId(startSession(id));
  }, []);

  return {
    sessionId,
    openChat,
    messages,
    loading,
    error,
    sendQuestion,
    blocked,
    captcha: { signInRequired, required: captchaRequired, round: captchaRound, onToken: setCaptchaToken },
  };
}

export type AdvisorChat = ReturnType<typeof useAdvisorChat>;
