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

  useEffect(() => {
    let active = true;
    if (!enabled) return undefined;
    if (!user) {
      setMessages(getGuestHistory());
      setError("");
      return () => { active = false; };
    }

    async function loadHistory() {
      try {
        const token = await user.getIdToken();
        const response = await api("/advisor/history", { token });
        const session = response.sessions?.find((item) => item.sessionId === sessionId);
        if (active) {
          const savedMessages = session?.messages || [];
          setMessages(savedMessages.length ? savedMessages : getGuestHistory());
          if (savedMessages.length) sessionStorage.removeItem(GUEST_HISTORY_KEY);
        }
      } catch (requestError) {
        if (active) setError(requestError.message);
      }
    }

    loadHistory();
    return () => { active = false; };
  }, [enabled, sessionId, user]);

  const sendQuestion = useCallback(async (question) => {
    const text = question.trim();
    if (!text || loading) return false;

    const nextHistory = [...messages, { role: "user", content: text }].slice(-8);
    setMessages(nextHistory);
    if (!user) sessionStorage.setItem(GUEST_HISTORY_KEY, JSON.stringify(nextHistory));
    setLoading(true);
    setError("");
    try {
      const token = user ? await user.getIdToken() : undefined;
      const response = await api("/advisor", {
        method: "POST",
        token,
        body: JSON.stringify({
          question: text,
          sessionId,
          history: messages.slice(-8),
        }),
      });
      const completeHistory = [...nextHistory, { role: "assistant", content: response.answer }].slice(-8);
      setMessages(completeHistory);
      if (!user) sessionStorage.setItem(GUEST_HISTORY_KEY, JSON.stringify(completeHistory));
      else sessionStorage.removeItem(GUEST_HISTORY_KEY);
      return true;
    } catch (requestError) {
      setError(requestError.message);
      return false;
    } finally {
      setLoading(false);
    }
  }, [loading, messages, sessionId, user]);

  return { messages, loading, error, sendQuestion };
}
