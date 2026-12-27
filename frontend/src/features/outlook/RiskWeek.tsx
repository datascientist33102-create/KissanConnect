import { useTranslation } from "react-i18next";
import LineChart from "../../components/LineChart";
import { Card, ErrorNotice, Notice, Skeleton } from "../../components/ui";
import { useFormat } from "../../lib/format";
import type { OutlookDay, PestOutlook } from "../pests/useOutlook";
import { useLanguage } from "../pests/usePests";
import { OldData, Origin } from "./Origin";
import { useDistrictOutlook, type DistrictOutlook } from "./usePublicOutlook";
import { useWords } from "./words";
import "./outlook.css";

/** One day in words: how high, what to do and why. */
function DayCard({ day }: { day: OutlookDay }) {
  const { t } = useTranslation(["alerts", "common"]);
  const words = useWords();
  const facts = day.components;
  return (
    <Card className="outlook-day" aria-live="polite">
      <h3>{words.day(day.date)}</h3>
      {day.score !== null && <p className="big-number">{day.score}</p>}
      <span className={`level level-${day.level ?? "none"}`}>
        {day.level ? t(`common:levels.${day.level}`) : t("risk.unknown")}
      </span>
      {day.missing && <p>{t(`risk.why.${day.missing}`)}</p>}
      {day.level && facts && <p>{t(facts.stage === 0 ? "risk.wrongStage" : `risk.do.${day.level}`)}</p>}
      {facts && facts.stage > 0 && (
        <p className="source">
          {t("risk.weather", { days: facts.favourableDays, total: facts.weatherDays })}{" "}
          {facts.nearbyReports ? t("map.reports", { count: facts.nearbyReports }) : t("map.noReports")}{" "}
          {facts.heldAtWatch && t("risk.held")}
        </p>
      )}
    </Card>
  );
}

function Week({ outlook, item, day, onDay }: { outlook: DistrictOutlook; item: PestOutlook; day?: string; onDay: (day: string) => void }) {
  const { t } = useTranslation(["forecast", "alerts", "common"]);
  const format = useFormat();
  const words = useWords();
  const language = useLanguage();
  const known = item.days.filter((each) => each.score !== null);
  const gaps = item.days.length - known.length;
  const shown = item.days.find(({ date }) => date === day) ?? item.days[0];
  const highest = known.length ? known.reduce((best, each) => (each.score! > best.score! ? each : best)) : undefined;
  let sentence = t("week.unknown");
  if (highest) {
    const values = { day: words.day(highest.date), score: highest.score, level: t(`common:levels.${highest.level}`) };
    if (highest.level !== "low") sentence = t("week.says", values);
    // A quiet week is only quiet when every day of it is known.
    else sentence = gaps ? t("week.saysPartly", values) : t("week.saysLow", values);
    if (gaps) sentence += ` ${t("week.gaps", { n: gaps })}`;
  }
  return (
    <div className="outlook-week">
      <DayCard day={shown} />
      <div>
        <p className="week-says">{sentence}</p>
        {known.length > 0 && (
          <>
            <p className="lead-text">{t("week.help")}</p>
            <LineChart
              points={known.map((each) => ({ date: each.date, value: each.score! }))}
              curve={item.days.map((each) => ({ date: each.date, value: each.score }))}
              domain={[0, 100]}
              mark={{
                value: outlook.levels.warning,
                label: t("alerts:risk.mark", { value: format.number(outlook.levels.warning) }),
              }}
              label={`${t("alerts:risk.week", { pest: item.pest.name[language] })}. ${sentence}`}
              formatValue={(value) => format.number(value)}
              formatDate={format.day}
              table={{ date: t("table.day"), value: t("table.score") }}
              onPick={onDay}
              picked={shown.date}
            />
          </>
        )}
        <Origin about={outlook} />
        {outlook.sowing && (
          <p className="source">
            {t(outlook.sowing.status === "checked" ? "week.sowing" : "week.sowingUnchecked", { date: format.date(outlook.sowing.date) })}{" "}
            <a href={outlook.sowing.source.url} target="_blank" rel="noreferrer">
              {outlook.sowing.source.name}
            </a>
          </p>
        )}
      </div>
    </div>
  );
}

type Props = { district: string; crop: string; pest?: string; day?: string; onDay: (day: string) => void };

/** The coming days in one district, or an honest reason why they are not known. */
export default function RiskWeek({ district, crop, pest, day, onDay }: Props) {
  const { t } = useTranslation("forecast");
  const query = useDistrictOutlook(district, crop);
  if (query.isPending) return <Skeleton lines={5} />;
  if (query.isError) return <ErrorNotice error={query.error} onRetry={() => query.refetch()} />;
  const outlook = query.data;
  const item = outlook.pests.find((each) => each.pest.id === pest) ?? outlook.pests[0];
  if (outlook.reason || !item) return <Notice>{t(`week.why.${outlook.reason ?? "not_ready"}`)}</Notice>;
  return (
    <>
      <OldData about={outlook} />
      <Week outlook={outlook} item={item} day={day} onDay={onDay} />
    </>
  );
}
