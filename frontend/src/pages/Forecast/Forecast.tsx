import { lazy, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import DistrictOptions from "../../components/DistrictOptions";
import { Button, ErrorNotice, Field, Later, More, Notice, PageHeader, Section, Skeleton, Table } from "../../components/ui";
import DistrictMap, { MapKey } from "../../features/outlook/DistrictMap";
import { OldData, Origin } from "../../features/outlook/Origin";
import RiskWeek from "../../features/outlook/RiskWeek";
import {
  useOutlines,
  useRiskByDistrict,
  type DistrictValue,
  type RiskByDistrict,
} from "../../features/outlook/usePublicOutlook";
import { useWords } from "../../features/outlook/words";
import { CROPS } from "../../features/fields/useFields";
import { useCatalog, useLanguage } from "../../features/pests/usePests";
import { saveDistrict, savedDistrict, useDistricts } from "../../lib/district";
import { useFormat } from "../../lib/format";
import "./Forecast.css";

// Below the first screen: fetched when the reader comes near.
const WeatherCharts = lazy(() => import("../../features/outlook/WeatherCharts"));
const NightsChart = lazy(() => import("../../features/outlook/NightsChart"));
const DistrictGrowth = lazy(() => import("../../features/accuracy/DistrictGrowth"));
const OfficialAlerts = lazy(() => import("../../features/outlook/OfficialAlerts"));

const SERIOUS = ["warning", "alert"];

/** What the map says on this day, worked out from its values. */
function useMapSentence(map: RiskByDistrict | undefined, nameOf: (id: string) => string) {
  const { t } = useTranslation(["forecast", "common"]);
  const words = useWords();
  if (!map) return "";
  const known = map.districts.filter((item) => item.score !== null);
  if (!known.length) return t("map.nothing", { day: words.day(map.day) });
  const highest = known.reduce((best, item) => (item.score! > best.score! ? item : best));
  const serious = known.filter((item) => SERIOUS.includes(item.level!)).length;
  const values = {
    day: words.day(map.day),
    n: serious,
    known: known.length,
    place: nameOf(highest.id) || highest.id,
    score: highest.score,
    level: t(`common:levels.${highest.level}`),
  };
  return t(serious ? "map.says" : "map.saysQuiet", values);
}

function AllDistricts({ list, values }: { list: ReturnType<typeof useDistricts>["list"]; values: Map<string, DistrictValue> }) {
  const { t } = useTranslation(["forecast", "common"]);
  const words = useWords();
  return (
    <More className="more" summary={t("map.table")}>
      <Table
        caption={t("map.table")}
        hideCaption
        columns={[
          { key: "name", label: t("district"), cell: (item) => item.name },
          { key: "province", label: t("table.province"), cell: (item) => t(`common:provinces.${item.province}`) },
          { key: "risk", label: t("table.risk"), cell: (item) => words.level(values.get(item.id)) },
          { key: "score", label: t("table.score"), numeric: true, cell: (item) => values.get(item.id)?.score ?? "–" },
        ]}
        rows={list}
        rowKey={(item) => item.id}
      />
    </More>
  );
}

export default function Forecast() {
  const { t } = useTranslation(["forecast", "common", "alerts"]);
  const format = useFormat();
  const words = useWords();
  const language = useLanguage();
  const { list, nameOf, error: listError, retry } = useDistricts();
  const [district, setDistrict] = useState(savedDistrict);
  const [crop, setCrop] = useState("wheat");
  const [chosenPest, setChosenPest] = useState<string>();
  const [chosenDay, setChosenDay] = useState<string>();

  const catalog = useCatalog();
  const pests = catalog.data?.pests.filter((item) => item.crop === crop) ?? [];
  const pest = pests.find(({ id }) => id === chosenPest) ?? pests[0];
  const first = useRiskByDistrict(pest?.id);
  const days = first.data?.days ?? [];
  const day = days.find((date) => date === chosenDay) ?? days[0];
  const map = useRiskByDistrict(pest?.id, day === days[0] ? undefined : day);
  const outlines = useOutlines();
  const waiting = map.isPlaceholderData;
  const values = useMemo(() => new Map(map.data?.districts.map((item) => [item.id, item])), [map.data]);
  const sentence = useMapSentence(waiting ? undefined : map.data, nameOf);
  const here = values.get(district);

  const pestName = pest?.name[language];
  const title = pestName ? t("title", { pest: pestName }) : t("titleAny");
  const mapError = catalog.error ?? map.error;

  function chooseDistrict(id: string) {
    saveDistrict(id);
    setDistrict(id);
  }

  return (
    <div className="forecast-page">
      <Section>
        <PageHeader title={title} intro={t("intro")} />
        <div className="forecast-top">
          <div className="forecast-map">
            {catalog.data && !pest && <Notice>{t("week.why.crop_not_covered")}</Notice>}
            {mapError && (
              <ErrorNotice error={mapError} onRetry={() => void (catalog.error ? catalog : map).refetch()} />
            )}
            {outlines.isError && <ErrorNotice error={outlines.error} onRetry={() => outlines.refetch()} />}
            {!mapError && !outlines.isError && (catalog.isPending || (pest && !(map.data && outlines.data))) && (
              <div className="map-space">
                <Skeleton lines={8} />
              </div>
            )}
            {map.data && <OldData about={map.data} />}
            {map.data && outlines.data && (
              <DistrictMap
                shapes={outlines.data.features}
                values={values}
                label={t("map.label", { pest: pestName })}
                nameOf={nameOf}
                selected={district}
                onSelect={chooseDistrict}
                waiting={waiting}
              />
            )}
            {map.data && <Origin about={map.data} />}
            {map.data && outlines.data && (
              <p className="source">
                {t("map.outlines")}{" "}
                <a href={outlines.data.source.url} target="_blank" rel="noreferrer">
                  {outlines.data.source.name}
                </a>{" "}
                ({outlines.data.source.licence})
              </p>
            )}
          </div>

          <div className="forecast-side">
            {(map.data ? map.data.preview : !mapError) && <Notice kind="warning">{t("alerts:preview")}</Notice>}
            <div className="form-grid">
              <Field label={t("crop")}>
                {(id) => (
                  <select id={id} value={crop} onChange={(event) => setCrop(event.target.value)}>
                    {CROPS.filter((item) => item !== "other").map((item) => (
                      <option key={item} value={item}>
                        {t(`common:crops.${item}`)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label={t("district")}>
                {(id) => (
                  <select id={id} value={district} onChange={(event) => chooseDistrict(event.target.value)}>
                    {!nameOf(district) && (
                      <option value={district} disabled>
                        {t("choose")}
                      </option>
                    )}
                    <DistrictOptions />
                  </select>
                )}
              </Field>
            </div>
            {listError && <ErrorNotice error={listError} onRetry={retry} />}
            {pests.length > 1 && (
              <div className="actions" role="group" aria-label={t("alerts:map.choose")}>
                {pests.map(({ id, name }) => (
                  <Button key={id} look="soft" aria-pressed={id === pest.id} onClick={() => setChosenPest(id)}>
                    {name[language]}
                  </Button>
                ))}
              </div>
            )}
            {first.data && !days.length && <Notice>{t("map.notYet")}</Notice>}
            {day && (
              <Field label={t("day", { day: words.day(day) })}>
                {(id) => (
                  <input
                    id={id}
                    type="range"
                    min={0}
                    max={days.length - 1}
                    value={days.indexOf(day)}
                    aria-valuetext={words.day(day)}
                    onChange={(event) => setChosenDay(days[Number(event.target.value)])}
                  />
                )}
              </Field>
            )}
            {map.data && !waiting && (
              <>
                <p className="forecast-here" aria-live="polite">
                  <strong>{nameOf(district)}</strong>{" "}
                  <span className={`level level-${here?.level ?? "none"}`}>{words.level(here)}</span>{" "}
                  {here && here.score !== null && t("score", { score: format.number(here.score) })}
                </p>
                <p>{sentence}</p>
                <MapKey districts={map.data.districts} />
                <AllDistricts list={list} values={values} />
              </>
            )}
            <div className="actions">
              <Link className="button button-primary" to="/farm/new">
                {t("addField")}
              </Link>
              <Link className="button button-soft" to={crop === "cotton" ? "/cotton" : "/weather"}>
                {t(crop === "cotton" ? "toCotton" : "toWeather")}
              </Link>
            </div>
          </div>
        </div>
      </Section>

      <Section aria-labelledby="week-title">
        <h2 id="week-title">
          {pestName ? t("week.title", { pest: pestName, place: nameOf(district) }) : t("week.titleAny", { place: nameOf(district) })}
        </h2>
        <RiskWeek district={district} crop={crop} pest={pest?.id} day={day} onDay={setChosenDay} />
        <div className="actions">
          <Link className="button button-soft" to="/accuracy">
            {t("toAccuracy")}
          </Link>
        </div>
      </Section>

      <Section aria-labelledby="behind-title">
        <h2 id="behind-title">{t("weather.title", { place: nameOf(district) })}</h2>
        <p className="lead-text">{t("weather.intro")}</p>
        <Later height="36rem">
          <WeatherCharts district={district} />
        </Later>
      </Section>

      <Section quiet aria-labelledby="nights-title">
        <Later height="30rem">
          <NightsChart district={district} />
        </Later>
      </Section>

      <Section aria-labelledby="growth-title">
        <Later height="12rem">
          <DistrictGrowth district={district} place={nameOf(district)} crop={crop} />
        </Later>
      </Section>

      <Section quiet aria-labelledby="official-title">
        <Later height="8rem">
          <OfficialAlerts province={list.find(({ id }) => id === district)?.province} />
        </Later>
      </Section>
    </div>
  );
}
