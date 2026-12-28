import { useState, type FormEvent } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button, ErrorNotice, Field, Notice } from "../../components/ui";
import { ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { PrivatePhoto } from "../photos/PrivatePhoto";
import { shrinkPhoto } from "./photo";
import { useChangeReport, useLanguage, usePestReports, useReportPhoto, type PestReport } from "./usePests";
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

/** Makes the photo small, then sends the report, or only the new photo of a report. */
function useSendReport() {
  const change = useChangeReport();
  const [preparing, setPreparing] = useState(false);
  async function send(values: FormData, photo?: Blob, of?: string) {
    if (photo) {
      setPreparing(true);
      values.set("photo", await shrinkPhoto(photo), "photo.jpg");
      setPreparing(false);
    }
    return change.mutateAsync(of ? { photo: values, of } : { form: values });
  }
  return { send, change, busy: change.isPending || preparing };
}

type FormProps = {
  fields: NamedField[];
  /** A photo that the farmer already took on another page, with the words written there. */
  given?: { photo: Blob; words: string; fieldId: string | null };
  onSent?: () => void;
};

/** "Report what you see" for one field, or for a field chosen from the farmer's list. */
export function ReportForm({ fields, given, onSent }: FormProps) {
  const { t } = useTranslation("alerts");
  const { send, change, busy } = useSendReport();
  const [photo, setPhoto] = useState<File>();
  const [sent, setSent] = useState(0); // a new key empties the form, with its photo

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send(new FormData(event.currentTarget), photo ?? given?.photo).then(
      () => {
        setSent((count) => count + 1);
        setPhoto(undefined);
        onSent?.();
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
              <select id={id} name="fieldId" defaultValue={given?.fieldId ?? undefined}>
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
              defaultValue={given?.words}
              required
            />
          )}
        </Field>
        {!given && (
          <>
            <PhotoField label={t("report.photo")} photo={photo} onChange={setPhoto} />
            <p>
              <Trans t={t} i18nKey="report.aiFirst" components={{ a: <Link to={fields.length === 1 ? `/photo?field=${fields[0].id}` : "/photo"} /> }} />
            </p>
          </>
        )}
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

const PHOTO_REFUSALS = ["photo_not_requested", "rate_limited"];

function BetterPhoto({ busy, onSend }: { busy: boolean; onSend: (photo: File) => void }) {
  const { t } = useTranslation("alerts");
  const [photo, setPhoto] = useState<File>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (photo) onSend(photo);
  }

  return (
    <form className="form" onSubmit={submit}>
      <PhotoField label={t("report.betterPhoto")} photo={photo} onChange={setPhoto} />
      <p>{t("report.betterPhotoHint")}</p>
      <div>
        <Button type="submit" busy={busy} disabled={!photo}>
          {t("report.sendPhoto")}
        </Button>
      </div>
    </form>
  );
}

function OwnPhoto({ report }: { report: PestReport }) {
  const { t } = useTranslation("alerts");
  return <PrivatePhoto query={useReportPhoto(report.id, report.status)} alt={t("report.photoAlt")} />;
}

type ItemProps = { report: PestReport; fieldName?: string; deleting: boolean; onDelete: () => void };

function ReportItem({ report, fieldName, deleting, onDelete }: ItemProps) {
  const { t } = useTranslation("alerts");
  const format = useFormat();
  const language = useLanguage();
  // Kept here and not in the form: the form goes away as soon as the report no longer needs a photo.
  const { send, change, busy } = useSendReport();
  const { error } = change;
  const [open, setOpen] = useState(false);
  const refusal = error instanceof ApiError && PHOTO_REFUSALS.includes(error.code) && t(`report.refused.${error.code}`);
  return (
    <li>
      <strong>
        {t(`report.status.${report.status}`)}
        {report.confirmedPest && `: ${report.confirmedPest[language]}`}
      </strong>
      <p className="report-meta">
        {fieldName && (
          <>
            <bdi>{fieldName}</bdi>,{" "}
          </>
        )}
        {format.date(report.createdAt)}
      </p>
      <p dir="auto">{report.symptoms}</p>
      {report.hasPhoto && (
        <details onToggle={(event) => setOpen(event.currentTarget.open)}>
          <summary>{t("report.showPhoto")}</summary>
          {open && <OwnPhoto report={report} />}
        </details>
      )}
      {report.reviewNote && (
        <Notice kind={report.status === "needs_photo" ? "warning" : "info"}>
          {t("report.note")} <bdi>{report.reviewNote}</bdi>
        </Notice>
      )}
      {report.status === "needs_photo" && (
        <BetterPhoto
          busy={busy}
          onSend={(photo) => void send(new FormData(), photo, report.id).catch(() => undefined) /* shown below */}
        />
      )}
      {refusal ? <Notice kind="error">{refusal}</Notice> : error && <ErrorNotice error={error} />}
      <div role="status">{change.isSuccess && <Notice kind="success">{t("report.photoSent")}</Notice>}</div>
      <button type="button" className="link-button" disabled={deleting} onClick={onDelete}>
        {t("report.delete")}
      </button>
    </li>
  );
}

/** What the farmer sent and what the expert said about it. */
export function ReportList({ fields }: { fields: NamedField[] }) {
  const { t } = useTranslation("alerts");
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
          <ReportItem
            key={report.id}
            report={report}
            fieldName={fields.length > 1 ? nameOf(report.fieldId) : undefined}
            deleting={change.isPending}
            onDelete={() => change.mutate({ remove: report.id })}
          />
        ))}
      </ul>
    </div>
  );
}
