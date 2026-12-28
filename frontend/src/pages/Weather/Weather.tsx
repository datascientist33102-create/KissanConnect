import { LocateFixed } from "lucide-react";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import DistrictOptions from "../../components/DistrictOptions";
import LocationHelp from "../../components/LocationHelp";
import { Button, ErrorNotice, Field, Notice, PageHeader, PhotoFigure, Section, Skeleton, TextField } from "../../components/ui";
import { readCorner } from "../../features/map/geometry";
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
import { nearest, useLocate } from "../../lib/location";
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

/** For everybody whose device cannot find its position. */
function TypedPlace({ onPlace }: { onPlace: (lat: number, lon: number) => void }) {
  const { t } = useTranslation(["weather", "farm"]);
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [wrong, setWrong] = useState(false);
  const props = { dir: "ltr", inputMode: "decimal", autoComplete: "off" } as const;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const corner = readCorner(latitude, longitude);
        setWrong(!corner);
        if (corner) onPlace(corner[1], corner[0]);
      }}
    >
      <p className="source">{t("farm:typed.example")}</p>
      <div className="weather-place">
        <TextField
          {...props}
          label={t("farm:typed.latitude")}
          error={wrong ? t("farm:typed.wrong") : undefined}
          value={latitude}
          onChange={(event) => setLatitude(event.target.value)}
        />
        <TextField
          {...props}
          label={t("farm:typed.longitude")}
          value={longitude}
          onChange={(event) => setLongitude(event.target.value)}
        />
        <Button type="submit" look="soft">
          {t("typedShow")}
        </Button>
      </div>
    </form>
  );
}

/** About 11 km: enough for a forecast, too coarse to show whose farm it is. */
const rounded = (degrees: number) => Math.round(degrees * 10) / 10;

export default function Weather() {
  const { t } = useTranslation("weather");
  const { list, nameOf, error: listError, retry } = useDistricts();
  const [place, setPlace] = useState<Place>({ district: savedDistrict() });
  const [typed, setTyped] = useState(false);
  const location = useLocate();
  const forecast = useForecast(place);
  const districtId = "district" in place ? place.district : "";
  const near = "lat" in place ? nearest(list, place.lat, place.lon)?.name : undefined;
  const own = typed
    ? t(near ? "typedPlace" : "typedAny", { place: near })
    : t(near ? "myLocationNear" : "myLocation", { place: near });
  const title = near ? t("headingNear", { place: near }) : t("heading", { place: nameOf(districtId) || own });

  function choose(id: string) {
    location.cancel();
    saveDistrict(id);
    setPlace({ district: id });
  }

  function show(lat: number, lon: number, byHand: boolean) {
    setTyped(byHand);
    setPlace({ lat: rounded(lat), lon: rounded(lon) });
  }

  async function locate() {
    const position = await location.find();
    if (position) show(position.lat, position.lon, false);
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
                    {districtId ? t("choose") : own}
                  </option>
                )}
                <DistrictOptions />
              </select>
            )}
          </Field>
          <Button look="soft" onClick={() => void locate()} busy={location.busy}>
            <LocateFixed size={20} aria-hidden="true" />
            {t(location.busy ? "locating" : "useLocation")}
          </Button>
        </div>
        <p className="source">{t("locationHint")}</p>
        <LocationHelp of={location} instead={t("instead")} />
        {/* It opens by itself after a problem, because then it is needed. */}
        <details className="weather-typed" key={location.problem ? "needed" : "optional"} open={Boolean(location.problem)}>
          <summary>{t("typed")}</summary>
          <TypedPlace
            onPlace={(lat, lon) => {
              location.cancel();
              show(lat, lon, true);
            }}
          />
        </details>
        {listError && !forecast.isError && <ErrorNotice error={listError} onRetry={retry} />}
        {/* It names the place at once, also while its forecast is on the way. */}
        <h2 className="weather-title" aria-live="polite">
          {title}
        </h2>
        {forecast.isPending && <Skeleton lines={7} />}
        {forecast.isError && <ErrorNotice error={forecast.error} onRetry={() => forecast.refetch()} />}
        {forecast.data?.stale && <Notice kind="warning">{t("stale")}</Notice>}
        {forecast.data?.days.length === 0 && <Notice>{t("empty")}</Notice>}
        {forecast.data && (
          <ol className="week">
            {forecast.data.days.map((day) => (
              <Day key={day.date} day={day} />
            ))}
          </ol>
        )}
      </Section>
      {forecast.data && forecast.data.days.length > 0 && <FieldWork forecast={forecast.data} />}
    </>
  );
}
