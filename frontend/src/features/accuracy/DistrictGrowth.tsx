import { useTranslation } from "react-i18next";
import DayChart from "../../components/charts/DayChart";
import { ErrorNotice, Notice, Skeleton } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { useGrowth } from "./useAccuracy";

const MIN_FIELDS = 10; // for the sentence while the answer is on its way

/** Mean greenness of one crop in a district, or that there are too few fields for an average. */
export default function DistrictGrowth({ district, place, crop }: { district: string; place: string; crop: string }) {
  const { t } = useTranslation(["forecast", "common"]);
  const format = useFormat();
  const query = useGrowth(district, crop);
  const growth = query.data;
  const all = growth?.weeks ?? [];
  // Weeks before the first average say nothing. A gap in between stays a gap.
  const weeks = all.slice(Math.max(0, all.findIndex(({ greenness }) => greenness !== null)));
  const known = weeks.filter(({ greenness }) => greenness !== null);
  const first = known[0];
  const last = known[known.length - 1];
  const number = (value: number) => format.number(value, 2);
  return (
    <>
      <h2 id="growth-title">{t("growth.title", { crop: t(`common:crops.${crop}`), place })}</h2>
      <p className="lead-text">{t("growth.intro", { min: growth?.minFields ?? MIN_FIELDS })}</p>
      {query.isPending && <Skeleton lines={5} />}
      {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
      {growth && !last && <Notice>{t("growth.none")}</Notice>}
      {growth && last && (
        <>
          <DayChart
            title={t("growth.chart")}
            sentence={t(first === last ? "growth.saysOne" : "growth.says", {
              first: number(first.greenness!),
              from: format.day(first.from),
              last: number(last.greenness!),
              to: format.day(last.from),
            })}
            unit={t("growth.unit")}
            dates={weeks.map(({ from }) => from)}
            series={[{ key: "greenness", label: t("growth.chart"), values: weeks.map(({ greenness }) => greenness) }]}
            words={{ day: t("growth.week"), missing: t("missing") }}
            formatValue={number}
            formatTick={number}
            formatDate={format.day}
          />
          <p className="source">
            {t("growth.updated", { day: format.day(weeks[weeks.length - 1].to) })} {t("source")}{" "}
            <a href={growth.source.url} target="_blank" rel="noreferrer">
              <bdi>{growth.source.name}</bdi>
            </a>
          </p>
        </>
      )}
    </>
  );
}
