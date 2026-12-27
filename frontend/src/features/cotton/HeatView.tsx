import { memo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Card, Notice, Table } from "../../components/ui";
import { useFormat } from "../../lib/format";
import HeatChart from "./HeatChart";
import type { Generation, Heat, HeatDay, Part } from "./useCotton";

const PARTS: Part[] = ["past", "forecast", "average"];

/** One sentence worked out from the curve. It speaks of heat, never of the pest being there. */
function useSentence(heat: Heat) {
  const { t } = useTranslation("cotton");
  const format = useFormat();
  const { now, generations, weather } = heat;
  const dated = generations.filter((item) => item.date);
  if (!now) {
    return dated.length
      ? t("says.ahead", { date: format.date(dated[0].date!), n: dated.length, all: generations.length })
      : t("says.aheadNone");
  }
  const values = { date: format.date(now.date), total: format.number(now.total), n: now.generation, all: generations.length };
  if (now.seasonOver) return t("says.over", values);
  const next = now.next
    ? t("says.next", { date: format.date(now.next.date) })
    : t(weather?.stoppedOn && now.generation < generations.length ? "says.nextUnknown" : "says.noNext");
  return `${t("says.total", values)} ${t(now.generation ? "says.generation" : "says.before", values)} ${next}`;
}

/** The chosen day in words, with the same facts as in the chart. */
function ChosenDay({ day, generations, stopped }: { day: HeatDay; generations: Generation[]; stopped: boolean }) {
  const { t } = useTranslation("cotton");
  const format = useFormat();
  const number = generations.filter((item) => item.date && item.date <= day.date).length;
  const next = generations[number];
  return (
    <Card aria-live="polite">
      <h3>{format.date(day.date)}</h3>
      <p className="big-number heat-number">{number ? t("generation", { n: number }) : t("none")}</p>
      <p>{t("total", { value: format.number(day.total) })}</p>
      <p className="lead-text">{t(`partOf.${day.part}`, { value: format.number(day.heat, 1) })}</p>
      <p>
        {next?.date
          ? t("next", { date: format.date(next.date) })
          : t(next && stopped ? "says.nextUnknown" : "says.noNext")}
      </p>
    </Card>
  );
}

const AllDays = memo(function AllDays({ days, caption }: { days: HeatDay[]; caption: string }) {
  const { t } = useTranslation("cotton");
  const format = useFormat();
  return (
    <Table
      caption={caption}
      hideCaption
      columns={[
        { key: "date", label: t("table.date"), cell: (day) => format.date(day.date) },
        { key: "heat", label: t("table.heat"), numeric: true, cell: (day) => format.number(day.heat, 1) },
        { key: "total", label: t("table.total"), numeric: true, cell: (day) => format.number(day.total, 1) },
        { key: "part", label: t("table.part"), cell: (day) => t(`part.${day.part}`) },
      ]}
      rows={days}
      rowKey={(day) => day.date}
    />
  );
});

