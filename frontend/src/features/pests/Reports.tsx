import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, ErrorNotice, Field, Notice } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { shrinkPhoto } from "./photo";
import { useChangeReport, useLanguage, usePestReports, type PestReport } from "./usePests";
import "./Reports.css";

type NamedField = { id: string; name: string };
type PhotoProps = { label: string; photo?: File; onChange: (photo?: File) => void };

/** The browser's own file button is in the browser's language, not the farmer's. */
function PhotoField({ label, photo, onChange }: PhotoProps) {
  const { t } = useTranslation("alerts");
  return (
    <Field label={label} hint={t("report.photoHint")}>
      {(id, hintId) => (
        <div className="photo-choice">
          <input
            id={id}
            className="visually-hidden"
            aria-describedby={hintId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => onChange(event.target.files?.[0])}
          />
          <label className="button button-soft" htmlFor={id} aria-hidden="true">
            {t("report.choosePhoto")}
          </label>
          <span dir="auto">{photo?.name ?? t("report.noPhoto")}</span>
        </div>
      )}
    </Field>
  );
}

/** Makes the photo small, then sends the report. */
function useSendReport() {
  const change = useChangeReport();
  const [preparing, setPreparing] = useState(false);
  async function send(values: FormData, photo?: File, replaces?: string) {
    if (photo) {
      setPreparing(true);
      values.set("photo", await shrinkPhoto(photo), "photo.jpg");
      setPreparing(false);
    }
    return change.mutateAsync({ form: values, replaces });
  }
  return { send, change, busy: change.isPending || preparing };
}

/** "Report what you see" for one field, or for a field chosen from the farmer's list. */
export function ReportForm({ fields }: { fields: NamedField[] }) {
  const { t } = useTranslation("alerts");
  const { send, change, busy } = useSendReport();
  const [photo, setPhoto] = useState<File>();
  const [sent, setSent] = useState(0); // a new key empties the form, with its photo

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send(new FormData(event.currentTarget), photo).then(
      () => {
        setSent((count) => count + 1);
        setPhoto(undefined);
      },
      () => undefined, // shown below
    );
  }

  return (
    <>
      <form className="form" key={sent} onSubmit={submit}>
        {fields.length === 1 ? (
          <input type="hidden" name="fieldId" value={fields[0].id} />
        ) : (
          <Field label={t("report.field")}>
            {(id) => (
              <select id={id} name="fieldId">
                {fields.map((field) => (
                  <option key={field.id} value={field.id}>
                    {field.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field label={t("report.symptoms")} hint={t("report.symptomsHint")}>
          {(id, hintId) => (
            <textarea
              id={id}
              aria-describedby={hintId}
              name="symptoms"
              dir="auto"
              rows={3}
              minLength={5}
              maxLength={1000}
              required
            />
          )}
        </Field>
        <PhotoField label={t("report.photo")} photo={photo} onChange={setPhoto} />
        {change.isError && <ErrorNotice error={change.error} />}
        <div>
          <Button type="submit" busy={busy}>
            {t("report.send")}
          </Button>
        </div>
      </form>
      <div role="status">{change.isSuccess && <Notice kind="success">{t("report.sent")}</Notice>}</div>
    </>
  );
}

/** The server cannot change a sent report, so the same words go again with the new photo. */
function BetterPhoto({ report }: { report: PestReport }) {
  const { t } = useTranslation("alerts");
  const { send, change, busy } = useSendReport();
  const [photo, setPhoto] = useState<File>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData();
    values.set("fieldId", report.fieldId);
    values.set("symptoms", report.symptoms);
    send(values, photo, report.id).catch(() => undefined); // shown below
  }

  return (
    <form className="form" onSubmit={submit}>
      <PhotoField label={t("report.betterPhoto")} photo={photo} onChange={setPhoto} />
      <p>{t("report.betterPhotoHint")}</p>
      {change.isError && <ErrorNotice error={change.error} />}
      <div>
        <Button type="submit" busy={busy} disabled={!photo}>
          {t("report.sendPhoto")}
        </Button>
      </div>
    </form>
  );
}

/** What the farmer sent and what the expert said about it. */
export function ReportList({ fields }: { fields: NamedField[] }) {
  const { t } = useTranslation("alerts");
  const format = useFormat();
  const language = useLanguage();
  const change = useChangeReport();
  const query = usePestReports();
  if (query.isError) return <ErrorNotice error={query.error} onRetry={() => void query.refetch()} />;
  const nameOf = (id: string) => fields.find((field) => field.id === id)?.name;
  const reports = query.data?.filter((report) => nameOf(report.fieldId) !== undefined) ?? [];
  if (!reports.length) return null;
  return (
    <div className="reports">
      <h3>{t("report.yours")}</h3>
      {change.isError && <ErrorNotice error={change.error} />}
      <ul className="plain-list">
        {reports.map((report) => (
          <li key={report.id}>
            <strong>
              {t(`report.status.${report.status}`)}
              {report.confirmedPest && `: ${report.confirmedPest[language]}`}
            </strong>
            <p className="report-meta">
              {fields.length > 1 && (
                <>
                  <bdi>{nameOf(report.fieldId)}</bdi>,{" "}
                </>
              )}
              {format.date(report.createdAt)}
            </p>
            <p dir="auto">{report.symptoms}</p>
            {report.reviewNote && (
              <Notice kind={report.status === "needs_photo" ? "warning" : "info"}>
                {t("report.note")} <bdi>{report.reviewNote}</bdi>
              </Notice>
            )}
            {report.status === "needs_photo" && <BetterPhoto report={report} />}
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
    </div>
  );
}
