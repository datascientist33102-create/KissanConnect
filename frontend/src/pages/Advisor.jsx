import { useState } from "react";
import { ArrowUpRight, MessageCircle, Send, Sprout } from "lucide-react";
import { Link } from "react-router-dom";
import GuestCheck from "../components/GuestCheck";
import { useAdvisorChat } from "../hooks/useAdvisorChat";
import { PageShell, Notice } from "./Weather";

export default function Advisor({ user }) {
  const [question, setQuestion] = useState("");
  const { messages, loading, error, sendQuestion, blocked, captcha } = useAdvisorChat(user);

  async function submit(event) {
    event.preventDefault();
    const sent = await sendQuestion(question);
    if (sent) setQuestion("");
  }

  return (
    <PageShell
      eyebrow="FARMING QUESTIONS"
      title="Your farming assistant"
      intro="Chat directly in English or Urdu—no account required. Guest chats are kept for up to a day. Sign in if you want your history saved to your account."
    >
      {!user && <Notice kind="info">You can ask a question now. <Link to="/account">Sign in optionally</Link> to save conversations across sessions.</Notice>}
      <section className="advisor-panel">
        <header className="advisor-panel-heading">
          <span className="advisor-avatar"><Sprout size={22} /></span>
          <div><strong>KissanConnect advisor</strong><small>Here to help with your farming questions</small></div>
          <span className="advisor-private"><span /> {user ? "Saved chat" : "Guest session"}</span>
        </header>
        <div className="advisor-conversation" aria-live="polite">
          {messages.length === 0 && (
            <div className="advisor-empty">
              <span><MessageCircle size={25} /></span>
              <h2>What would you like to ask?</h2>
              <p>Include your crop and location for a more useful answer. Don’t share passwords or financial details.</p>
              <div className="advisor-suggestions" aria-label="Suggested questions">
                {["Help me plan wheat irrigation", "How can I spot crop pests?", "What should I check before applying fertilizer?"].map((suggestion) => (
                  <button key={suggestion} type="button" onClick={() => setQuestion(suggestion)}>{suggestion}</button>
                ))}
              </div>
            </div>
          )}
          {messages.map((message, index) => (
            <article className={`advisor-message ${message.role}`} key={`${index}-${message.role}`}>
              <span>{message.role === "user" ? "You" : "KissanConnect"}</span>
              <p>{message.content}</p>
            </article>
          ))}
          {loading && <div className="advisor-message assistant advisor-loading"><span>KissanConnect</span><p>Preparing a careful answer…</p></div>}
          {error && <Notice kind="error">{error}</Notice>}
        </div>
        <GuestCheck captcha={captcha} />
        <form className="advisor-compose" onSubmit={submit}>
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            maxLength={2000}
            rows={2}
            placeholder="Ask about your crop, weather, or farm practice..."
            disabled={loading}
            aria-label="Your farming question"
          />
          <button className="button button-primary" type="submit" disabled={loading || blocked || !question.trim()}>
            <Send size={17} /> Send question <ArrowUpRight size={16} />
          </button>
        </form>
        <p className="advisor-disclaimer">AI can make mistakes. Verify prices, treatments, and safety advice before acting.</p>
      </section>
    </PageShell>
  );
}
