import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useMe } from "../../app/useMe";
import { ErrorNotice, LevelChip, Notice, PageShell, PhotoFigure, Skeleton, type PhotoName } from "../../components/ui";
import { useAlerts } from "../../features/alerts/useAlerts";
import FieldOutline from "../../features/fields/FieldOutline";
import { cornersOf, cropAge, currentSeason, useFields, type Field } from "../../features/fields/useFields";
import RiskLevel from "../../features/pests/RiskLevel";
import { useFieldRisks } from "../../features/pests/useOutlook";
import { useLanguage, usePestReports } from "../../features/pests/usePests";
import { useStateText } from "../../features/surveys/SurveyList";
import { useSurveys } from "../../features/surveys/useSurveys";
import { useDistricts, useForecast } from "../../lib/district";
import { useFormat } from "../../lib/format";
import { planWeek, type Step, type Top } from "./week";
// The small outline of a field looks as on the page "My farm".
import "../../pages/MyFarm/MyFarm.css";

const SHOWN_FIELDS = 4;
const TICKED = "kc-todo";
const PHOTOS: Record<string, PhotoName> = { wheat: "ears", cotton: "cotton", rice: "rice" };
const ALERTS_TAB = "/panel/farmer/alerts";

/** Keeps a name in one piece inside a sentence of the other language. */
const whole = (name: string) => `\u2068${name}\u2069`;

/** A step in words, with the page where it is done. `key` stays the same as long as the step does. */
function useStepText() {
  const { t } = useTranslation(["farmer", "alerts"]);
  const format = useFormat();
  const language = useLanguage();
  return (step: Step): { key: string; title: string; to: string } => {
    switch (step.kind) {
      case "risk": {
        const day = cropAge(step.date) === 0 ? t("alerts:now.today") : t("alerts:now.on", { day: format.weekday(step.date) });
        return {
          key: `risk ${step.field.id} ${step.pest.id} ${step.date}`,
          title: t(`step.risk.${step.level}`, { name: whole(step.field.name), pest: step.pest.name[language], day }),
          to: `/farm/${step.field.id}`,
        };
      }
      case "alert":
        return { key: `alert ${step.alert.id}`, title: `${whole(step.alert.field.name)}: ${step.alert.text.title}`, to: ALERTS_TAB };
      case "photo":
        return { key: `photo ${step.report.id}`, title: t("step.photo", { name: whole(step.field.name) }), to: ALERTS_TAB };
      case "sowing":
        return { key: `sowing ${step.field.id}`, title: t("step.sowing", { name: whole(step.field.name) }), to: `/farm/${step.field.id}/edit` };
      case "field":
        return { key: "field", title: t("step.field"), to: "/farm/new" };
      case "answer":
        return { key: `answer ${step.alert.id}`, title: t("step.answer", { name: whole(step.alert.field.name) }), to: ALERTS_TAB };
    }
  };
}

/** The green box with the one thing to do, or an honest word about why there is none. */
function Lead({ top, photo }: { top: Top; photo: PhotoName }) {
  const { t } = useTranslation(["farmer", "alerts"]);
  const stepText = useStepText();
  let title: string;
  let text: string;
  let to = "/panel/farmer/fields";
  let button = t("lead.fields");
  if (top.kind === "quiet") {
    title = t("lead.quiet");
    text = t("lead.quietText");
  } else if (top.kind === "unknown") {
    const [only, more] = top.fields;
    if (only && !more) {
      title = t("lead.unknownOne", { name: whole(only.name) });
      text = `${only.why ? t(`alerts:risk.why.${only.why}`) : t("lead.failed")} ${t("lead.lookAnyway")}`;
      to = `/farm/${only.id}`;
      button = t("lead.open");
    } else {
      title = only ? t("lead.unknownMany", { count: top.fields.length }) : t("lead.incomplete");
      text = t("lead.lookAnyway");
    }
  } else {
    ({ title, to } = stepText(top));
    button = t(`lead.button.${top.kind}`);
    if (top.kind === "risk") text = `${t("lead.score", { score: top.score })} ${t(`alerts:risk.do.${top.level}`)}`;
    else text = top.kind === "alert" ? top.alert.text.body : t(`lead.text.${top.kind}`);
  }
  return (
    <section className="today-lead" aria-labelledby="lead-title">
      <div>
        {"level" in top && (
          <p className="today-level">
            <LevelChip level={top.level} />
          </p>
        )}
        <h2 id="lead-title">{title}</h2>
        <p>{text}</p>
        <Link className="button button-sun" to={to}>
          {button}
        </Link>
      </div>
      <PhotoFigure name={photo} alt="" sizes="(max-width: 860px) 100vw, 300px" />
    </section>
  );
}

