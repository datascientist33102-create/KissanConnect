import { lazy, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import DistrictOptions from "../../components/DistrictOptions";
import { Button, Card, ErrorNotice, Field, Later, LevelChip, More, Notice, PageHeader, Section, Skeleton, Table } from "../../components/ui";
import Answer from "../../features/outlook/Answer";
import DayStrip from "../../features/outlook/DayStrip";
import DistrictMap, { MapKey } from "../../features/outlook/DistrictMap";
import { OldData, Origin } from "../../features/outlook/Origin";
import {
  useDistrictOutlook,
  useOutlines,
  useRiskByDistrict,
  type DistrictValue,
  type RiskByDistrict,
} from "../../features/outlook/usePublicOutlook";
import { peakOf } from "../../features/outlook/week";
import { useWords } from "../../features/outlook/words";
import { LiveWatch } from "../../features/satellite/live";
import { CROPS } from "../../features/fields/useFields";
import { useCatalog, useLanguage } from "../../features/pests/usePests";
import { saveDistrict, savedDistrict, useDistricts } from "../../lib/district";
import { useFormat } from "../../lib/format";
import "./Forecast.css";

// Below the first screen: fetched when the reader comes near.
const RiskWeek = lazy(() => import("../../features/outlook/RiskWeek"));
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
  const watch = known.filter((item) => item.level === "watch").length;
  return t(serious ? "map.says" : watch ? "map.saysWatch" : "map.saysLow", {
    day: words.day(map.day),
    n: serious || watch,
    known: known.length,
    place: nameOf(highest.id) || highest.id,
    score: highest.score,
    level: t(`common:levels.${highest.level}`),
  });
}

function AllDistricts({ list, values }: { list: ReturnType<typeof useDistricts>["list"]; values: Map<string, DistrictValue> }) {
  const { t } = useTranslation(["forecast", "common"]);
  const scoreOf = (id: string) => values.get(id)?.score ?? -1;
  return (
    <More className="more" summary={t("map.table")}>
      <Table
        caption={t("map.table")}
        hideCaption
        columns={[
          {
            key: "name",
            label: t("district"),
            cell: (item) => (
              <>
                {item.name} <small>{t(`common:provinces.${item.province}`)}</small>
              </>
            ),
          },
          {
            key: "risk",
            label: t("table.risk"),
            cell: (item) => {
              const value = values.get(item.id);
              return value?.level ? <LevelChip level={value.level} /> : t(`short.${value?.reason ?? "not_ready"}`);
            },
          },
          { key: "score", label: t("table.score"), numeric: true, cell: (item) => values.get(item.id)?.score ?? "–" },
        ]}
        rows={[...list].sort((a, b) => scoreOf(b.id) - scoreOf(a.id))}
        rowKey={(item) => item.id}
      />
    </More>
  );
}

