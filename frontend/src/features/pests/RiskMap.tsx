import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorNotice, Field, LevelTag, Notice, Skeleton, type Level } from "../../components/ui";
import { savedDistrict } from "../../lib/district";
import { useFormat } from "../../lib/format";
import { drawDistricts, MAP_WIDTH } from "./outline";
import { useCatalog, useLanguage, useRiskMap, type DistrictRisk } from "./usePests";
import "./RiskMap.css";

const LEVELS: Level[] = ["low", "watch", "warning", "alert"];

function DistrictDetail({ item }: { item: DistrictRisk }) {
  const { t } = useTranslation("alerts");
  const language = useLanguage();
  const { name, level, favourableDays, weatherDays, officialReports } = item.properties;
  return (
    <div className="district-detail" aria-live="polite">
      <strong>{name[language]}</strong> <LevelTag level={level} />
      <p>{t("map.weather", { days: favourableDays, total: weatherDays })}</p>
      <p>{officialReports ? t("map.reports", { count: officialReports }) : t("map.noReports")}</p>
    </div>
  );
}

/** Risk per district. Public, so it holds no field and no farmer. */
export default function RiskMap() {
  const { t } = useTranslation("alerts");
  const format = useFormat();
  const language = useLanguage();
  const catalog = useCatalog();
  const [chosen, setChosen] = useState<string>();
  const [district, setDistrict] = useState(savedDistrict);
  const pest = chosen ?? catalog.data?.pests[0]?.id;
  const map = useRiskMap(pest);
  const drawing = useMemo(() => drawDistricts(map.data?.features ?? []), [map.data]);
  const error = catalog.error ?? map.error;
  const features = map.data?.features ?? [];
  const selected = features.find((item) => item.id === district) ?? features[0];
  const byName = [...features].sort((a, b) =>
    a.properties.name[language].localeCompare(b.properties.name[language], language),
  );

  return (
    <section className="risk-map" aria-labelledby="risk-map-title">
      <h2 id="risk-map-title">{t("map.title")}</h2>
      {error && <ErrorNotice error={error} onRetry={() => (catalog.error ? catalog : map).refetch()} />}
      <div className="risk-pests" role="group" aria-label={t("map.choose")}>
        {catalog.data?.pests.map((item) => (
          <button
            key={item.id}
            type="button"
            className="button button-soft"
            aria-pressed={item.id === pest}
            onClick={() => setChosen(item.id)}
          >
            {item.name[language]}
          </button>
        ))}
      </div>
      {!error && !map.data && <Skeleton lines={6} />}
      {map.data && !features.length && <Notice>{t("map.empty")}</Notice>}
      {map.data && selected && (
        <>
          {map.data.preview && <Notice kind="warning">{t("preview")}</Notice>}
          <div className="risk-columns">
            <svg
              viewBox={`-2 -2 ${MAP_WIDTH + 4} ${drawing.height + 4}`}
              role="img"
              aria-label={t("map.label", { pest: map.data.pest.name[language] })}
            >
              {drawing.paths.map(({ item, d }) => (
                <path
                  key={item.id}
                  d={d}
                  className={`risk-${item.properties.level}`}
                  onClick={() => setDistrict(item.id)}
                >
                  <title>{`${item.properties.name[language]}: ${t(`common:levels.${item.properties.level}`)}`}</title>
                </path>
              ))}
              {drawing.paths
                .filter(({ item }) => item.id === selected.id)
                .map(({ item, d }) => (
                  <path key={item.id} d={d} className="risk-selected" />
                ))}
            </svg>
            <div className="risk-side">
              <Field label={t("map.district")}>
                {(id) => (
                  <select id={id} value={selected.id} onChange={(event) => setDistrict(event.target.value)}>
                    {byName.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.properties.name[language]}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <DistrictDetail item={selected} />
              <p>{map.data.pest.signs[language]}</p>
              <ul className="risk-key">
                {LEVELS.map((level) => (
                  <li key={level}>
                    <span className={`risk-swatch risk-${level}`} aria-hidden="true" />
                    {t(`common:levels.${level}`)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <details>
            <summary>{t("map.table")}</summary>
            <div className="table-scroll" tabIndex={0} role="region" aria-label={t("map.table")}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t("map.district")}</th>
                    <th scope="col">{t("map.risk")}</th>
                    <th scope="col">{t("map.goodDays")}</th>
                  </tr>
                </thead>
                <tbody>
                  {features.map(({ id, properties }) => (
                    <tr key={id}>
                      <th scope="row">{properties.name[language]}</th>
                      <td>{t(`common:levels.${properties.level}`)}</td>
                      <td>
                        {properties.favourableDays}/{properties.weatherDays}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <p className="source">
            {t("map.how", { date: format.date(map.data.day!) })}{" "}
            <a href={map.data.source.url} target="_blank" rel="noreferrer">
              {map.data.source.name}
            </a>
          </p>
        </>
      )}
    </section>
  );
}
