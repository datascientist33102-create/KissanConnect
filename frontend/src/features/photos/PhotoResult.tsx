import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button, Notice } from "../../components/ui";
import type { Field } from "../fields/useFields";
import { ReportForm } from "../pests/Reports";
import { useLanguage } from "../pests/usePests";
import { PrivatePhoto } from "./PrivatePhoto";
import { useCheckedPicture, type PhotoCheck } from "./usePhotoChecks";

export const ALONE = ["healthy_looking", "cannot_tell"]; // no "possible" beside these

export function useCauseName() {
  const { t } = useTranslation("photo");
  const language = useLanguage();
  return ({ id, name }: PhotoCheck["causes"][number]) =>
    name?.[language] ?? t(`cause.${id}`, { defaultValue: t("cause.cannot_tell") });
}

/** The same photo goes to a crop expert, as a report for one of the farmer's fields. */
function AskExpert({ check, fields, photo }: { check: PhotoCheck; fields: Field[]; photo?: Blob }) {
  const { t } = useTranslation(["photo", "alerts"]);
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  if (sent)
    return (
      <Notice kind="success">
        {t("expert.sent")} <Link to="/alerts#report">{t("expert.toReports")}</Link>
      </Notice>
    );
  if (!open)
    return (
      <div>
        <Button look="soft" disabled={!photo} onClick={() => setOpen(true)}>
          {t("expert.ask")}
        </Button>
      </div>
    );
  if (!photo || !fields.length)
    return (
      <p>
        {t("alerts:report.needsField")} <Link to="/farm/new">{t("alerts:report.addField")}</Link>
      </p>
    );
  return (
    <div className="photo-expert">
      <h3>{t("expert.title")}</h3>
      <p>{t("expert.intro")}</p>
      <ReportForm
        fields={fields}
        given={{ photo, words: check.words ?? "", fieldId: check.fieldId }}
        onSent={() => setSent(true)}
      />
    </div>
  );
}

/** What the AI said about one photo, with its limits beside it. */
export function PhotoResult({ check, fields }: { check: PhotoCheck; fields: Field[] }) {
  const { t } = useTranslation("photo");
  const picture = useCheckedPicture(check.id);
  const causeName = useCauseName();
  // The AI wrote in the language of that day, which may not be the language of the page now.
  const own = { lang: check.language, dir: check.language === "ur" ? "rtl" : "ltr" };
  return (
    <div className="photo-result">
      <PrivatePhoto query={picture} alt={t("result.photo")} />
      <div className="photo-words">
        {!check.usable && <p className="photo-lead">{t("result.notUsable")}</p>}
        <section>
          <h3>{t("result.visible")}</h3>
          {check.visible ? <p {...own}>{check.visible}</p> : <p>{t("result.safeVisible")}</p>}
        </section>
        {check.usable && (
          <>
            <section>
              <h3>{t("result.causes")}</h3>
              <ul>
                {check.causes.map((cause) => (
                  <li key={cause.id}>
                    <strong>{causeName(cause)}</strong>
                    {!ALONE.includes(cause.id) && ` (${t(`likelihood.${cause.likelihood}`)})`}
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h3>{t("result.next")}</h3>
              {check.nextChecks.length > 0 ? (
                <ul {...own}>
                  {check.nextChecks.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              ) : (
                <p>{t("result.safeNext")}</p>
              )}
            </section>
          </>
        )}
        {check.betterPhoto.length > 0 && (
          <section>
            <h3>{t("result.better")}</h3>
            <ul>
              {check.betterPhoto.map((need) => (
                <li key={need}>{t(`need.${need}`)}</li>
              ))}
            </ul>
          </section>
        )}
        <p className="photo-limits">{t("result.limits")}</p>
        {check.usable && <AskExpert check={check} fields={fields} photo={picture.data} />}
      </div>
    </div>
  );
}
