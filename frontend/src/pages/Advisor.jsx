import { useState } from "react";
import { ArrowUpRight, MessageCircle, Send, Sprout } from "lucide-react";
import { Link } from "react-router-dom";
import { useAdvisorChat } from "../hooks/useAdvisorChat";
import { PageShell, Notice } from "./Weather";

export default function Advisor({ user }) {
  const [question, setQuestion] = useState("");
  const { messages, loading, error, sendQuestion } = useAdvisorChat(user);

  async function submit(event) {
    event.preventDefault();
    const sent = await sendQuestion(question);
    if (sent) setQuestion("");
  }

  return (
    <PageShell
      eyebrow="FARMING QUESTIONS"
      title="Your farming assistant"
      intro="Ask a practical question in English or Urdu. Check safety advice with product labels and local agriculture experts."
    >
      {!user && (
        <Notice kind="warning">
          Sign in to start a private chat. <Link to="/account">Go to your account</Link>.
        </Notice>
      )}
      <section className="advisor-panel">
        <header className="advisor-panel-heading">
          <span className="advisor-avatar"><Sprout size={22} /></span>
          <div><strong>KissanConnect advisor</strong><small>Here to help with your farming questions</small></div>
          <span className="advisor-private"><span /> Private chat</span>
        </header>
        <div className="advisor-conversation" aria-live="polite">
          {messages.length === 0 && (
            <div className="advisor-empty">
              <span><MessageCircle size={25} /></span>
              <h2>What would you like to ask?</h2>
              <p>Include your crop and location for a more useful answer. Don’t share passwords or financial details.</p>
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
            placeholder={user ? "Ask about your crop, weather, or farm practice..." : "Sign in to ask a question"}
            disabled={!user || loading}
            aria-label="Your farming question"
          />
          <button className="button button-primary" type="submit" disabled={!user || loading || !question.trim()}>
            <Send size={17} /> Send question <ArrowUpRight size={16} />
          </button>
        </form>
        <p className="advisor-disclaimer">AI can make mistakes. Verify prices, treatments, and safety advice before acting.</p>
      </section>
    </PageShell>
  );
}
