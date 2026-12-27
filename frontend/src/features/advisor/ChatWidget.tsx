import { Maximize2, MessageCircle, X } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Skeleton } from "../../components/ui";
import "./widget.css";

const Conversation = lazy(() => import("./Conversation"));

export default function ChatWidget() {
  const { t } = useTranslation("advisor");
  const [open, setOpen] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      launcher.current?.focus();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  return (
    <div className="chat-launcher">
      {open && (
        <section className="chat-popover" role="dialog" aria-label={t("title")}>
          <header>
            <strong>{t("title")}</strong>
            <Link to="/advisor" aria-label={t("fullPage")}>
              <Maximize2 size={20} aria-hidden="true" />
            </Link>
          </header>
          <Suspense fallback={<Skeleton />}>
            <Conversation compact />
          </Suspense>
        </section>
      )}
      <button
        ref={launcher}
        type="button"
        className="chat-launch"
        aria-expanded={open}
        aria-label={t(open ? "close" : "open")}
        onClick={() => setOpen(!open)}
      >
        {open ? <X size={24} aria-hidden="true" /> : <MessageCircle size={24} aria-hidden="true" />}
        {!open && <span>{t("open")}</span>}
      </button>
    </div>
  );
}
