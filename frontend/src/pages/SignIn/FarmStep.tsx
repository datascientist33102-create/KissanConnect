import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useUpdateMe } from "../../app/useMe";
import { Button, Card, Notice, PageShell } from "../../components/ui";
import { isLanguage } from "../../lib/i18n";
import DetailFields, { changesOf, readValues, SaveError } from "../Account/DetailFields";
import { dropDraft, saveDraft, type Draft } from "./draft";

/** The second step of a new account. The account exists already; only the details are missing. */
export default function FarmStep({ draft, onDone }: { draft: Draft; onDone: () => void }) {
  const { t, i18n } = useTranslation("account");
  const update = useUpdateMe();
  const [start] = useState(draft.values);

  function finish() {
    dropDraft();
    onDone();
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = readValues(event.currentTarget);
    saveDraft({ ...draft, values });
    // Alerts are written in the language of the account.
    const language = isLanguage(i18n.language) ? i18n.language : "en";
    update.mutate({ ...changesOf(values), language }, { onSuccess: finish });
  }

  return (
    <PageShell title={t("farmStep.title")} intro={t("farmStep.intro")}>
      <Card className="farm-step">
        <form
          className="form"
          onSubmit={submit}
          onChange={(event) => saveDraft({ ...draft, values: readValues(event.currentTarget) })}
        >
          <p>{t("farmStep.step")}</p>
          <DetailFields start={start} required error={update.error} />
          {update.isError && <Notice kind="warning">{t("farmStep.notSaved")}</Notice>}
          <SaveError error={update.error} />
          <div className="actions">
            <Button type="submit" busy={update.isPending}>
              {t(update.isError ? "farmStep.again" : "farmStep.save")}
            </Button>
            {/* Nobody is locked out because the server is away: the account page asks again. */}
            {(draft.skippable || update.isError) && (
              <button type="button" className="link-button" onClick={finish}>
                {t("farmStep.skip")}
              </button>
            )}
          </div>
        </form>
      </Card>
    </PageShell>
  );
}
