import { useEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { AdvisorChat } from "./useAdvisorChat";

type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let scriptPromise: Promise<Turnstile> | undefined;

function loadTurnstile(): Promise<Turnstile> {
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(window.turnstile!);
    script.onerror = () => {
      scriptPromise = undefined;
      script.remove();
      reject(new Error("Turnstile did not load"));
    };
    document.head.append(script);
  });
  return scriptPromise;
}

/** The CAPTCHA for guests. It renders nothing when the server does not ask for one. */
export default function GuestCheck({ captcha }: Pick<AdvisorChat, "captcha">) {
  const { t, i18n } = useTranslation("advisor");
  const { required, signInRequired, round, onToken } = captcha;
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

  useEffect(() => {
    if (!required || !siteKey) return undefined;
    let widget: string | undefined;
    let active = true;
    setFailed(false);
    loadTurnstile()
      .then((turnstile) => {
        if (!active || !container.current) return;
        widget = turnstile.render(container.current, {
          sitekey: siteKey,
          language: i18n.language,
          callback: onToken,
          "expired-callback": () => onToken(""),
          "error-callback": () => setFailed(true),
        });
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (widget !== undefined) window.turnstile?.remove(widget);
    };
  }, [i18n.language, onToken, required, round, siteKey]);

  const link = { a: <Link to="/sign-in?next=/advisor" /> };
  if (signInRequired) {
    return (
      <p className="guest-check" role="status">
        <Trans t={t} i18nKey="signInRequired" components={link} />
      </p>
    );
  }
  if (!required) return null;
  return (
    <div className="guest-check">
      <div ref={container} />
      {(failed || !siteKey) && (
        <p role="alert">
          <Trans t={t} i18nKey="checkFailed" components={link} />
        </p>
      )}
    </div>
  );
}
