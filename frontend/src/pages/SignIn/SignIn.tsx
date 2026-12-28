import { LogIn } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { Button, Card, Notice, PageShell, PhotoFigure, TextField } from "../../components/ui";
import { firebaseReady } from "../../lib/firebaseConfig";
import { offeredServices, serviceName, type Service } from "../../lib/services";
import { authErrorKey } from "./authErrors";
import { readDraft, saveDraft, type Draft } from "./draft";
import FarmStep from "./FarmStep";
import PasswordField from "./PasswordField";
import "./SignIn.css";

type Mode = "signIn" | "register" | "reset";
type Problem = { at: "email" | "password" | "form" | "service"; text: string };
const MIN_PASSWORD = 8;

/** Only paths inside this site, so a crafted link cannot send people elsewhere. */
export function safeNext(value: string | null) {
  return value && /^\/(?!\/)[^\\\p{Cc}]*$/u.test(value) ? value : "/account";
}

/** The page somebody asked for before signing in, otherwise the panel of the account's role. */
export const afterSignIn = (next: string | null) => (next ? safeNext(next) : "/panel");

export default function SignIn() {
  const { t } = useTranslation("account");
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<Mode>(params.get("mode") === "register" ? "register" : "signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const [resetSent, setResetSent] = useState(false);
  // A new account whose farm details are not saved yet, also after a reload.
  const [newcomer, setNewcomer] = useState(readDraft);

  if (user && newcomer?.uid === user.uid)
    return <FarmStep draft={newcomer} onDone={() => setNewcomer(null)} />;
  // While busy it is not known yet whether the account is new.
  if (user && !busy) return <Navigate to={afterSignIn(params.get("next"))} replace />;

  function welcome(draft: Draft) {
    saveDraft(draft);
    setNewcomer(draft);
  }

  async function attempt(
    action: () => Promise<void>,
    explain: (failure: unknown) => Promise<Problem | undefined>,
  ) {
    setBusy(true);
    setProblem(undefined);
    setResetSent(false);
    try {
      await action();
    } catch (failure) {
      setProblem(await explain(failure));
    } finally {
      setBusy(false);
    }
  }

  /** The refusal, and the input it is about. */
  async function explainForm(failure: unknown): Promise<Problem> {
    const key = authErrorKey(failure) ?? "other";
    const text = t(`authErrors.${key}`);
    if (key === "email" || key === "taken") return { at: "email", text };
    if (key === "wrong") return { at: "password", text };
    if (key !== "weak") return { at: "form", text };
    const { passwordNeeds } = await import("../../lib/firebase");
    const needs = await passwordNeeds(password).catch(() => []);
    if (needs.length === 0) return { at: "password", text };
    const list = needs.map(({ need, value }) => t(`passwordNeeds.${need}`, { value })).join(" · ");
    return { at: "password", text: t("passwordNeeds.title", { list }) };
  }

  async function explainService(failure: unknown, service: Service): Promise<Problem | undefined> {
    const key = authErrorKey(failure);
    if (!key) return undefined;
    // Here "wrong" is about the settings of the service, not about something somebody typed.
    const text = t(`authErrors.${key === "wrong" ? "other" : key}`);
    return { at: "service", text: `${serviceName(service)}: ${text}` };
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (mode === "register" && password.length < MIN_PASSWORD) {
      setProblem({ at: "password", text: t("tooShort", { have: password.length }) });
      return;
    }
    const address = email.trim();
    await attempt(async () => {
      const firebase = await import("../../lib/firebase");
      if (mode === "signIn") await firebase.signIn(address, password);
      else if (mode === "register")
        welcome({ uid: await firebase.register(address, password), skippable: false, values: {} });
      else {
        // Say the same thing whether or not the address has an account.
        await firebase.resetPassword(address).catch((failure: { code?: string }) => {
          if (failure.code !== "auth/user-not-found") throw failure;
        });
        setResetSent(true);
      }
    }, explainForm);
  }

  const enterWith = (service: Service) =>
    attempt(
      async () => {
        const { signInWith } = await import("../../lib/firebase");
        const { uid, name, isNew } = await signInWith(service);
        if (isNew) welcome({ uid, skippable: true, values: { fullName: name } });
      },
      (failure) => explainService(failure, service),
    );

  const problemAt = (at: Problem["at"]) => (problem?.at === at ? problem.text : undefined);
  const services = mode === "reset" ? [] : offeredServices();

  return (
    <PageShell title={t(`${mode}.title`)} intro={t(`${mode}.intro`)}>
      <div className="columns">
        <Card className="sign-in">
          {!firebaseReady && <Notice kind="warning">{t("notReady")}</Notice>}
          <form className="form" onSubmit={submit}>
            {mode === "register" && <p>{t("step")}</p>}
            <TextField
              label={t("email")}
              type="email"
              dir="ltr"
              autoComplete="email"
              required
              value={email}
              error={problemAt("email")}
              onChange={(event) => {
                setEmail(event.target.value);
                setProblem(undefined);
              }}
            />
            {mode !== "reset" && (
              <PasswordField
                hint={mode === "register" ? t("passwordHint") : undefined}
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                value={password}
                error={problemAt("password")}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setProblem(undefined);
                }}
              />
            )}
            {problemAt("form") && <Notice kind="error">{problemAt("form")}</Notice>}
            {resetSent && <Notice kind="success">{t("resetSent")}</Notice>}
            <Button type="submit" busy={busy} disabled={!firebaseReady}>
              {t(`actions.${mode}`)}
            </Button>
          </form>
          {services.length > 0 && (
            <div className="sign-in-services">
              <p>{t("orWith")}</p>
              {services.map((service) => (
                <Button
                  key={service}
                  look="soft"
                  busy={busy}
                  disabled={!firebaseReady}
                  onClick={() => void enterWith(service)}
                >
                  <LogIn size={18} aria-hidden="true" />
                  {t("continueWith", { service: serviceName(service) })}
                </Button>
              ))}
              {problemAt("service") && <Notice kind="error">{problemAt("service")}</Notice>}
            </div>
          )}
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
                    setProblem(undefined);
                    setResetSent(false);
                  }}
                >
                  {t(`switch.${other}`)}
                </button>
              ))}
          </div>
        </Card>
        <PhotoFigure name="hero" alt="" ratio={1.4} />
      </div>
    </PageShell>
  );
}
