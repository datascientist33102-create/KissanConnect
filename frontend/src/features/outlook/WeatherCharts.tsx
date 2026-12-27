import { useTranslation } from "react-i18next";
import DayChart from "../../components/charts/DayChart";
import { ErrorNotice, Notice, Skeleton } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { OldData, Origin } from "./Origin";
import { useStoredWeather, type WeatherDay } from "./usePublicOutlook";
import { useWords } from "./words";

const isKnown = (value: number | null): value is number => value !== null;
const highestOf = (days: WeatherDay[], key: "nightHumidity" | "rainMm") =>
  days.reduce((best, day) => ((day[key] ?? -1) > (best[key] ?? -1) ? day : best));

/** Three small charts, because degrees, percent and millimetres must not share one axis. */
function Charts({ days }: { days: WeatherDay[] }) {
  const { t } = useTranslation("forecast");
  const format = useFormat();
  const words = useWords();
  const coming = days.filter((day) => day.forecast);
  const list = (key: Exclude<keyof WeatherDay, "date" | "forecast">) => days.map((day) => day[key]);
  const next = (key: Exclude<keyof WeatherDay, "date" | "forecast">) => coming.map((day) => day[key]).filter(isKnown);
  const lows = next("minC");
  const highs = next("maxC");
  const nights = next("nightHumidity");
  const rains = next("rainMm");
  const rain = rains.reduce((sum, value) => sum + value, 0);
  /** A gap is told, so that nobody reads it as "dry" or "mild". */
  const withGaps = (text: string, ...known: number[][]) =>
    known.some((values) => !values.length)
      ? t("weather.unknown")
      : known.some((values) => values.length < coming.length)
        ? `${text} ${t("weather.gaps")}`
        : text;
  const shared = {
    dates: days.map((day) => day.date),
    now: coming.length ? { date: coming[0].date, label: t("weather.forecast") } : undefined,
    words: { day: t("table.day"), missing: t("missing") },
    formatDate: format.day,
    formatTick: (value: number) => format.number(value, 1),
  };
  return (
    <div className="weather-charts">
      <DayChart
        {...shared}
        title={t("weather.temperature")}
        unit={t("weather.degrees")}
        sentence={withGaps(
          t("weather.temperatureSays", { min: words.degrees(Math.min(...lows)), max: words.degrees(Math.max(...highs)) }),
          lows,
          highs,
        )}
        series={[
          { key: "max", label: t("weather.max"), values: list("maxC") },
          { key: "min", label: t("weather.min"), values: list("minC") },
        ]}
        formatValue={words.degrees}
      />
      <DayChart
        {...shared}
        title={t("weather.humidity")}
        unit="%"
        sentence={withGaps(
          nights.length
            ? t("weather.humiditySays", {
                value: words.percent(nights.reduce((sum, value) => sum + value, 0) / nights.length),
                high: words.percent(Math.max(...nights)),
                day: words.day(highestOf(coming, "nightHumidity").date),
              })
            : "",
          nights,
        )}
        series={[
          { key: "day", label: t("weather.wholeDay"), values: list("humidity") },
          { key: "night", label: t("weather.night"), values: list("nightHumidity") },
        ]}
        formatValue={words.percent}
      />
      <DayChart
        {...shared}
        bars
        title={t("weather.rain")}
        unit={t("weather.millimetres")}
        sentence={withGaps(
          rain > 0
            ? t("weather.rainSays", { sum: words.rain(rain), day: words.day(highestOf(coming, "rainMm").date) })
            : t("weather.dry"),
          rains,
        )}
        series={[{ key: "rain", label: t("weather.rain"), values: list("rainMm") }]}
        formatValue={words.rain}
      />
    </div>
  );
}

/** The weather behind the risk: the past week and the coming one. */
export default function WeatherCharts({ district }: { district: string }) {
  const { t } = useTranslation("forecast");
  const query = useStoredWeather(district);
  if (query.isPending) return <Skeleton lines={5} />;
  if (query.isError) return <ErrorNotice error={query.error} onRetry={() => query.refetch()} />;
  if (!query.data.days.length) return <Notice>{t("weather.empty")}</Notice>;
  return (
    <>
      <OldData about={query.data} />
      <Charts days={query.data.days} />
      <Origin about={{ ...query.data, preview: false }} />
    </>
  );
}
