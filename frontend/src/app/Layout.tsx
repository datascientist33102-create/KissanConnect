import { Languages, Leaf, Menu, UserRound, X } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import ChatWidget from "../features/advisor/ChatWidget";
import { useUnread } from "../features/alerts/useAlerts";
import { setLanguage } from "../lib/i18n";
import { ErrorBoundary, Skeleton } from "../components/ui";
import AppBar from "./AppBar";
import { useAuth } from "./auth";
import "./layout.css";

const links = ["my-farm", "alerts", "weather", "mandi", "calculator", "advisor", "schemes"];

function Brand() {
  const { t } = useTranslation();
  return (
    <Link className="brand" to="/">
      <span className="brand-mark">
        <Leaf size={22} aria-hidden="true" />
      </span>
      {t("brand")}
    </Link>
  );
}

export default function Layout() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const unread = useUnread();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const other = i18n.language === "ur" ? "en" : "ur";

  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <>
      <a className="skip-link" href="#main">
        {t("skip")}
      </a>
      <header className="site-header">
        <div className="wrap site-header-row">
          <Brand />
          <nav id="site-nav" className={open ? "site-nav is-open" : "site-nav"} aria-label={t("nav.label")}>
            {links.map((name) => (
              <NavLink key={name} to={`/${name}`}>
                {t(`nav.${name === "my-farm" ? "myFarm" : name}`)}
                {name === "alerts" && unread > 0 && (
                  <span className="nav-count">
                    {unread}
                    <span className="visually-hidden"> {t("nav.unread")}</span>
                  </span>
                )}
              </NavLink>
            ))}
            <NavLink className="nav-account" to={user ? "/account" : "/sign-in"}>
              <UserRound size={18} aria-hidden="true" />
              {t(user ? "nav.account" : "nav.signIn")}
            </NavLink>
          </nav>
          <button
            className="language-switch"
            type="button"
            lang={other}
            onClick={() => void setLanguage(other)}
          >
            <Languages size={18} aria-hidden="true" />
            {other === "ur" ? "اردو" : "English"}
          </button>
          <button
            className="menu-button"
            type="button"
            aria-label={t(open ? "nav.close" : "nav.open")}
            aria-expanded={open}
            aria-controls="site-nav"
            onClick={() => setOpen(!open)}
          >
            {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </div>
      </header>
      <AppBar />
      <main id="main" tabIndex={-1}>
        <ErrorBoundary key={pathname}>
          <Suspense
            fallback={
              <div className="wrap page">
                <Skeleton lines={6} />
              </div>
            }
          >
            <div className="page-enter">
              <Outlet />
            </div>
          </Suspense>
        </ErrorBoundary>
      </main>
      <footer className="site-footer">
        <div className="wrap site-footer-row">
          <Brand />
          <p>{t("footer.note")}</p>
          <nav aria-label={t("footer.label")}>
            {["about", "community", "contact", "privacy", "terms"].map((name) => (
              <Link key={name} to={`/${name}`}>
                {t(`titles.${name}`)}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
      {pathname !== "/advisor" && <ChatWidget />}
    </>
  );
}
