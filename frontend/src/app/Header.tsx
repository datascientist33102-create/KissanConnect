import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useUnread } from "../features/alerts/useAlerts";
import { setLanguage, type Language } from "../lib/i18n";
import { useAuth } from "./auth";
import PageList, { UnreadCount } from "./PageList";

const links = [
  { to: "/farm", name: "myFarm" },
  { to: "/alerts", name: "alerts" },
  { to: "/forecast", name: "forecast" },
  { to: "/cotton", name: "cotton" },
  { to: "/weather", name: "weather" },
  { to: "/mandi", name: "mandi" },
];
const languages: { code: Language; name: string }[] = [
  { code: "en", name: "English" },
  { code: "ur", name: "اردو" },
];

/** The top of every page. Panels have their own menu, so there the six entries are left out. */
export default function Header({ inPanel }: { inPanel: boolean }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const unread = useUnread();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    // A press or the keyboard focus outside the header closes the list, so that it hides nothing.
    const onLeave = (event: Event) => {
      if (!header.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onLeave);
    document.addEventListener("focusin", onLeave);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onLeave);
      document.removeEventListener("focusin", onLeave);
    };
  }, [open]);

  return (
    <header className="site-header" ref={header}>
      <div className="wrap site-header-row">
        <Link className="brand" to="/">
          {t("brand")}
        </Link>
        {!inPanel && (
          <nav className="site-nav" aria-label={t("nav.label")}>
            {links.map(({ to, name }) => (
              <NavLink key={to} to={to}>
                {t(`nav.${name}`)}
                {name === "alerts" && <UnreadCount count={unread} />}
              </NavLink>
            ))}
            <NavLink to={user ? "/account" : "/sign-in"}>{t(user ? "nav.account" : "nav.signIn")}</NavLink>
          </nav>
        )}
        <div className="language-switch" role="group" aria-label={t("nav.language")}>
          {languages.map(({ code, name }) => (
            <button
              key={code}
              type="button"
              lang={code}
              aria-pressed={i18n.language === code}
              onClick={() => void setLanguage(code)}
            >
              {name}
            </button>
          ))}
        </div>
        <button
          ref={button}
          className="button button-soft pages-button"
          type="button"
          aria-expanded={open}
          aria-controls="all-pages"
          onClick={() => setOpen(!open)}
        >
          {t(open ? "nav.closePages" : "nav.allPages")}
        </button>
      </div>
      <nav
        id="all-pages"
        className="all-pages"
        hidden={!open}
        aria-label={t("nav.allPages")}
        onClick={(event) => {
          if (!(event.target as Element).closest("a")) return;
          setOpen(false);
          // The link disappears with the list, so the focus goes on to the page itself.
          document.getElementById("main")?.focus({ preventScroll: true });
        }}
      >
        {open && <PageList unread={unread} />}
      </nav>
    </header>
  );
}