function ExpectedDates({ generations }: { generations: Generation[] }) {
  const { t } = useTranslation("cotton");
  const format = useFormat();
  return (
    <section className="heat-dates" aria-labelledby="dates-title">
      <h2 id="dates-title">{t("dates.title")}</h2>
      <p className="lead-text">{t("dates.intro")}</p>
      <ol>
        {generations.map(({ number, date, state, part, cropAge, heatLimit }) => (
          <li key={number}>
            <h3>{t("generation", { n: number })}</h3>
            <p>
              <strong>{date ? format.date(date) : t(`dates.${state}`)}</strong>
            </p>
            {date && <p>{t(part === "average" ? "dates.rough" : `dates.${state}`)}</p>}
            {cropAge !== null && <p>{t("dates.age", { n: cropAge })}</p>}
            <p className="lead-text">{t("total", { value: format.number(heatLimit) })}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Where the numbers come from and how old they are. */
function Origin({ heat }: { heat: Heat }) {
  const { t } = useTranslation("cotton");
  const format = useFormat();
  return (
    <p className="source">
      {heat.preview && <span className="heat-preview">{t("preview")}</span>}{" "}
      {heat.updatedAt ? t("updated", { time: format.dateTime(heat.updatedAt) }) : t("neverUpdated")} {t("source")}{" "}
      <a href={heat.source.url} target="_blank" rel="noreferrer">
        {heat.source.name}
      </a>{" "}
      {t("limitsFrom")}
    </p>
  );
}

type CurveProps = { heat: Heat; title: string; active: number; nowAt: number; onActive: (index: number) => void };

function Curve({ heat, title, active, nowAt, onActive }: CurveProps) {
  const { t } = useTranslation("cotton");
  const format = useFormat();
  const sentence = useSentence(heat);
  const [table, setTable] = useState(false);
  const { days, now, generations, weather, old, updatedAt } = heat;
  return (
    <>
      {old && updatedAt && !now?.seasonOver && (
        <Notice kind="warning">{t("old", { time: format.dateTime(updatedAt) })}</Notice>
      )}
      <figure className="chart">
        <figcaption>
          <h2>{title}</h2>
          <p>{sentence}</p>
        </figcaption>
        <ul className="chart-series">
          {PARTS.filter((part) => days.some((day) => day.part === part)).map((part) => (
            <li key={part}>
              <svg className="heat-key" viewBox="0 0 30 10" aria-hidden="true">
                <path className={`chart-line heat-${part}`} d="M3 5H27" />
              </svg>
              {part === "average" && weather
                ? t("averageOf", { years: weather.averageYears.join(t("comma")) })
                : t(`part.${part}`)}
            </li>
          ))}
        </ul>
        <HeatChart
          label={`${title}. ${sentence}`}
          unit={t("unit")}
          days={days}
          generations={generations}
          active={active}
          onActive={onActive}
          now={now && !now.seasonOver ? { index: nowAt, label: t("today") } : undefined}
          formatDate={format.day}
          formatNumber={format.number}
        />
        <p className="lead-text">{t("help")}</p>
        {weather && weather.filledDays.length > 0 && (
          <Notice kind="warning">{t("filled", { n: weather.filledDays.length })}</Notice>
        )}
        {weather?.stoppedOn && <Notice kind="warning">{t("stopped", { date: format.date(weather.stoppedOn) })}</Notice>}
        <Origin heat={heat} />
        <details className="heat-days" onToggle={(event) => setTable(event.currentTarget.open)}>
          <summary>{t("table.title")}</summary>
          {table && <AllDays days={days} caption={`${title}, ${t("unit")}`} />}
        </details>
      </figure>
    </>
  );
}

type Props = {
  heat?: Heat;
  title: string;
  /** Another choice is loading: these are still the values of the last one. */
  waiting: boolean;
  /** What to choose, above the chosen day. It stays while the curve loads or fails. */
  controls: ReactNode;
  /** Stands in the place of the chart when there is no curve. */
  instead: ReactNode;
};

/** The heat curve with everything that explains it. */
export default function HeatView({ heat, title, waiting, controls, instead }: Props) {
  const [at, setAt] = useState<string>();
  const days = heat?.days ?? [];
  const indexOf = (date: string | undefined) => days.findIndex((day) => day.date === date);
  const nowAt = indexOf(heat?.now?.date);
  const chosen = indexOf(at);
  const active = chosen >= 0 ? chosen : Math.max(0, nowAt);
  const shown = heat && days.length > 0;
  return (
    <div className={waiting ? "heat is-waiting" : "heat"} aria-busy={waiting}>
      <div className="heat-top">
        <div className="heat-side">
          {controls}
          {shown && (
            <ChosenDay day={days[active]} generations={heat.generations} stopped={Boolean(heat.weather?.stoppedOn)} />
          )}
        </div>
        <div>
          {shown ? (
            <Curve heat={heat} title={title} active={active} nowAt={nowAt} onActive={(index) => setAt(days[index].date)} />
          ) : (
            instead
          )}
        </div>
      </div>
      {shown && <ExpectedDates generations={heat.generations} />}
    </div>
  );
}
