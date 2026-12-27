import { useCallback, useEffect, useState } from "react";
import { api } from "../api";

const GUEST_HISTORY_KEY = "kc-chat-guest-history";

function getSessionId() {
  let id = sessionStorage.getItem("kc-chat-session");
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem("kc-chat-session", id);
  }
  return id;
}

// Kept only to redraw the page. The server owns the history that the model sees.
function getGuestHistory() {
  try {
    const history = JSON.parse(sessionStorage.getItem(GUEST_HISTORY_KEY) || "[]");
    return Array.isArray(history) ? history.slice(-8) : [];
  } catch {
    return [];
  }
}

export function useAdvisorChat(user, enabled = true) {
  const [sessionId] = useState(getSessionId);
  const [messages, setMessages] = useState(getGuestHistory);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [access, setAccess] = useState({ guestsAllowed: true, captchaRequired: false });
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaRound, setCaptchaRound] = useState(0);

  useEffect(() => {
    let active = true;
    if (!enabled) return undefined;
    setError("");

    async function loadGuest() {
      setMessages(getGuestHistory());
      try {
        const config = await api("/advisor/config");
        if (active) setAccess(config);
      } catch {
        // Not fatal: the server enforces the same rules when a question is sent.
      }
    }

    async function loadSaved() {
      setMessages([]);
      try {
        const token = await user.getIdToken();
        const response = await api("/advisor/history", { token });
        const session = response.sessions?.find((item) => item.sessionId === sessionId);
        if (active) setMessages(session?.messages || []);
      } catch (requestError) {
        if (active) setError(requestError.message);
      }
    }

    if (user) loadSaved();
    else loadGuest();
    return () => {
      active = false;
    };
  }, [enabled, sessionId, user]);

  const captchaRequired = !user && access.guestsAllowed && access.captchaRequired;
  const blocked = (!user && !access.guestsAllowed) || (captchaRequired && !captchaToken);

  const sendQuestion = useCallback(
    async (question) => {
      const text = question.trim();
      if (!text || loading || blocked) return false;

      const previous = messages;
      const withQuestion = [...previous, { role: "user", content: text }].slice(-8);
      setMessages(withQuestion);
      setLoading(true);
      setError("");
      try {
        const token = user ? await user.getIdToken() : undefined;
        const body = { question: text, sessionId };
        if (captchaRequired) body.turnstileToken = captchaToken;
        const response = await api("/advisor", {
          method: "POST",
          token,
          body: JSON.stringify(body),
        });
        const complete = [...withQuestion, { role: "assistant", content: response.answer }];
        setMessages(complete.slice(-8));
        if (!user) sessionStorage.setItem(GUEST_HISTORY_KEY, JSON.stringify(complete.slice(-8)));
        return true;
      } catch (requestError) {
        // The question stays in the input box, so do not also leave it in the chat.
        setMessages(previous);
        setError(requestError.message);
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
    [blocked, captchaRequired, captchaToken, loading, messages, sessionId, user],
  );

  return {
    messages,
    loading,
    error,
    sendQuestion,
    blocked,
    captcha: {
      signInRequired: !user && !access.guestsAllowed,
      required: captchaRequired,
      round: captchaRound,
      onToken: setCaptchaToken,
    },
  };
}
