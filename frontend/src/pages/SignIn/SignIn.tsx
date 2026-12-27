import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { Button, Card, Notice, PageShell, TextField } from "../../components/ui";
import { firebaseReady } from "../../lib/firebaseConfig";
import { authErrorKey } from "./authErrors";
import "./SignIn.css";

type Mode = "signIn" | "register" | "reset";

/** Only paths inside this site, so a crafted link cannot send people elsewhere. */
export function safeNext(value: string | null) {
  return value && /^\/(?![/\\])/.test(value) ? value : "/account";
}

export default function SignIn() {
  const { t } = useTranslation("account");
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<Mode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resetSent, setResetSent] = useState(false);

  if (user) return <Navigate to={safeNext(params.get("next"))} replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResetSent(false);
    try {
      const firebase = await import("../../lib/firebase");
      if (mode === "signIn") await firebase.signIn(email.trim(), password);
      else if (mode === "register") await firebase.register(email.trim(), password);
      else {
        // Say the same thing whether or not the address has an account.
        await firebase.resetPassword(email.trim()).catch((failure: { code?: string }) => {
          if (failure.code !== "auth/user-not-found") throw failure;
        });
        setResetSent(true);
      }
    } catch (failure) {
      setError(t(`authErrors.${authErrorKey(failure)}`));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell title={t(`${mode}.title`)} intro={t(`${mode}.intro`)}>
      <Card className="sign-in">
        {!firebaseReady && <Notice kind="warning">{t("notReady")}</Notice>}
        <form className="form" onSubmit={submit}>
          <TextField
            label={t("email")}
            type="email"
            dir="ltr"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          {mode !== "reset" && (
            <TextField
              label={t("password")}
              hint={mode === "register" ? t("passwordHint") : undefined}
              type="password"
              dir="ltr"
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              minLength={mode === "register" ? 8 : undefined}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          )}
          {error && <Notice kind="error">{error}</Notice>}
          {resetSent && <Notice kind="success">{t("resetSent")}</Notice>}
          <Button type="submit" busy={busy} disabled={!firebaseReady}>
            {t(`actions.${mode}`)}
          </Button>
        </form>
        <div className="sign-in-switch">
          {(["signIn", "register", "reset"] as const)
            .filter((other) => other !== mode)
            .map((other) => (
              <button
                key={other}
                type="button"
                className="link-button"
                onClick={() => {
                  setMode(other);
                  setError("");
                  setResetSent(false);
                }}
              >
                {t(`switch.${other}`)}
              </button>
            ))}
        </div>
      </Card>
    </PageShell>
  );
}
