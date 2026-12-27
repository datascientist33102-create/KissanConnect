import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import LineChart from "../../components/LineChart";
import { Button, Card, ErrorNotice, Notice, PhotoFigure, Section, Skeleton, type PhotoName } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { PEST_CATEGORIES, useAlerts, useFeedback } from "../alerts/useAlerts";
import RiskLevel from "./RiskLevel";
import { useLanguage, type Pest } from "./usePests";
import { useFieldRisk, type Outlook, type OutlookDay, type PestOutlook } from "./useOutlook";

const PHOTOS: Record<string, PhotoName> = { wheat: "ears", cotton: "cotton", rice: "rice" };
const ALERT_COUNTS_FOR = 14 * 86_400_000;

function useShortDay() {
  const language = useLanguage();
  const words = new Intl.DateTimeFormat(language === "ur" ? "ur-PK" : "en-PK", {
    weekday: "short",
    timeZone: "Asia/Karachi",
  });
  return (date: string) => words.format(new Date(`${date}T12:00:00+05:00`));
}

/** One day in words: how high, what to do and why. */
function DayCard({ day }: { day: OutlookDay }) {
  const { t } = useTranslation("alerts");
  const format = useFormat();
  const facts = day.components;
  return (
    <Card className="risk-day" aria-live="polite">
      <h3>
        {format.weekday(day.date)}, {format.day(day.date)}
      </h3>
      {day.score !== null && <p className="big-number">{day.score}</p>}
      <RiskLevel level={day.level} />
      {day.missing && <p>{t(`risk.why.${day.missing}`)}</p>}
      {day.level && facts && (
        <>
          <p>{t(facts.stage === 0 ? "risk.wrongStage" : `risk.do.${day.level}`)}</p>
          {facts.stage > 0 && (
            <p className="risk-reason">
              {t("risk.weather", { days: facts.favourableDays, total: facts.weatherDays })}{" "}
              {facts.nearbyReports ? t("map.reports", { count: facts.nearbyReports }) : t("map.noReports")}{" "}
              {facts.heldAtWatch && t("risk.held")}
            </p>
          )}
        </>
      )}
    </Card>
  );
}

type ChartProps = { item: PestOutlook; outlook: Outlook; picked: string; onPick: (date: string) => void };

function WeekChart({ item, outlook, picked, onPick }: ChartProps) {
  const { t } = useTranslation("alerts");
  const format = useFormat();
  const language = useLanguage();
  const known = item.days.filter((day) => day.score !== null);
  if (!known.length) return null;
  const spoken = known.map((day) => `${format.weekday(day.date)} ${day.score}`).join(", ");
  return (
    <LineChart
      points={known.map((day) => ({ date: day.date, value: day.score! }))}
      curve={item.days.map((day) => ({ date: day.date, value: day.score }))}
      domain={[0, 100]}
      mark={{
        value: outlook.levels.warning,
        label: t("risk.mark", { value: format.number(outlook.levels.warning) }),
      }}
      label={`${t("risk.week", { pest: item.pest.name[language] })}. ${spoken}`}
      formatValue={(value) => format.number(value)}
      formatDate={format.day}
      table={{ date: t("risk.dayColumn"), value: t("risk.scoreColumn") }}
      picked={picked}
      onPick={onPick}
    />
  );
}

/** "Found" and "not found" answer the newest alert for this pest. Without one there is nothing to judge. */
function Found({ pest, fieldId }: { pest: Pest; fieldId: string }) {
  const { t } = useTranslation("alerts");
  const language = useLanguage();
  const feedback = useFeedback();
  const [looked, setLooked] = useState<boolean>();
  const [now] = useState(Date.now);
  const alert = useAlerts().data?.find(
    (item) =>
      item.field.id === fieldId &&
      item.subject === pest.id &&
      PEST_CATEGORIES.includes(item.category) &&
      now - Date.parse(item.createdAt) < ALERT_COUNTS_FOR,
  );
  const saved = alert?.feedback === "found_pest" ? true : alert?.feedback === "not_accurate" ? false : undefined;
  const found = alert ? saved : looked;

  function answer(value: boolean) {
    if (alert) feedback.mutate({ id: alert.id, answer: value ? "found_pest" : "not_accurate" });
    else setLooked(value);
  }

  return (
    <div className="risk-found">
      <div className="actions" role="group" aria-label={t("found.label")}>
        {[true, false].map((value) => (
          <Button
            key={String(value)}
            look={value && found === undefined ? "primary" : "soft"}
            aria-pressed={found === value}
            busy={feedback.isPending}
            onClick={() => answer(value)}
          >
            {t(value ? "found.yes" : "found.no")}
          </Button>
        ))}
      </div>
      {feedback.isError && <ErrorNotice error={feedback.error} />}
      <div role="status">
        {found !== undefined && (
          <Notice kind="success">
            {found ? t("found.afterYes", { pest: pest.name[language] }) : t("found.afterNo")}{" "}
            {saved !== undefined && t("feedback.thanks")}{" "}
            {found && <a href="#report">{t("found.report")}</a>}
          </Notice>
        )}
      </div>
    </div>
  );
}

