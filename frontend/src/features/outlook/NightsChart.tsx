import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import ScatterChart from "../../components/charts/ScatterChart";
import { ErrorNotice, Notice, Skeleton, Table } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { useLanguage } from "../pests/usePests";
import { OldData, Origin } from "./Origin";
import { useNights, type NightPlace } from "./usePublicOutlook";
import { useWords } from "./words";

type Known = NightPlace & { nightC: number; nightHumidity: number };
const isKnown = (place: NightPlace): place is Known => place.nightC !== null && place.nightHumidity !== null;

/** Cool and damp nights: one dot per main place, and every district in the table. */
export default function NightsChart({ district }: { district: string }) {
  const { t } = useTranslation(["forecast", "common"]);
  const format = useFormat();
  const words = useWords();
  const language = useLanguage();
  const query = useNights();
  const [chosen, setChosen] = useState<string>();
  const main = useMemo(() => query.data?.places.filter((place) => place.main) ?? [], [query.data]);
  const known = useMemo(() => main.filter(isKnown), [main]);
  const dots = useMemo(
    () => known.map(({ id, name, nightC, nightHumidity }) => ({ id, name: name[language], x: nightC, y: nightHumidity })),
    [known, language],
  );
  const shown = [chosen, district].map((id) => known.find((place) => place.id === id)).find(Boolean) ?? known[0];
  const nights = query.data;

  let sentence = "";
  if (known.length) {
    const cool = known.reduce((best, place) => (place.nightC < best.nightC ? place : best));
    const damp = known.reduce((best, place) => (place.nightHumidity > best.nightHumidity ? place : best));
    const values = {
      cool: cool.name[language],
      temperature: words.degrees(cool.nightC),
      damp: damp.name[language],
      humidity: words.percent(damp.nightHumidity),
    };
    sentence = cool.id === damp.id ? t("nights.saysBoth", values) : t("nights.says", values);
  }

  return (
    <div className="nights">
      <div>
        <h2 id="nights-title">{t("nights.title")}</h2>
        <p className="lead-text">{t("nights.intro")}</p>
        {sentence && <p className="nights-says">{sentence}</p>}
        {known.length > 0 && known.length < main.length && (
          <p className="nights-says">{t("nights.missing", { n: main.length - known.length, total: main.length })}</p>
        )}
        {nights && nights.places.length > 0 && (
          <>
            <Origin about={{ ...nights, preview: false }} />
            <details className="more">
              <summary>{t("nights.table")}</summary>
              <Table
                caption={t("nights.table")}
                hideCaption
                columns={[
                  { key: "name", label: t("district"), cell: (place) => place.name[language] },
                  { key: "province", label: t("table.province"), cell: (place) => t(`common:provinces.${place.province}`) },
                  {
                    key: "c",
                    label: t("nights.temperatureShort"),
                    numeric: true,
                    cell: (place) => (place.nightC === null ? t("missing") : words.degrees(place.nightC)),
                  },
                  {
                    key: "h",
                    label: t("nights.humidityShort"),
                    numeric: true,
                    cell: (place) => (place.nightHumidity === null ? t("missing") : words.percent(place.nightHumidity)),
                  },
                ]}
                rows={nights.places}
                rowKey={(place) => place.id}
              />
            </details>
          </>
        )}
      </div>
      <div>
        {query.isPending && <Skeleton lines={6} />}
        {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
        {nights && <OldData about={nights} />}
        {nights && !known.length && <Notice>{t("nights.empty")}</Notice>}
        {nights && shown && (
          <>
            <p className="nights-value" aria-live="polite">
              {t("nights.value", {
                place: shown.name[language],
                temperature: words.degrees(shown.nightC),
                humidity: words.percent(shown.nightHumidity),
              })}
            </p>
            <p className="lead-text">{t("nights.week", { from: format.day(nights.from), to: format.day(nights.to) })}</p>
            <ScatterChart
              label={`${t("nights.title")} ${sentence}`}
              dots={dots}
              active={shown.id}
              onActive={setChosen}
              xLabel={t("nights.temperature")}
              yLabel={t("nights.humidity")}
              formatTick={(value) => format.number(value, 1)}
            />
          </>
        )}
      </div>
    </div>
  );
}
