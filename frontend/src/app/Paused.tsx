import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useSignOut } from "../components/panel/useSignOut";
import { Button, Card, ErrorNotice, Notice, PageShell, TextField } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { authErrorKey } from "../pages/SignIn/authErrors";
import { useAuth } from "./auth";

type Choice = "export" | "delete";

/** What somebody with a paused account can still do: download the data, delete the account, or leave. */
export default function Paused({ checking, onCheck }: { checking: boolean; onCheck: () => void }) {
  const { t } = useTranslation(["common", "account"]);
  const signOut = useSignOut();
  const title = `${t("paused.title")} | ${t("brand")}`;
  useLayoutEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <PageShell title={t("paused.title")} intro={t("paused.intro")}>
      <OwnData onDeleted={signOut} />
      <p>
        <Link className="link-button" to="/contact">
          {t("paused.help")}
        </Link>
      </p>
      <div className="actions">
        <Button look="soft" busy={checking} onClick={onCheck}>
          {t("paused.again")}
        </Button>
        <Button look="soft" onClick={() => void signOut()}>
          {t("account:signOut")}
        </Button>
      </div>
    </PageShell>
  );
}

/** Both choices ask for the password first, as on the account page. */
function OwnData({ onDeleted }: { onDeleted: () => Promise<void> }) {
  const { t } = useTranslation(["account", "common"]);
  const { user } = useAuth();
  const [choice, setChoice] = useState<Choice>();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const dialog = useRef<HTMLDialogElement>(null);

  function ask(next: Choice) {
    setChoice(next);
    setPassword("");
    setError(undefined);
    dialog.current?.showModal();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    setBusy(true);
    setError(undefined);
    try {
      const { confirmPassword } = await import("../lib/firebase");
      const token = await confirmPassword(user, password);
      if (choice === "delete") {
        await api("/v1/me", { method: "DELETE", token });
        await onDeleted();
      } else {
        save(await api<object>("/v1/me/export", { method: "POST", token }));
        dialog.current?.close();
      }
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  const name = t(choice === "delete" ? "delete" : "export");
  return (
    <Card className="form">
      <p>{t("common:paused.data")}</p>
      <div className="actions">
        <Button look="soft" onClick={() => ask("export")}>
          {t("export")}
        </Button>
        <Button look="danger" onClick={() => ask("delete")}>
          {t("delete")}
        </Button>
      </div>
      <dialog ref={dialog} className="confirm-dialog" aria-label={name}>
        <form className="form" onSubmit={submit}>
          <h2>{name}</h2>
          <p>{t(choice === "delete" ? "confirmDelete" : "confirmExport")}</p>
          <TextField
            label={t("password")}
            type="password"
            dir="ltr"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error instanceof ApiError && <ErrorNotice error={error} />}
          {error !== undefined && !(error instanceof ApiError) && (
            <Notice kind="error">{t(`authErrors.${authErrorKey(error)}`)}</Notice>
          )}
          <div className="actions">
            <Button type="submit" look={choice === "delete" ? "danger" : "primary"} busy={busy}>
              {name}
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

function save(data: object) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "kissanconnect-data.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
