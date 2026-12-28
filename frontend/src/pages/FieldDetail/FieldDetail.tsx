import { lazy, useMemo, useRef, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Button,
  Card,
  ErrorNotice,
  Field,
  PageHeader,
  PageShell,
  Section,
  Skeleton,
  TextField,
} from "../../components/ui";
import { Later } from "../../components/ui/Later";
import AlertCard from "../../features/alerts/AlertCard";
import { useAlerts } from "../../features/alerts/useAlerts";
import { estimateProfit } from "../../features/calculator/estimate";
import {
  cornersOf,
  cropAge,
  CROPS,
  currentSeason,
  useChangeField,
  useFields,
  type Field as SavedField,
} from "../../features/fields/useFields";
import FieldHealth from "../../features/fields/FieldHealth";
import LazyFieldMap from "../../features/map/LazyFieldMap";
import FieldRisk from "../../features/pests/FieldRisk";
import { ReportForm, ReportList } from "../../features/pests/Reports";
import RiskLevel from "../../features/pests/RiskLevel";
import { useLanguage } from "../../features/pests/usePests";
import { useFieldRisk } from "../../features/pests/useOutlook";
import { useDistricts } from "../../lib/district";
import { useFormat } from "../../lib/format";
import { loadWords } from "../../lib/i18n";
import NotFound from "../NotFound/NotFound";
import "./FieldDetail.css";

const FieldRadar = lazy(async () => {
  const [part] = await Promise.all([import("../../features/fields/FieldRadar"), loadWords("radar")]);
  return part;
});
const SHOWN_ALERTS = 3;

function CropSelect({ id }: { id: string }) {
  const { t } = useTranslation("common");
  return (
    <select id={id} name="crop">
      {CROPS.map((crop) => (
        <option key={crop} value={crop}>
          {t(`crops.${crop}`)}
        </option>
      ))}
    </select>
  );
}

function PastSeasonForm({ fieldId }: { fieldId: string }) {
  const { t } = useTranslation("farm");
  const change = useChangeField();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    change.mutate(
      { path: `/${fieldId}/past-seasons`, method: "POST", body },
      { onSuccess: () => form.reset() },
    );
  }

  return (
    <form className="form" onSubmit={save}>
      <h3>{t("detail.addPast")}</h3>
      <p>{t("detail.addPastHint")}</p>
      <div className="form-grid">
        <Field label={t("form.crop")}>{(id) => <CropSelect id={id} />}</Field>
        <TextField label={t("form.sowing")} name="sowingDate" type="date" min="2017-01-01" required />
        <TextField label={t("detail.harvested")} name="endedOn" type="date" min="2017-01-01" required />
      </div>
      {change.isError && <ErrorNotice error={change.error} />}
      {change.isSuccess && <p role="status">{t("detail.pastSaved")}</p>}
      <Button type="submit" look="soft" busy={change.isPending}>
        {t("detail.savePast")}
      </Button>
    </form>
  );
}

