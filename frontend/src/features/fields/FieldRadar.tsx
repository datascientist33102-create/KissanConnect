import { useTranslation } from "react-i18next";
import { ErrorNotice, Section, Skeleton } from "../../components/ui";
import { More } from "../../components/ui/Later";
import { useFormat } from "../../lib/format";
import RadarChart from "./RadarChart";
import { useRadar, type Radar } from "./useRadar";
import "./FieldRadar.css";

function Result({ radar }: { radar: Radar }) {
  const { t } = useTranslation("radar");
  const format = useFormat();
  const { state, reason, comparedFrom, comparedTo, lastRadarDate, lastClearDate, noClearImage } = radar;
  const dated = (day: string | null) => (day ? format.date(day) : "");
  const chart = lastRadarDate && <RadarChart orbits={radar.orbits} />;
  return (
    <>
      {noClearImage && <p>{t("noClearImage")}</p>}
      <p className={noClearImage ? "radar-result is-main" : "radar-result"}>
        {state === "not_enough_passes"
          ? t(`reason.${reason}`, { date: dated(lastRadarDate) })
          : t(`state.${state}`, { from: dated(comparedFrom), to: dated(comparedTo) })}
      </p>
      <p>
        {lastRadarDate && t("lastRadar", { date: dated(lastRadarDate) })}{" "}
        {lastClearDate ? t("lastClear", { date: dated(lastClearDate) }) : t("neverClear")}
      </p>
      {noClearImage ? chart : chart && <More summary={t("showChart")}>{chart}</More>}
      <p>{t("limits")}</p>
      <p className="health-credit">
        {t("source")}{" "}
        <a href={radar.source.url} dir="ltr" lang="en">
          {radar.source.name}
        </a>{" "}
        <span dir="ltr" lang="en">
          {radar.credit}.
        </span>
      </p>
    </>
  );
}

/** How the radar echo of the field changed. It says nothing about greenness, health or pests. */
export default function FieldRadar({ fieldId }: { fieldId: string }) {
  const { t } = useTranslation("radar");
  const query = useRadar(fieldId);
  return (
    <Section quiet={query.data?.noClearImage} aria-labelledby="radar-title">
      <div className="field-radar">
        <h2 id="radar-title">{t("title")}</h2>
        {query.isPending && <Skeleton lines={4} />}
        {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
        {query.data && <Result radar={query.data} />}
      </div>
    </Section>
  );
}