/** In the place of the map for a crop without rules: what is missing, and what works already. */
function NoRules({ crop }: { crop: string }) {
  const { t } = useTranslation(["forecast", "common"]);
  return (
    <Card className="no-rules">
      <h2>{t("noRules.title", { crop: t(`common:crops.${crop}`) })}</h2>
      <p>{t("noRules.missing")}</p>
      <p>{t("noRules.works")}</p>
      <ul className="plain-list">
        {crop === "cotton" && (
          <li>
            <Link to="/cotton">{t("toCotton")}</Link>
          </li>
        )}
        <li>
          <Link to="/weather">{t("noRules.weather")}</Link>
        </li>
        <li>
          <Link to="/alerts">{t("noRules.report")}</Link>
        </li>
        <li>
          <Link to="/advisor">{t("noRules.advisor")}</Link>
        </li>
      </ul>
    </Card>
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
  const covered = new Set(catalog.data?.pests.map((item) => item.crop));
  const noRules = Boolean(catalog.data) && pests.length === 0;
  const outlook = useDistrictOutlook(district, crop);
  const week = outlook.data?.pests ?? [];
  // The page opens with the pest that matters most here. After that the reader decides.
  const peak = peakOf(week).peak?.item.pest.id;
  const waitForPeak = outlook.isPending && !chosenPest;
  const pest = waitForPeak ? undefined : (pests.find(({ id }) => id === (chosenPest ?? peak)) ?? pests[0]);
  const first = useRiskByDistrict(pest?.id);
  const days = first.data?.days ?? [];
  const day = days.find((date) => date === chosenDay) ?? days[0];
  const map = useRiskByDistrict(pest?.id, day === days[0] ? undefined : day);
  const outlines = useOutlines();
  const waiting = map.isPlaceholderData;
  const values = useMemo(() => new Map(map.data?.districts.map((item) => [item.id, item])), [map.data]);
  const sentence = useMapSentence(waiting ? undefined : map.data, nameOf);
  const here = values.get(district);
  const place = nameOf(district) || t("district");

  const pestName = pest?.name[language];
  const title = pestName ? t("title", { pest: pestName }) : t("titleAny");
  const mapError = catalog.error ?? map.error;

  function chooseDistrict(id: string) {
    saveDistrict(id);
    setDistrict(id);
    setChosenPest(pest?.id); // the map must not change to another pest under the reader's hand
  }

  return (
    <div className="forecast-page">
      <Section>
        <div className="forecast-top">
          <PageHeader title={title} intro={t("intro")} />

          <div className="forecast-side forecast-answer">
            <div className="form-grid">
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
              <Field label={t("crop")}>
                {(id) => (
                  <select id={id} value={crop} onChange={(event) => setCrop(event.target.value)}>
                    {CROPS.filter((item) => item !== "other").map((item) => (
                      <option key={item} value={item}>
                        {t(!catalog.data || covered.has(item) ? "cropWith" : "cropWithout", { crop: t(`common:crops.${item}`) })}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
            {listError && <ErrorNotice error={listError} onRetry={retry} />}
            {!noRules && outlook.isPending && <Skeleton lines={3} />}
            {!noRules && outlook.isError && <ErrorNotice error={outlook.error} onRetry={() => outlook.refetch()} />}
            {!noRules && outlook.data && <Answer outlook={outlook.data} place={place} />}
            {pests.length > 1 && (
              <div className="actions" role="group" aria-label={t("alerts:map.choose")}>
                {pests.map(({ id, name }) => (
                  <Button key={id} look="soft" aria-pressed={id === pest?.id} onClick={() => setChosenPest(id)}>
                    {name[language]}
                  </Button>
                ))}
              </div>
            )}
            {first.data && !days.length && <Notice>{t("map.notYet")}</Notice>}
            {day && (
              <div>
                <DayStrip
                  dates={days}
                  days={week.find((item) => item.pest.id === pest?.id)?.days ?? []}
                  picked={day}
                  onPick={setChosenDay}
                />
                {map.data && !waiting && (
                  <p className="forecast-here with-score" aria-live="polite">
                    <strong>{t("here", { place, day: words.day(day) })}</strong>{" "}
                    <span className={`level level-${here?.level ?? "none"}`}>{words.level(here)}</span>{" "}
                    {here && here.score !== null && <span>{t("score", { score: format.number(here.score) })}</span>}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="forecast-map">
            {noRules && <NoRules crop={crop} />}
            {mapError && (
              <ErrorNotice error={mapError} onRetry={() => void (catalog.error ? catalog : map).refetch()} />
            )}
            {outlines.isError && <ErrorNotice error={outlines.error} onRetry={() => outlines.refetch()} />}
            {!mapError && !noRules && !outlines.isError && !(map.data && outlines.data) && (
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
          </div>

          <div className="forecast-side forecast-more">
            {map.data && !waiting && (
              <>
                <MapKey districts={map.data.districts} />
                <p className="map-says">{sentence}</p>
                <AllDistricts list={list} values={values} />
              </>
            )}
            {map.data && (
              <div>
                <Origin about={map.data} />
                {outlines.data && (
                  <p className="source">
                    {t("map.outlines")}{" "}
                    <a href={outlines.data.source.url} target="_blank" rel="noreferrer">
                      {outlines.data.source.name}
                    </a>{" "}
                    ({outlines.data.source.licence})
                  </p>
                )}
              </div>
            )}
            <div className="actions">
              <Link className="button button-primary" to="/farm/new">
                {t("addField")}
              </Link>
              {!noRules && (
                <Link className="button button-soft" to="/weather">
                  {t("toWeather")}
                </Link>
              )}
            </div>
          </div>
        </div>
      </Section>

      {!noRules && (
        <Section aria-labelledby="week-title">
          <h2 id="week-title">{pestName ? t("week.title", { pest: pestName, place }) : t("week.titleAny", { place })}</h2>
          <Later height="28rem">
            <RiskWeek district={district} crop={crop} pest={pest?.id} day={day} onDay={setChosenDay} />
          </Later>
          <div className="actions">
            <Link className="button button-soft" to="/accuracy">
              {t("toAccuracy")}
            </Link>
          </div>
        </Section>
      )}

      <Section quiet aria-labelledby="live-title">
        <Later height="34rem">
          <LiveWatch district={district} place={place} />
        </Later>
      </Section>

      <Section aria-labelledby="behind-title">
        <h2 id="behind-title">{t(noRules ? "weather.titleOnly" : "weather.title", { place })}</h2>
        <p className="lead-text">{t("weather.intro")}</p>
        <Later height="36rem">
          <WeatherCharts district={district} />
        </Later>
      </Section>

      {/* Its words are about yellow rust, so it stands only beside that disease. */}
      {pest?.id.endsWith("yellow_rust") && (
        <Section quiet aria-labelledby="nights-title">
          <Later height="30rem">
            <NightsChart district={district} />
          </Later>
        </Section>
      )}

      <Section aria-labelledby="growth-title">
        <Later height="12rem">
          <DistrictGrowth district={district} place={place} crop={crop} />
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
