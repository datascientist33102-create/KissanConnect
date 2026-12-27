import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, Card, ErrorNotice, Field, LevelTag, Notice, Skeleton } from "../../components/ui";
import { useFormat } from "../../lib/format";
import AlertCard from "../alerts/AlertCard";
import { useAlerts } from "../alerts/useAlerts";
import { shrinkPhoto } from "./photo";
import { useChangeReport, useFieldRisks, useLanguage, usePestReports } from "./usePests";
import "./RiskMap.css";

const SHOWN_ALERTS = 3;

function Risks({ fieldId, sown }: { fieldId: string; sown: boolean }) {
  const { t } = useTranslation("alerts");
  const format = useFormat();
  const language = useLanguage();
  const query = useFieldRisks(fieldId);
  if (query.isPending) return <Skeleton lines={3} />;
  if (query.isError) return <ErrorNotice error={query.error} onRetry={() => query.refetch()} />;
  if (!query.data.covered) return <Notice>{t("risk.notCovered")}</Notice>;
  if (!sown) return <Notice>{t("risk.needsSowing")}</Notice>;
  if (!query.data.risks.length) return <Notice>{t("risk.waiting")}</Notice>;
  return (
    <>
      {query.data.preview && <Notice kind="warning">{t("preview")}</Notice>}
      <div className="risk-cards">
        {query.data.risks.map(({ pest, level, components, day }) => (
          <Card key={pest.id}>
            <header>
              <h3>{pest.name[language]}</h3>
              <LevelTag level={level} />
            </header>
            {components.stage === 0 ? (
              <p>{t("risk.wrongStage")}</p>
            ) : (
              <>
                <p>{t("map.weather", { days: components.favourableDays, total: components.weatherDays })}</p>
                <p>
                  {components.nearbyReports
                    ? t("map.reports", { count: components.nearbyReports })
                    : t("map.noReports")}
                </p>
              </>
            )}
            <p>{pest.signs[language]}</p>
            <p className="alert-note">{t("risk.day", { date: format.date(day) })}</p>
          </Card>
        ))}
      </div>
    </>
  );
}

function ReportForm({ fieldId }: { fieldId: string }) {
  const { t } = useTranslation("alerts");
  const change = useChangeReport();
  const [preparing, setPreparing] = useState(false);
  const [photoName, setPhotoName] = useState<string>();

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    values.set("fieldId", fieldId);
    const photo = values.get("photo");
    values.delete("photo");
    if (photo instanceof File && photo.size) {
      setPreparing(true);
      values.set("photo", await shrinkPhoto(photo), "photo.jpg");
      setPreparing(false);
    }
    change.mutate({ form: values }, {
      onSuccess: () => {
        form.reset();
        setPhotoName(undefined);
      },
    });
  }

  return (
    <form className="form" onSubmit={(event) => void send(event)}>
      <Field label={t("report.symptoms")} hint={t("report.symptomsHint")}>
        {(id, hintId) => (
          <textarea
            id={id}
            aria-describedby={hintId}
            name="symptoms"
            rows={3}
            minLength={5}
            maxLength={1000}
            required
          />
        )}
      </Field>
      <Field label={t("report.photo")} hint={t("report.photoHint")}>
        {(id, hintId) => (
          <div className="photo-choice">
            {/* The browser's own button is in the browser's language, not the farmer's. */}
            <input
              id={id}
              className="visually-hidden"
              aria-describedby={hintId}
              name="photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setPhotoName(event.target.files?.[0]?.name)}
            />
            <label className="button button-soft" htmlFor={id} aria-hidden="true">
              {t("report.choosePhoto")}
            </label>
            <span>{photoName ?? t("report.noPhoto")}</span>
          </div>
        )}
      </Field>
      {change.isError && <ErrorNotice error={change.error} />}
      {change.isSuccess && <p role="status">{t("report.sent")}</p>}
      <div>
        <Button type="submit" busy={change.isPending || preparing}>
          {t("report.send")}
        </Button>
      </div>
    </form>
  );
}

function Reports({ fieldId }: { fieldId: string }) {
  const { t } = useTranslation("alerts");
  const format = useFormat();
  const language = useLanguage();
  const change = useChangeReport();
  const reports = usePestReports().data?.filter((report) => report.fieldId === fieldId) ?? [];
  if (!reports.length) return null;
  return (
    <ul className="report-list" aria-label={t("report.yours")}>
      {reports.map((report) => (
        <li key={report.id}>
          <strong>
            {format.date(report.createdAt)} · {t(`report.status.${report.status}`)}
            {report.confirmedPest && `: ${report.confirmedPest[language]}`}
          </strong>
          <p dir="auto">{report.symptoms}</p>
          <button
            type="button"
            className="link-button"
            disabled={change.isPending}
            onClick={() => change.mutate({ remove: report.id })}
          >
            {t("report.delete")}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Pest risk, recent alerts and "report what you see" for one field. */
export default function FieldPests({ fieldId, sown }: { fieldId: string; sown: boolean }) {
  const { t } = useTranslation("alerts");
  const alerts = useAlerts().data?.filter((alert) => alert.field.id === fieldId) ?? [];
  return (
    <>
      <section className="field-section" aria-labelledby="risk-title">
        <h2 id="risk-title">{t("risk.title")}</h2>
        <Risks fieldId={fieldId} sown={sown} />
      </section>
      {alerts.length > 0 && (
        <section className="field-section" aria-labelledby="field-alerts-title">
          <h2 id="field-alerts-title">{t("fieldAlerts")}</h2>
          <div className="alert-list">
            {alerts.slice(0, SHOWN_ALERTS).map((alert) => (
              <AlertCard key={alert.id} alert={alert} linkField={false} />
            ))}
          </div>
        </section>
      )}
      <section className="field-section" aria-labelledby="report-title">
        <h2 id="report-title">{t("report.title")}</h2>
        <p>{t("report.intro")}</p>
        <Card className="report-card">
          <ReportForm fieldId={fieldId} />
        </Card>
        <Reports fieldId={fieldId} />
      </section>
    </>
  );
}
