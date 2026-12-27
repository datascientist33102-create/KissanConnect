import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Field, Notice } from "../../components/ui";

/** Sends plain words. The report itself needs the owner's sign-in, so there is no link to it. */
export default function ShareReport({ text }: { text: string }) {
  const { t } = useTranslation("survey");
  const [state, setState] = useState<"copied" | "failed">();

  async function share() {
    setState(undefined);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: t("share.title"), text });
        return;
      } catch (error) {
        // The farmer closed the list of apps. That is no fault.
        if ((error as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="no-print">
      <div className="actions">
        <Button onClick={() => window.print()}>{t("share.print")}</Button>
        <Button look="soft" onClick={() => void share()}>
          {t("share.share")}
        </Button>
      </div>
      <p className="source">{t("share.hint")}</p>
      <div role="status">{state === "copied" && <Notice kind="success">{t("share.copied")}</Notice>}</div>
      {state === "failed" && (
        <Field label={t("share.byHand")}>
          {(id) => <textarea id={id} readOnly rows={8} value={text} onFocus={(event) => event.target.select()} />}
        </Field>
      )}
    </div>
  );
}
