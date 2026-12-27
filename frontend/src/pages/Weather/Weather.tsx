import { Droplets, LocateFixed, Umbrella, Wind } from "lucide-react";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Button, Card, ErrorNotice, Field, Notice, PageShell, Skeleton } from "../../components/ui";
import {
  saveDistrict,
  savedDistrict,
  useDistricts,
  useForecast,
  type Forecast,
  type Place,
} from "../../lib/district";
import { useFormat } from "../../lib/format";
import { skyOf } from "../../lib/sky";
import { farmHints } from "./hints";
import "./Weather.css";

function ForecastView({ forecast, name }: { forecast: Forecast; name: string }) {
  const { t } = useTranslation("weather");
  const format = useFormat();
  const highs = forecast.days.map((day) => day.maxC ?? 0);
  const lows = forecast.days.map((day) => day.minC ?? 0);
  const floor = Math.min(...lows);
  const span = Math.max(1, Math.max(...highs) - floor);

  return (
    <>
      {forecast.stale && <Notice kind="warning">{t("stale")}</Notice>}
      <h2>{name}</h2>
      <ol className="forecast">
        {forecast.days.map((day, index) => {
          const { key, Icon } = skyOf(day.code);
          const start = (((day.minC ?? floor) - floor) / span) * 100;
          const end = 100 - (((day.maxC ?? floor) - floor) / span) * 100;
          return (
            <li key={day.date}>
              <div className="forecast-day">
                <strong>{index === 0 ? t("today") : format.weekday(day.date)}</strong>
                <span>{format.day(day.date)}</span>
              </div>
              <div className="forecast-sky">
                <Icon size={26} aria-hidden="true" />
                {t(`sky.${key}`)}
              </div>
              <div className="forecast-temp" dir="ltr">
                <span aria-label={t("low")}>{day.minC === null ? "–" : `${Math.round(day.minC)}°`}</span>
                <span className="forecast-range" aria-hidden="true">
                  <span style={{ insetInlineStart: `${start}%`, insetInlineEnd: `${end}%` }} />
                </span>
                <strong aria-label={t("high")}>{day.maxC === null ? "–" : `${Math.round(day.maxC)}°`}</strong>
              </div>
              <dl>
                <div>
                  <dt>
                    <Umbrella size={18} aria-hidden="true" /> {t("rainChance")}
                  </dt>
                  <dd>{day.rainChance === null ? "–" : `${day.rainChance}%`}</dd>
                </div>
                <div>
                  <dt>
                    <Droplets size={18} aria-hidden="true" /> {t("rainAmount")}
                  </dt>
                  <dd>{day.rainMm === null ? "–" : t("mm", { value: format.number(day.rainMm, 1) })}</dd>
                </div>
                <div>
                  <dt>
                    <Wind size={18} aria-hidden="true" /> {t("wind")}
                  </dt>
                  <dd>{day.windKmh === null ? "–" : t("kmh", { value: format.number(day.windKmh) })}</dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ol>
      <Card className="hints">
        <h2>{t("hintsTitle")}</h2>
        <ul>
          {farmHints(forecast.days).map((hint) => (
            <li key={hint.key}>
              {t(`hints.${hint.key}`, {
                day: hint.day && format.weekday(hint.day),
                value: hint.value !== undefined && format.number(hint.value),
              })}
            </li>
          ))}
        </ul>
      </Card>
      <p className="source">
        <Trans
          t={t}
          i18nKey="source"
          values={{ name: forecast.source.name, time: format.dateTime(forecast.fetchedAt) }}
          components={{ a: <a href={forecast.source.url} target="_blank" rel="noreferrer" /> }}
        />
      </p>
    </>
  );
}

export default function Weather() {
  const { t } = useTranslation("weather");
  const { list, nameOf } = useDistricts();
  const [place, setPlace] = useState<Place>({ district: savedDistrict() });
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const forecast = useForecast(place);
  const districtId = "district" in place ? place.district : "";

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
    <PageShell title={t("title")} intro={t("intro")}>
      <div className="toolbar">
        <Field label={t("district")}>
          {(id) => (
            <select id={id} value={districtId} onChange={(event) => choose(event.target.value)}>
              {!districtId && <option value="">{t("myLocation")}</option>}
              {list.map((district) => (
                <option key={district.id} value={district.id}>
                  {district.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Button look="soft" onClick={locate} busy={locating}>
          <LocateFixed size={20} aria-hidden="true" />
          {t(locating ? "locating" : "useLocation")}
        </Button>
      </div>
      <p className="weather-privacy">{t("locationHint")}</p>
      {locationError && <Notice kind="warning">{locationError}</Notice>}
      {forecast.isPending && <Skeleton lines={7} />}
      {forecast.isError && <ErrorNotice error={forecast.error} onRetry={() => forecast.refetch()} />}
      {forecast.data && (
        <ForecastView forecast={forecast.data} name={districtId ? nameOf(districtId) : t("myLocation")} />
      )}
    </PageShell>
  );
}