function readTicks(): string[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(TICKED) ?? "[]");
    return Array.isArray(saved) ? saved.filter((key) => typeof key === "string") : [];
  } catch {
    return [];
  }
}

function ToDo({ steps }: { steps: Step[] }) {
  const { t } = useTranslation("farmer");
  const stepText = useStepText();
  const [ticks, setTicks] = useState(readTicks);

  function tick(key: string, on: boolean) {
    const next = on ? [...ticks, key] : ticks.filter((item) => item !== key);
    sessionStorage.setItem(TICKED, JSON.stringify(next));
    setTicks(next);
  }

  return (
    <section aria-labelledby="todo-title">
      <h2 id="todo-title">{t("todo.title")}</h2>
      {steps.length === 0 ? (
        <p className="lead-text">{t("todo.empty")}</p>
      ) : (
        <>
          <ul className="plain-list today-list">
            {steps.map((step) => {
              const { key, title, to } = stepText(step);
              return (
                <li key={key}>
                  <label>
                    <input type="checkbox" checked={ticks.includes(key)} onChange={(event) => tick(key, event.target.checked)} />
                    <span>{title}</span>
                  </label>
                  <Link className="today-link" to={to} aria-label={`${t("todo.open")}: ${title}`}>
                    {t("todo.open")}
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="source">{t("todo.hint")}</p>
        </>
      )}
    </section>
  );
}

type Risks = ReturnType<typeof useFieldRisks>;

function Fields({ fields, risks }: { fields: Field[]; risks: Risks }) {
  const { t } = useTranslation(["farmer", "farm", "common"]);
  const format = useFormat();
  return (
    <section aria-labelledby="fields-title">
      <h2 id="fields-title">{t("fields.title")}</h2>
      {fields.length === 0 ? (
        <p className="lead-text">{t("farm:emptyBody")}</p>
      ) : (
        <ul className="plain-list today-list">
          {fields.slice(0, SHOWN_FIELDS).map((field, index) => (
            <li key={field.id}>
              <FieldOutline corners={cornersOf(field)} />
              <div>
                <Link className="today-link" to={`/farm/${field.id}`} dir="auto">
                  {field.name}
                </Link>
                <p>
                  {t(`common:crops.${currentSeason(field).crop}`)}, {t("farm:acres", { value: format.number(field.acres, 1) })}
                </p>
              </div>
              <RiskLevel level={risks[index].risk?.peak?.level} />
            </li>
          ))}
        </ul>
      )}
      <Link className="today-link" to="/panel/farmer/fields">
        {t("fields.all")}
      </Link>
    </section>
  );
}

function Weather({ district }: { district: string }) {
  const { t } = useTranslation(["farmer", "weather"]);
  const format = useFormat();
  const { nameOf } = useDistricts();
  const { data, error, isPending, refetch } = useForecast({ district });
  const degrees = (value: number | null) => <bdi dir="ltr">{value === null ? "–" : `${format.number(value)}°`}</bdi>;
  const days = data?.days.filter(({ date }) => cropAge(date) === 0 || cropAge(date) === null).slice(0, 3);
  const name = nameOf(district);
  return (
    <section aria-labelledby="weather-title">
      <h2 id="weather-title">{name ? t("weather.title", { name }) : t("weather:title")}</h2>
      {isPending && <Skeleton lines={3} />}
      {error && !data && <ErrorNotice error={error} onRetry={() => void refetch()} />}
      {data?.stale && <Notice kind="warning">{t("weather:stale")}</Notice>}
      {days?.length === 0 && <p>{t("weather.none")}</p>}
      {days && days.length > 0 && (
        <ul className="today-weather">
          {days.map((day) => (
            <li key={day.date}>
              <strong>{cropAge(day.date) === 0 ? t("weather:today") : format.weekday(day.date)}</strong>
              <span className="today-high">
                <span className="visually-hidden">{t("weather:high")} </span>
                {degrees(day.maxC)}
              </span>
              <span>
                <span className="visually-hidden">{t("weather:low")} </span>
                {degrees(day.minC)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {data && (
        <p className="source">
          <Trans
            t={t}
            i18nKey="weather:source"
            values={{ name: data.source.name, time: format.dateTime(data.fetchedAt) }}
            components={{ a: <a href={data.source.url} target="_blank" rel="noreferrer" /> }}
          />
        </p>
      )}
      <Link className="today-link" to="/weather">
        {t("weather.week")}
      </Link>
    </section>
  );
}

function SurveyState({ fieldId }: { fieldId?: string }) {
  const { t } = useTranslation(["farmer", "survey"]);
  const stateText = useStateText();
  const { data, error, isPending, refetch } = useSurveys();
  const newest = data?.[0];
  const ready = newest?.status === "done";
  return (
    <section className="card" aria-labelledby="survey-title">
      <h2 id="survey-title">{t("survey.title")}</h2>
      {isPending && <Skeleton lines={2} />}
      {error && <ErrorNotice error={error} onRetry={() => void refetch()} />}
      {newest && (
        <p>
          <bdi>{newest.fieldName}</bdi>, {t(`survey:kind.${newest.kind}.name`)}: {t(`survey:status.${newest.status}`)}.{" "}
          {stateText(newest)}
        </p>
      )}
      {data && !newest && <p>{t("survey:list.empty")}</p>}
      <div className="actions">
        {data && (
          <Link className="button button-primary" to={ready ? `/survey?report=${newest.id}` : "/panel/farmer/surveys"}>
            {ready ? t("survey:list.open") : t(newest ? "survey.all" : "survey.ask")}
          </Link>
        )}
        <Link className="button button-soft" to={`/panel/farmer/advisor${fieldId ? `?field=${fieldId}` : ""}`}>
          {t("survey.advisor")}
        </Link>
      </div>
    </section>
  );
}

function TodayView({ fields }: { fields: Field[] }) {
  const { t } = useTranslation(["farmer", "alerts"]);
  const [now] = useState(Date.now);
  const me = useMe();
  const risks = useFieldRisks(fields);
  const alerts = useAlerts();
  const reports = usePestReports();
  const loading = alerts.isPending || reports.isPending || risks.some(({ risk, error }) => !risk && !error);
  const { top, steps } = planWeek({
    fields: fields.map((field, index) => ({
      id: field.id,
      name: field.name,
      sown: currentSeason(field).sowingDate !== null,
      risk: risks[index].risk,
    })),
    alerts: alerts.data,
    reports: reports.data,
    now,
  });
  const urgent = new Set(
    steps.flatMap((step) => {
      if (!("level" in step) || step.level === "watch") return [];
      return step.kind === "risk" ? step.field.id : step.alert.field.id;
    }),
  ).size;
  const leadField = "field" in top ? fields.find(({ id }) => id === top.field.id) : undefined;
  const photo = PHOTOS[leadField ? currentSeason(leadField).crop : ""] ?? "green";
  const district = fields[0]?.districtId ?? me.data?.profile.district;
  const failed = [alerts, reports].find(({ isError }) => isError);
  const untested = risks.some(({ risk, outlook }) => risk?.peak && outlook?.preview);

  return (
    <PageShell title={!loading && urgent ? t("urgent", { count: urgent }) : t("title")}>
      {failed && <ErrorNotice error={failed.error} onRetry={() => void failed.refetch()} />}
      {loading ? <Skeleton lines={5} /> : <Lead top={top} photo={photo} />}
      {untested && <Notice kind="warning">{t("alerts:preview")}</Notice>}
      <div className="columns today-parts">
        {!loading && <ToDo steps={steps} />}
        <Fields fields={fields} risks={risks} />
        {district && <Weather district={district} />}
        <SurveyState fieldId={fields[0]?.id} />
      </div>
    </PageShell>
  );
}

export default function Today() {
  const { t } = useTranslation("farmer");
  const { data, error, refetch } = useFields();
  if (data) return <TodayView fields={data} />;
  return (
    <PageShell title={t("title")}>
      {error ? <ErrorNotice error={error} onRetry={() => void refetch()} /> : <Skeleton lines={6} />}
    </PageShell>
  );
}