function LookFor({ pest, fieldId }: { pest: Pest; fieldId: string }) {
  const { t } = useTranslation("alerts");
  const language = useLanguage();
  const photo = PHOTOS[pest.crop];
  return (
    <Section quiet aria-labelledby="look-title">
      <div className="columns risk-look">
        <div>
          <h2 id="look-title">{t("look.title", { pest: pest.name[language] })}</h2>
          <ul className="plain-list">
            <li>{pest.signs[language]}</li>
            <li>{t("look.places")}</li>
            <li>{t("look.officer")}</li>
          </ul>
          <Found key={pest.id} pest={pest} fieldId={fieldId} />
        </div>
        {photo && <PhotoFigure name={photo} alt="" ratio={1.6} />}
      </div>
    </Section>
  );
}

function Week({ outlook, first, fieldId }: { outlook: Outlook; first: Pest; fieldId: string }) {
  const { t } = useTranslation(["alerts", "common"]);
  const language = useLanguage();
  const shortDay = useShortDay();
  const [chosen, setChosen] = useState<{ pest: string; date?: string }>({ pest: first.id });
  const item = outlook.pests.find(({ pest }) => pest.id === chosen.pest) ?? outlook.pests[0];
  const highest = item.days.reduce((best, day) => ((day.score ?? -1) > (best.score ?? -1) ? day : best));
  const day = item.days.find(({ date }) => date === chosen.date) ?? highest;
  return (
    <>
      <Section aria-labelledby="risk-title">
        <h2 id="risk-title">{t("risk.week", { pest: item.pest.name[language] })}</h2>
        <p className="lead-text">{t("risk.weekHelp")}</p>
        {outlook.preview && <Notice kind="warning">{t("preview")}</Notice>}
        {outlook.pests.length > 1 && (
          <div className="actions risk-choose" role="group" aria-label={t("map.choose")}>
            {outlook.pests.map(({ pest }) => (
              <Button
                key={pest.id}
                look="soft"
                aria-pressed={pest.id === item.pest.id}
                onClick={() => setChosen({ pest: pest.id })}
              >
                {pest.name[language]}
              </Button>
            ))}
          </div>
        )}
        <div className="risk-week">
          <DayCard day={day} />
          <div>
            <div className="risk-days" role="group" aria-label={t("risk.chooseDay")}>
              {item.days.map(({ date, score, level }) => (
                <button
                  key={date}
                  type="button"
                  aria-pressed={date === day.date}
                  onClick={() => setChosen({ pest: item.pest.id, date })}
                >
                  <span>{shortDay(date)}</span>{" "}
                  <strong>{score ?? "–"}</strong>{" "}
                  <span className="visually-hidden">{level ? t(`common:levels.${level}`) : t("risk.unknown")}</span>
                  <span className={`risk-bar risk-bar-${level ?? "unknown"}`} />
                </button>
              ))}
            </div>
            <WeekChart
              item={item}
              outlook={outlook}
              picked={day.date}
              onPick={(date) => setChosen({ pest: item.pest.id, date })}
            />
          </div>
        </div>
        <Source outlook={outlook} />
      </Section>
      <LookFor pest={item.pest} fieldId={fieldId} />
    </>
  );
}

function Source({ outlook }: { outlook: Outlook }) {
  const { t } = useTranslation("alerts");
  const format = useFormat();
  if (!outlook.updatedAt) return null;
  return (
    <p className="source">
      {t("risk.updated", { time: format.dateTime(outlook.updatedAt) })}{" "}
      <a href={outlook.source.url} target="_blank" rel="noreferrer">
        {outlook.source.name}
      </a>
    </p>
  );
}

/** The week of risk for one field and what to look for, or an honest reason why it is not known. */
export default function FieldRisk({ field }: { field: { id: string; districtId: string } }) {
  const { t } = useTranslation("alerts");
  const { outlook, risk, error, retry } = useFieldRisk(field);
  if (outlook && risk) {
    const usable = !outlook.old && outlook.pests.some(({ days }) => days.some((day) => day.level));
    if (risk.why !== "basic" && usable)
      return <Week outlook={outlook} first={risk.peak?.pest ?? outlook.pests[0].pest} fieldId={field.id} />;
  }
  return (
    <Section aria-labelledby="risk-title">
      <h2 id="risk-title">{t("risk.title")}</h2>
      {!risk && !error && <Skeleton lines={5} />}
      {!risk && error && <ErrorNotice error={error} onRetry={retry} />}
      {risk?.why && (
        <>
          <Notice kind={risk.why === "old" || risk.why === "no_weather" ? "warning" : "info"}>
            {t(`risk.why.${risk.why}`)}
          </Notice>
          <div className="actions">
            {risk.why === "no_sowing_date" && (
              <Link className="button button-primary" to={`/farm/${field.id}/edit`}>
                {t("risk.addSowing")}
              </Link>
            )}
            <Link className="button button-soft" to="/weather">
              {t("risk.toWeather")}
            </Link>
          </div>
        </>
      )}
      {risk?.why === "old" && outlook && <Source outlook={outlook} />}
    </Section>
  );
}
