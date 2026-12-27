import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import ScatterChart from "../../components/charts/ScatterChart";
import { Button, Notice, Table } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { useLanguage } from "../pests/usePests";
import past from "./backtest.json";
import type { Accuracy, ComparedWeek } from "./useAccuracy";

const SERIOUS = ["warning", "alert"];
const SOURCES = ["official", "farmers"] as const;
type Source = (typeof SOURCES)[number];
const percentOf = (week: ComparedWeek, source: Source) =>
  source === "official" ? week.officialPercent : week.farmersPercent;
const idOf = (week: ComparedWeek) => `${week.district.id} ${week.from}`;

/** One dot per district and week. The two kinds of findings measure different things and never mix. */
export default function RealityChart({ data }: { data: Accuracy }) {
  const { t } = useTranslation(["accuracy", "common"]);
  const format = useFormat();
  const language = useLanguage();
  const [chosen, setChosen] = useState<Source>();
  const [active, setActive] = useState<string>();
  const there = SOURCES.filter((item) => data.weeks.some((week) => percentOf(week, item) !== null));
  const source = chosen && there.includes(chosen) ? chosen : (there[0] ?? "official");
  const known = useMemo(() => data.weeks.filter((week) => percentOf(week, source) !== null), [data.weeks, source]);
  const dayOf = format.day;
  const dots = useMemo(
    () =>
      known.map((week) => ({
        id: idOf(week),
        name: week.district.name[language],
        x: week.score,
        y: percentOf(week, source)!,
      })),
    [known, source, language],
  );
  const shown = known.find((week) => idOf(week) === active) ?? known[0];
  const weekName = (week: ComparedWeek) => t("chart.weekName", { from: dayOf(week.from), to: dayOf(week.to) });
  const percent = (value: number | null) =>
    value === null ? t("chart.missing") : t("percent", { value: format.number(value, 1) });

  const warned = known.filter((week) => SERIOUS.includes(week.level));
  const found = (week: ComparedWeek) => percentOf(week, source)! > 0;
  const right = warned.filter(found).length;
  const sentence = t("chart.says", {
    n: known.length,
    warned: warned.length,
    right,
    missed: known.filter(found).length - right,
    rest: known.length - warned.length,
  });

  return (
    <>
      <h2 id="reality-title">{t("chart.title")}</h2>
      <p className="lead-text">{t("chart.intro")}</p>
      {!shown && <Notice>{t("chart.empty")}</Notice>}
      {there.length > 1 && (
        <div className="actions" role="group" aria-label={t("chart.source")}>
          {there.map((item) => (
            <Button key={item} look="soft" aria-pressed={item === source} onClick={() => setChosen(item)}>
              {t(`chart.${item}`)}
            </Button>
          ))}
        </div>
      )}
      {shown && (
        <>
          <p>{sentence}</p>
          <p className="accuracy-value" aria-live="polite">
            {t("chart.value", {
              place: shown.district.name[language],
              week: weekName(shown),
              score: format.number(shown.score),
              percent: percent(percentOf(shown, source)),
            })}
          </p>
          <ScatterChart
            label={`${t("chart.title")}. ${sentence}`}
            dots={dots}
            active={idOf(shown)}
            onActive={setActive}
            xLabel={t("chart.x")}
            yLabel={t(source === "official" ? "chart.yOfficial" : "chart.yFarmers")}
            formatTick={(value) => format.number(value, 1)}
          />
        </>
      )}
      {data.hiddenWeeks > 0 && (
        <p>{t("chart.hidden", { min: data.minFarmers, n: format.number(data.hiddenWeeks) })}</p>
      )}
      <p className="source">
        {data.comparedAt && t("chart.updated", { time: format.dateTime(data.comparedAt) })} {t("chart.sources")}{" "}
        <a href={past.findings.url} target="_blank" rel="noreferrer">
          <bdi>{past.findings.name}</bdi>
        </a>
      </p>
      {shown && (
        <details className="accuracy-more">
          <summary>{t("chart.table")}</summary>
          <Table
            caption={t("chart.table")}
            hideCaption
            columns={[
              { key: "district", label: t("chart.district"), cell: (week) => week.district.name[language] },
              { key: "week", label: t("chart.week"), cell: weekName },
              { key: "score", label: t("chart.forecast"), numeric: true, cell: (week) => format.number(week.score) },
              { key: "level", label: t("chart.level"), cell: (week) => t(`common:levels.${week.level}`) },
              { key: "official", label: t("chart.officialShort"), numeric: true, cell: (week) => percent(week.officialPercent) },
              { key: "farmers", label: t("chart.farmersShort"), numeric: true, cell: (week) => percent(week.farmersPercent) },
            ]}
            rows={data.weeks}
            rowKey={idOf}
          />
        </details>
      )}
    </>
  );
}
