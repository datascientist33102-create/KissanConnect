import { useCallback, useEffect, useState } from "react";
import { api } from "../api";

function getSessionId() {
  let id = sessionStorage.getItem("kc-chat-session");
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem("kc-chat-session", id);
  }
  return id;
}

export function useAdvisorChat(user, enabled = true) {
  const [sessionId] = useState(getSessionId);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!enabled || !user) {
      setMessages([]);
      setError("");
      return () => { active = false; };
    }

    async function loadHistory() {
      try {
        const token = await user.getIdToken();
        const response = await api("/advisor/history", { token });
        const session = response.sessions?.find((item) => item.sessionId === sessionId);
        if (active) setMessages(session?.messages || []);
      } catch (requestError) {
        if (active) setError(requestError.message);
      }
    }

    loadHistory();
    return () => { active = false; };
  }, [enabled, sessionId, user]);

  const sendQuestion = useCallback(async (question) => {
    const text = question.trim();
    if (!text || !user || loading) return false;

    setMessages((current) => [...current, { role: "user", content: text }]);
    setLoading(true);
    setError("");
    try {
      const token = await user.getIdToken();
      const response = await api("/advisor", {
        method: "POST",
        token,
        body: JSON.stringify({ question: text, sessionId }),
      });
      setMessages((current) => [...current, { role: "assistant", content: response.answer }]);
      return true;
    } catch (requestError) {
      setError(requestError.message);
      return false;
    } finally {
      setLoading(false);
    }
  }, [loading, sessionId, user]);

  return { messages, loading, error, sendQuestion };
}
