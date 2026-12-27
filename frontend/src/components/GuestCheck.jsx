import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let scriptPromise;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(window.turnstile);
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
export default function GuestCheck({ captcha }) {
  const { required, signInRequired, round, onToken } = captcha;
  const container = useRef(null);
  const [failed, setFailed] = useState(false);
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

  useEffect(() => {
    if (!required || !siteKey) return undefined;
    let widget;
    let active = true;
    setFailed(false);
    loadTurnstile()
      .then((turnstile) => {
        if (!active) return;
        widget = turnstile.render(container.current, {
          sitekey: siteKey,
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
  }, [onToken, required, round, siteKey]);

  if (signInRequired) {
    return (
      <p className="guest-check" role="status">
        Please <Link to="/account">sign in</Link> to ask the advisor a question.
      </p>
    );
  }
  if (!required) return null;
  return (
    <div className="guest-check">
      <div ref={container} />
      {(failed || !siteKey) && (
        <p role="alert">
          The human check could not load. Reload the page or <Link to="/account">sign in</Link>.
        </p>
      )}
    </div>
  );
}