function Seasons({ field }: { field: SavedField }) {
  const { t } = useTranslation(["farm", "common"]);
  const format = useFormat();
  const change = useChangeField();
  const season = currentSeason(field);
  const age = cropAge(season.sowingDate);
  const past = field.seasons.filter((item) => item.endedOn);

  function startSeason(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const body = { crop: values.crop, sowingDate: values.sowingDate || null };
    change.mutate(
      { path: `/${field.id}/seasons`, method: "POST", body },
      {
        onSuccess: () => {
          form.reset();
          form.closest("details")!.open = false;
        },
      },
    );
  }

  return (
    <div>
      <h2>{t("detail.seasons")}</h2>
      <ul className="plain-list">
        <li>
          <h3>{t("detail.season")}</h3>
          <p>
            {t(`common:crops.${season.crop}`)}, {age === null ? t("notSown") : t("day", { count: age })}
          </p>
          {season.sowingDate && <p>{t("detail.sownOn", { date: format.date(season.sowingDate) })}</p>}
          {season.variety && (
            <p>
              {t("detail.variety")} <bdi>{season.variety}</bdi>
            </p>
          )}
          {season.irrigation && (
            <p>
              {t("detail.irrigation")} {t(`irrigation.${season.irrigation}`)}
            </p>
          )}
          <details>
            <summary>{t("detail.newSeason")}</summary>
            <form className="form" onSubmit={startSeason}>
              <p>{t("detail.newSeasonHint")}</p>
              <div className="form-grid">
                <Field label={t("form.crop")}>{(id) => <CropSelect id={id} />}</Field>
                <TextField label={t("form.sowing")} name="sowingDate" type="date" min="2017-01-01" />
              </div>
              {change.isError && <ErrorNotice error={change.error} />}
              <Button type="submit" look="soft" busy={change.isPending}>
                {t("detail.start")}
              </Button>
            </form>
          </details>
        </li>
        <li>
          <details open={past.length > 0}>
            <summary>{t("detail.history")}</summary>
            {past.map((item) => (
              <div key={item.id} className="past-season">
                <h3>{t(`common:crops.${item.crop}`)}</h3>
                {item.sowingDate && <p>{t("detail.sownOn", { date: format.date(item.sowingDate) })}</p>}
                <p>{t("detail.ended", { date: format.date(item.endedOn!) })}</p>
              </div>
            ))}
            <PastSeasonForm fieldId={field.id} />
          </details>
        </li>
      </ul>
    </div>
  );
}

function EstimateCard({ field }: { field: SavedField }) {
  const { t } = useTranslation(["farm", "calculator", "alerts"]);
  const format = useFormat();
  const { estimate } = currentSeason(field);
  const result = estimate && estimateProfit(estimate);
  return (
    <Card>
      <h2>{t("detail.estimate")}</h2>
      {result ? (
        <p>
          {t(`calculator:${result.net < 0 ? "loss" : "profit"}`)}{" "}
          <strong>{format.rupees(Math.abs(result.net))}</strong>
        </p>
      ) : (
        <p className="lead-text">{t("detail.noEstimate")}</p>
      )}
      <div className="actions">
        <Link className="button button-primary" to={`/calculator?field=${field.id}`}>
          {t("detail.openCalculator")}
        </Link>
        <Link className="button button-soft" to={`/advisor?field=${field.id}`}>
          {t("detail.ask")}
        </Link>
        <a className="button button-soft" href="#report">
          {t("alerts:report.title")}
        </a>
        <Link className="button button-soft" to={`/survey?field=${field.id}`}>
          {t("survey")}
        </Link>
      </div>
      <div className="actions">
        <Link className="button button-soft" to={`/farm/${field.id}/edit`}>
          {t("detail.edit")}
        </Link>
        <DeleteField field={field} />
      </div>
    </Card>
  );
}

function DeleteField({ field }: { field: SavedField }) {
  const { t } = useTranslation("farm");
  const navigate = useNavigate();
  const change = useChangeField();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button look="danger" onClick={() => dialog.current?.showModal()}>
        {t("detail.delete")}
      </Button>
      <dialog ref={dialog} className="confirm-dialog" aria-labelledby="delete-title">
        <div className="form">
          <h2 id="delete-title">{t("detail.delete")}</h2>
          <p>{t("detail.confirmDelete", { name: field.name })}</p>
          {change.isError && <ErrorNotice error={change.error} />}
          <div className="actions">
            <Button
              look="danger"
              busy={change.isPending}
              onClick={() =>
                change.mutate(
                  { path: `/${field.id}`, method: "DELETE" },
                  { onSuccess: () => navigate("/farm", { replace: true }) },
                )
              }
            >
              {t("detail.delete")}
            </Button>
            <Button look="soft" onClick={() => dialog.current?.close()}>
              {t("detail.keep")}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}

