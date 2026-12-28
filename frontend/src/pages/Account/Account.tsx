import type { User } from "firebase/auth";
import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { useMe, useUpdateMe, type Me } from "../../app/useMe";
import { Button, Card, ErrorNotice, Field, Notice, PageShell, Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { PANEL_OF } from "../../components/panel/roles";
import { useSignOut } from "../../components/panel/useSignOut";
import { isLanguage, setLanguage } from "../../lib/i18n";
import { saveFile } from "../../lib/saveFile";
import { serviceName, serviceOf } from "../../lib/services";
import DetailFields, { changesOf, readValues, SaveError, valuesOf } from "./DetailFields";
import Identity, { confirmIdentity } from "./Identity";
import "./Account.css";

function EmailCheck({ user }: { user: User }) {
  const { t } = useTranslation("account");
  const [state, setState] = useState<"idle" | "sent" | "failed">("idle");
  // Some services, such as X, may give no address at all.
  if (user.emailVerified || !user.email) return null;
  if (state === "sent") return <Notice kind="success">{t("verifySent")}</Notice>;
  return (
    <Notice kind="warning">
      {t("verify")}{" "}
      <button
        type="button"
        className="link-button"
        onClick={async () => {
          const { verifyEmail } = await import("../../lib/firebase");
          await verifyEmail(user).then(() => setState("sent"), () => setState("failed"));
        }}
      >
        {t("verifySend")}
      </button>
      {state === "failed" && <> {t("authErrors.busy")}</>}
    </Notice>
  );
}

function ProfileForm({ me }: { me: Me }) {
  const { t, i18n } = useTranslation("account");
  const update = useUpdateMe();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const chosen = new FormData(event.currentTarget).get("language");
    const language = isLanguage(chosen) ? chosen : "en";
    update.mutate(
      { ...changesOf(readValues(event.currentTarget)), language },
      { onSuccess: () => void setLanguage(language) },
    );
  }

  return (
    <form className="form" onSubmit={submit}>
      <DetailFields start={valuesOf(me)} error={update.error} />
      <div className="form-grid">
        <Field label={t("language")}>
          {(id) => (
            <select id={id} name="language" key={i18n.language} defaultValue={i18n.language}>
              <option value="ur" lang="ur">
                اردو
              </option>
              <option value="en" lang="en">
                English
              </option>
            </select>
          )}
        </Field>
      </div>
      <SaveError error={update.error} />
      {update.isSuccess && <Notice kind="success">{t("saved")}</Notice>}
      <div>
        <Button type="submit" busy={update.isPending}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}

function DataControls({ user, onDeleted }: { user: User; onDeleted: () => Promise<void> }) {
  const { t } = useTranslation("account");
  const [action, setAction] = useState<"export" | "delete" | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  function ask(next: "export" | "delete") {
    setAction(next);
    setPassword("");
    setError(null);
    dialog.current?.showModal();
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const token = await confirmIdentity(user, password);
      if (action === "export") {
        const data = await api<object>("/v1/me/export", { method: "POST", token });
        saveFile("kissanconnect-data.json", JSON.stringify(data, null, 2), "application/json");
        dialog.current?.close();
      } else {
        await api("/v1/me", { method: "DELETE", token });
        await onDeleted();
      }
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="form">
      <h2>{t("data")}</h2>
      <p>{t("dataIntro")}</p>
      <div className="actions">
        <Button look="soft" onClick={() => ask("export")}>
          {t("export")}
        </Button>
        <Button look="danger" onClick={() => ask("delete")}>
          {t("delete")}
        </Button>
      </div>
      <p>
        <Link to="/privacy">{t("privacy")}</Link>
      </p>
      <dialog ref={dialog} className="confirm-dialog" aria-labelledby="confirm-title">
        <form className="form" onSubmit={confirm}>
          <h2 id="confirm-title">{t(action === "delete" ? "delete" : "export")}</h2>
          <p>{t(action === "delete" ? "confirmDelete" : "confirmExport")}</p>
          <Identity user={user} password={password} onType={setPassword} error={error} />
          <div className="actions">
            <Button type="submit" look={action === "delete" ? "danger" : "primary"} busy={busy}>
              {t(action === "delete" ? "delete" : "export")}
            </Button>
            <Button look="soft" onClick={() => dialog.current?.close()}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      </dialog>
    </Card>
  );
}

/** The page /account, and the tab "My details" of the farmer panel. */
export default function Account() {
  const { t } = useTranslation("account");
  const { user } = useAuth();
  const me = useMe();
  const signOut = useSignOut();
  if (!user) return null;
  const service = serviceOf(user);
  const name = user.email ?? user.displayName ?? (service ? serviceName(service) : "");

  return (
    <PageShell title={t("title")} intro={t("signedInAs", { email: name })}>
      <div className="account">
        <section className="form" aria-labelledby="profile-title">
          <EmailCheck user={user} />
          <h2 id="profile-title">{t("profile")}</h2>
          <p>{t("profileHint")}</p>
          {me.isPending && <Skeleton lines={5} />}
          {me.isError && <ErrorNotice error={me.error} onRetry={() => me.refetch()} />}
          {me.data && <ProfileForm me={me.data} />}
          <div className="actions">
            {me.data && me.data.role !== "farmer" && (
              <Link className="button button-soft" to={`/panel/${PANEL_OF[me.data.role]}`}>
                {t("openPanel")}
              </Link>
            )}
            <Button look="soft" onClick={() => void signOut()}>
              {t("signOut")}
            </Button>
          </div>
        </section>
        <DataControls user={user} onDeleted={signOut} />
      </div>
    </PageShell>
  );
}
