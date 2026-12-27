import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Leaf, MessageCircle, Send, X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import GuestCheck from "./GuestCheck";
import { useAdvisorChat } from "../hooks/useAdvisorChat";

export default function ChatWidget({ user }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const listRef = useRef(null);
  const location = useLocation();
  const isHome = location.pathname === "/";
  const { messages, loading, error, sendQuestion, blocked, captcha } = useAdvisorChat(user, isHome && open);

  useEffect(() => {
    if (!open) return undefined;
    function closeOnEscape(event) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, loading, open]);

  if (!isHome) return null;

  async function submit(event) {
    event.preventDefault();
    const sent = await sendQuestion(question);
    if (sent) setQuestion("");
  }

  return (
    <div className="chat-launcher">
      {open && (
        <section className="chat-popover" role="dialog" aria-label="KissanConnect farming assistant">
          <header className="chat-popover-header">
            <span className="chat-avatar"><Leaf size={19} /></span>
            <div><strong>Farm assistant</strong><small>Ask in English or Urdu</small></div>
            <Link className="chat-expand" to="/advisor" aria-label="Open full advisor page" title="Open full advisor page"><ArrowUpRight size={18} /></Link>
            <button className="chat-close" type="button" onClick={() => setOpen(false)} aria-label="Close chat"><X size={19} /></button>
          </header>

          <div className="chat-popover-messages" ref={listRef} aria-live="polite">
            {messages.length === 0 && (
              <div className="chat-welcome">
                <span className="chat-welcome-icon"><Leaf size={20} /></span>
                <strong>How can I help your farm?</strong>
                <p>Ask about crops, weather, or farming practices. Verify safety advice with a local expert.</p>
                <div className="chat-suggestions" aria-label="Suggested questions">
                  {["Help me plan wheat irrigation", "How can I spot crop pests?"].map((suggestion) => (
                    <button key={suggestion} type="button" onClick={() => setQuestion(suggestion)}>{suggestion}</button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((message, index) => (
              <article className={`chat-bubble ${message.role}`} key={`${index}-${message.role}`}>
                {message.content}
              </article>
            ))}
            {loading && <article className="chat-bubble assistant chat-thinking"><span /><span /><span /> Thinking</article>}
            {error && <p className="chat-widget-error" role="alert">{error}</p>}
          </div>

          <GuestCheck captcha={captcha} />
          <form className="chat-widget-form" onSubmit={submit}>
            <textarea
              aria-label="Your farming question"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder="Ask your farming question..."
              maxLength={2000}
              rows={1}
              disabled={loading}
            />
            <button type="submit" aria-label="Send question" disabled={loading || blocked || !question.trim()}><Send size={17} /></button>
          </form>
          <div className="chat-session-note">
            {user ? "Your chat is saved to your account." : <>Guest chat is kept for up to a day. <Link to="/account">Sign in to save it</Link>.</>}
          </div>
          <footer className="chat-popover-footer">AI can make mistakes. Check important advice.</footer>
        </section>
      )}
      <button
        className={`chat-launch-button${open ? " is-open" : ""}`}
        type="button"
        aria-label={open ? "Close farming assistant" : "Open farming assistant"}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <X size={23} /> : <><MessageCircle size={22} /><span>Ask a farm question</span></>}
      </button>
    </div>
  );
}