/** The name of the field, its level and the one thing to do now. */
function FieldHeader({ field }: { field: SavedField }) {
  const { t } = useTranslation(["farm", "common", "alerts"]);
  const format = useFormat();
  const { nameOf } = useDistricts();
  const { risk } = useFieldRisk(field);
  const language = useLanguage();
  const season = currentSeason(field);
  const peak = risk?.peak;
  // The marks keep an English name in one piece inside an Urdu sentence, and the other way round.
  const name = `\u2068${field.name}\u2069`;
  const today = cropAge(peak?.day.date ?? null) === 0;
  const title = peak
    ? t(`alerts:now.${peak.level}`, { name, day: today ? t("alerts:now.today") : t("alerts:now.on", { day: format.weekday(peak.day.date) }) })
    : name;
  const facts = [
    t(`common:crops.${season.crop}`),
    t("acres", { value: format.number(field.acres, 1) }),
    season.sowingDate ? t("detail.sownOn", { date: format.date(season.sowingDate) }) : t("notSown"),
    nameOf(field.districtId),
  ];
  return (
    <div className="wrap field-head">
      <Link to="/farm">{t("detail.back")}</Link>
      <PageHeader title={title} intro={facts.filter(Boolean).join(t("detail.comma"))} />
      {risk && (
        <p className="field-level">
          <RiskLevel level={peak?.level} />
          {peak && t("alerts:now.pest", { pest: peak.pest.name[language] })}
        </p>
      )}
      {season.crop === "cotton" && <Link to={`/cotton?field=${field.id}`}>{t("detail.bollworm")}</Link>}
    </div>
  );
}

function FieldAlerts({ fieldId }: { fieldId: string }) {
  const { t } = useTranslation("alerts");
  const alerts = useAlerts().data?.filter((alert) => alert.field.id === fieldId) ?? [];
  if (!alerts.length) return null;
  return (
    <div>
      <h2>{t("fieldAlerts")}</h2>
      <div className="alert-list">
        {alerts.slice(0, SHOWN_ALERTS).map((alert) => (
          <AlertCard key={alert.id} alert={alert} linkField={false} />
        ))}
      </div>
    </div>
  );
}

function FieldView({ field }: { field: SavedField }) {
  const { t } = useTranslation(["farm", "alerts"]);
  const shapes = useMemo(() => [{ id: field.id, name: field.name, corners: cornersOf(field) }], [field]);
  return (
    <div className="field-detail">
      <FieldHeader field={field} />
      <FieldRisk field={field} />
      <FieldHealth fieldId={field.id} />
      <Later height="20rem">
        <FieldRadar fieldId={field.id} />
      </Later>
      <Section>
        <div className="columns">
          <Seasons field={field} />
          <EstimateCard field={field} />
        </div>
      </Section>
      <Section quiet id="report" aria-labelledby="report-title">
        <div className="columns">
          <div>
            <h2 id="report-title">{t("alerts:report.title")}</h2>
            <p className="lead-text">{t("alerts:report.intro")}</p>
            <ReportForm fields={shapes} />
          </div>
          <ReportList fields={shapes} />
        </div>
      </Section>
      <Section>
        <div className="columns">
          <FieldAlerts fieldId={field.id} />
          <div className="field-place">
            {field.notes && (
              <div>
                <h2>{t("detail.notes")}</h2>
                <p dir="auto">{field.notes}</p>
              </div>
            )}
            <h2>{t("detail.place")}</h2>
            <LazyFieldMap label={t("map.view")} fields={shapes} start={shapes[0].corners[0]} />
          </div>
        </div>
      </Section>
    </div>
  );
}

export default function FieldDetail() {
  const { t } = useTranslation("farm");
  const { id } = useParams();
  const fields = useFields();
  const field = fields.data?.find((item) => item.id === id);
  if (fields.data && !field) return <NotFound />;
  if (field) return <FieldView key={field.id} field={field} />;
  return (
    <PageShell title={t("title")}>
      {fields.isPending && <Skeleton lines={7} />}
      {fields.isError && <ErrorNotice error={fields.error} onRetry={() => fields.refetch()} />}
    </PageShell>
  );
}
