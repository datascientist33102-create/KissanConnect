import { Suspense, useEffect } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, Outlet, useLocation } from "react-router-dom";
import { ErrorBoundary, Skeleton } from "../components/ui";
import ChatWidget from "../features/advisor/ChatWidget";
import AppBar from "./AppBar";
import Header from "./Header";
import PageList from "./PageList";
import "./layout.css";

/** The advisor has its own box, experts and administrators do not get one, and it would cover
    the form on the sign-in page. */
export const hasAskBox = (pathname: string) =>
  !/^\/(advisor|sign-in|panel|panel\/(expert|admin|farmer\/advisor)(\/.*)?)$/.test(pathname);

export default function Layout() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const inPanel = /^\/panel(\/|$)/.test(pathname);

  // Braces matter: newer browsers return a promise here, and React would call it as a clean-up.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <>
      <a className="skip-link" href="#main">
        {t("skip")}
      </a>
      <Header inPanel={inPanel} />
      <AppBar />
      <main id="main" tabIndex={-1}>
        {/* A panel keeps its side menu while its tabs change. */}
        <ErrorBoundary key={inPanel ? "panel" : pathname}>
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
      {!inPanel && (
        <footer className="site-footer">
          <nav aria-label={t("footer.label")}>
            <PageList />
          </nav>
          <div className="wrap">
            <p>{t("footer.note")}</p>
            <p>
              <Trans t={t} i18nKey="footer.credits" components={{ a: <Link className="link-button" to="/about" /> }} />
            </p>
          </div>
        </footer>
      )}
      {hasAskBox(pathname) && <ChatWidget />}
    </>
  );
}
