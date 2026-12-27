import { useQueryClient } from "@tanstack/react-query";
import type { User } from "firebase/auth";
import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { useSignedApi } from "../../app/useSignedApi";
import { useMe, useUpdateMe, type Me } from "../../app/useMe";
import {
  Button,
  Card,
  ErrorNotice,
  Field,
  Notice,
  PageShell,
  Skeleton,
  TextField,
} from "../../components/ui";
import { stopPush } from "../../features/alerts/usePush";
import { api, ApiError } from "../../lib/api";
import { useDistricts } from "../../lib/district";
import { isLanguage, setLanguage } from "../../lib/i18n";
import { authErrorKey } from "../SignIn/authErrors";
import "./Account.css";

function EmailCheck({ user }: { user: User }) {
  const { t } = useTranslation("account");
  const [state, setState] = useState<"idle" | "sent" | "failed">("idle");
  if (user.emailVerified) return null;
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
  const { list } = useDistricts();
  const update = useUpdateMe();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const language = isLanguage(values.language) ? values.language : "en";
    update.mutate(
      { ...values, language, landAcres: values.landAcres === "" ? null : Number(values.landAcres) },
      { onSuccess: () => void setLanguage(language) },
    );
  }

  return (
    <form className="form" onSubmit={submit}>
      <div className="form-grid">
        <TextField label={t("fullName")} name="fullName" autoComplete="name" maxLength={100} defaultValue={me.profile.fullName ?? ""} />
        <TextField
          label={t("phone")}
          hint={t("phoneHint")}
          name="phone"
          type="tel"
          dir="ltr"
          autoComplete="tel"
          pattern="\+?[0-9 \-]{7,30}"
          defaultValue={me.phone ?? ""}
        />
        <Field label={t("district")}>
          {(id) => (
            // The key redraws the select once the district list has loaded.
            <select key={list.length} id={id} name="district" defaultValue={me.profile.district ?? ""}>
              <option value="">{t("districtNone")}</option>
              {list.map((district) => (
                <option key={district.id} value={district.id}>
                  {district.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <TextField label={t("village")} name="village" maxLength={100} defaultValue={me.profile.village ?? ""} />
        <TextField label={t("primaryCrop")} name="primaryCrop" maxLength={80} defaultValue={me.profile.primaryCrop ?? ""} />
        <TextField
          label={t("landAcres")}
          name="landAcres"
          type="number"
          inputMode="decimal"
          min={0}
          max={100000}
          step="0.01"
          defaultValue={me.profile.landAcres ?? ""}
        />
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
      {update.isError && <ErrorNotice error={update.error} />}
      {update.isSuccess && <Notice kind="success">{t("saved")}</Notice>}
      <Button type="submit" busy={update.isPending}>
        {t("save")}
      </Button>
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
      const { confirmPassword } = await import("../../lib/firebase");
      const token = await confirmPassword(user, password);
      if (action === "export") {
        const data = await api<object>("/v1/me/export", { method: "POST", token });
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = "kissanconnect-data.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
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
      <dialog ref={dialog} className="confirm-dialog" aria-labelledby="confirm-title">
        <form className="form" onSubmit={confirm}>
          <h2 id="confirm-title">{t(action === "delete" ? "delete" : "export")}</h2>
          <p>{t(action === "delete" ? "confirmDelete" : "confirmExport")}</p>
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
          {error !== null && !(error instanceof ApiError) && (
            <Notice kind="error">{t(`authErrors.${authErrorKey(error)}`)}</Notice>
          )}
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

export default function Account() {
  const { t } = useTranslation("account");
  const { user } = useAuth();
  const me = useMe();
  const client = useQueryClient();
  const call = useSignedApi();
  if (!user) return null;

  async function signOut() {
    await stopPush(call).catch(() => undefined);
    const { leave } = await import("../../lib/firebase");
    await leave(); // the route guard then opens the home page
    // The next person on this phone must not see cached personal data.
    client.clear();
    sessionStorage.clear();
  }

  return (
    <PageShell title={t("title")} intro={t("signedInAs", { email: user.email })}>
      <div className="account">
        <EmailCheck user={user} />
        {me.data && me.data.role !== "farmer" && (
          <Link className="button button-soft" to="/review">
            {t("review")}
          </Link>
        )}
        <Card className="form">
          <h2>{t("profile")}</h2>
          <p>{t("profileHint")}</p>
          {me.isPending && <Skeleton lines={5} />}
          {me.isError && <ErrorNotice error={me.error} onRetry={() => me.refetch()} />}
          {me.data && <ProfileForm me={me.data} />}
        </Card>
        <DataControls user={user} onDeleted={signOut} />
        <Button look="soft" onClick={() => void signOut()}>
          {t("signOut")}
        </Button>
      </div>
    </PageShell>
  );
}
