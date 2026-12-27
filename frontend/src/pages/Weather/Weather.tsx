import { LocateFixed } from "lucide-react";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import DistrictOptions from "../../components/DistrictOptions";
import { Button, ErrorNotice, Field, Notice, PageHeader, PhotoFigure, Section, Skeleton } from "../../components/ui";
import {
  saveDistrict,
  savedDistrict,
  useDistricts,
  useForecast,
  type Forecast,
  type ForecastDay,
  type Place,
} from "../../lib/district";
import { useFormat } from "../../lib/format";
import { skyOf } from "../../lib/sky";
import { farmHints } from "./hints";
import "./Weather.css";

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());

function Day({ day }: { day: ForecastDay }) {
  const { t } = useTranslation("weather");
  const format = useFormat();
  const degrees = (value: number | null) => <bdi dir="ltr">{value === null ? "–" : `${format.number(value)}°`}</bdi>;
  return (
    <li>
      <div>
        <strong>{day.date === today() ? t("today") : format.weekday(day.date)}</strong>
        <small>{format.day(day.date)}</small>
      </div>
      <p className="week-high">
        <span className="visually-hidden">{t("high")} </span>
        {degrees(day.maxC)}
      </p>
      <div className="week-more">
        <span>
          {t("low")} {degrees(day.minC)}
        </span>
        <span>{t(`sky.${skyOf(day.code)}`)}</span>
        <span>
          {t("rainChance")} <bdi dir="ltr">{day.rainChance === null ? "–" : `${day.rainChance}%`}</bdi>
        </span>
        <span>
          {t("rainAmount")} {day.rainMm === null ? "–" : t("mm", { value: format.number(day.rainMm, 1) })}
        </span>
        <span>
          {t("wind")} {day.windKmh === null ? "–" : t("kmh", { value: format.number(day.windKmh) })}
        </span>
      </div>
    </li>
  );
}

function FieldWork({ forecast }: { forecast: Forecast }) {
  const { t } = useTranslation("weather");
  const format = useFormat();
  const hints = farmHints(forecast.days);
  return (
    <Section quiet>
      <div className="columns weather-work">
        <div>
          <h2>{t("hintsTitle")}</h2>
          <ul className="plain-list">
            {hints.map((hint) => (
              <li key={hint.key}>
                {t(`hints.${hint.key}`, {
                  day: hint.day && format.weekday(hint.day),
                  value: hint.value !== undefined && format.number(hint.value),
                })}
              </li>
            ))}
          </ul>
          <p className="source">
            <Trans
              t={t}
              i18nKey="source"
              values={{ name: forecast.source.name, time: format.dateTime(forecast.fetchedAt) }}
              components={{ a: <a href={forecast.source.url} target="_blank" rel="noreferrer" /> }}
            />
          </p>
        </div>
        <PhotoFigure name="sunrise" alt="" ratio={2} />
      </div>
    </Section>
  );
}

export default function Weather() {
  const { t } = useTranslation("weather");
  const { nameOf, error: listError, retry } = useDistricts();
  const [place, setPlace] = useState<Place>({ district: savedDistrict() });
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const forecast = useForecast(place);
  const districtId = "district" in place ? place.district : "";
  const name = districtId ? nameOf(districtId) : t("myLocation");

  function choose(id: string) {
    saveDistrict(id);
    setLocationError("");
    setPlace({ district: id });
  }

  function locate() {
    setLocationError("");
    if (!navigator.geolocation) {
      setLocationError(t("locationFailed"));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        const lat = Math.round(coords.latitude * 10) / 10;
        const lon = Math.round(coords.longitude * 10) / 10;
        if (lat < 23.5 || lat > 37.2 || lon < 60.8 || lon > 77.9) setLocationError(t("outside"));
        else setPlace({ lat, lon });
      },
      () => {
        setLocating(false);
        setLocationError(t("locationFailed"));
      },
      { timeout: 10_000, maximumAge: 600_000 },
    );
  }

  return (
    <>
      <Section>
        <PageHeader title={t("title")} intro={t("intro")} />
        <div className="weather-place">
          <Field label={t("district")}>
            {(id) => (
              <select id={id} value={districtId} onChange={(event) => choose(event.target.value)}>
                {/* The place in use when the list below does not hold it. */}
                {!nameOf(districtId) && (
                  <option value={districtId} disabled>
                    {districtId ? t("choose") : t("myLocation")}
                  </option>
                )}
                <DistrictOptions />
              </select>
            )}
          </Field>
          <Button look="soft" onClick={locate} busy={locating}>
            <LocateFixed size={20} aria-hidden="true" />
            {t(locating ? "locating" : "useLocation")}
          </Button>
        </div>
        <p className="source">{t("locationHint")}</p>
        {locationError && <Notice kind="warning">{locationError}</Notice>}
        {listError && !forecast.isError && <ErrorNotice error={listError} onRetry={retry} />}
        {forecast.isPending && <Skeleton lines={7} />}
        {forecast.isError && <ErrorNotice error={forecast.error} onRetry={() => forecast.refetch()} />}
        {forecast.data?.stale && <Notice kind="warning">{t("stale")}</Notice>}
        {forecast.data?.days.length === 0 && <Notice>{t("empty")}</Notice>}
        {forecast.data && (
          <>
            <h2 className="visually-hidden">{name || t("title")}</h2>
            <ol className="week">
              {forecast.data.days.map((day) => (
                <Day key={day.date} day={day} />
              ))}
            </ol>
          </>
        )}
      </Section>
      {forecast.data && forecast.data.days.length > 0 && <FieldWork forecast={forecast.data} />}
    </>
  );
}
