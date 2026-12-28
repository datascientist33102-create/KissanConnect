import { LocateFixed } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Me, MeChanges } from "../../app/useMe";
import DistrictOptions from "../../components/DistrictOptions";
import LocationHelp from "../../components/LocationHelp";
import { Button, ErrorNotice, Field, TextField } from "../../components/ui";
import { CROPS } from "../../features/fields/useFields";
import { ApiError } from "../../lib/api";
import { useDistricts } from "../../lib/district";
import { useLocate } from "../../lib/location";
import "./DetailFields.css";

const NAMES = ["fullName", "phone", "district", "village", "primaryCrop", "landAcres", "lat", "lon"] as const;
/** As typed. A missing or empty value means: not given. */
export type DetailValues = Partial<Record<(typeof NAMES)[number], string>>;

export function valuesOf({ phone, profile }: Me): DetailValues {
  const { fullName, district, village, primaryCrop, landAcres, farmLocation } = profile;
  const known = { fullName, phone, district, village, primaryCrop, landAcres, ...farmLocation };
  return Object.fromEntries(Object.entries(known).map(([name, value]) => [name, String(value ?? "")]));
}

export function readValues(form: HTMLFormElement): DetailValues {
  const data = new FormData(form);
  return Object.fromEntries(NAMES.map((name) => [name, String(data.get(name) ?? "")]));
}

/** What the server expects. The browser has checked before that both coordinates are there, or none. */
export function changesOf({ lat, lon, landAcres, ...texts }: DetailValues): MeChanges {
  return {
    ...texts,
    landAcres: landAcres ? Number(landAcres) : null,
    farmLocation: lat && lon ? { lat: Number(lat), lon: Number(lon) } : null,
  };
}

const outside = (error: unknown) => error instanceof ApiError && error.code === "farm_outside_region";

/** Why saving failed. A place outside Pakistan is explained beside the coordinates instead. */
export function SaveError({ error }: { error: unknown }) {
  return error && !outside(error) ? <ErrorNotice error={error} /> : null;
}

type Props = {
  start: DetailValues;
  /** For a new account: the name and the district are needed. */
  required?: boolean;
  /** The refusal of the server, if there was one. */
  error?: unknown;
};

/** The facts about a farmer and the farm, for sign-up and for the account page. */
export default function DetailFields({ start, required, error }: Props) {
  const { t } = useTranslation(["account", "common"]);
  const { list, error: listError, retry } = useDistricts();
  const name = (key: string) => (required ? t("needed", { label: t(key) }) : t(key));
  return (
    <>
      <div className="form-grid">
        <TextField
          label={name("fullName")}
          name="fullName"
          autoComplete="name"
          maxLength={100}
          required={required}
          pattern={required ? ".*\\S.*" : undefined}
          defaultValue={start.fullName}
        />
        <TextField
          label={t("phone")}
          hint={t("phoneHint")}
          name="phone"
          type="tel"
          dir="ltr"
          autoComplete="tel"
          pattern="\+?[0-9 \-]{7,30}"
          defaultValue={start.phone}
        />
        <Field label={name("district")}>
          {(id) => (
            // The key redraws the select once the district list has loaded. If the list cannot be
            // had, nobody can choose, so then it must not hold up the rest.
            <select
              key={list.length}
              id={id}
              name="district"
              required={required && !listError}
              defaultValue={start.district}
            >
              <option value="">{t("districtNone")}</option>
              {/* Without this, saving before the list is here would empty the district. */}
              {start.district && !list.some(({ id: known }) => known === start.district) && (
                <option value={start.district}>{start.district}</option>
              )}
              <DistrictOptions />
            </select>
          )}
        </Field>
        <TextField label={t("village")} name="village" maxLength={100} defaultValue={start.village} />
        <TextField
          label={t("landAcres")}
          name="landAcres"
          type="number"
          inputMode="decimal"
          min={0}
          max={100000}
          step="0.01"
          defaultValue={start.landAcres}
        />
        <Field label={t("primaryCrop")}>
          {(id) => (
            <select id={id} name="primaryCrop" defaultValue={start.primaryCrop}>
              <option value="">{t("districtNone")}</option>
              {/* Older accounts could type any crop. It stays until they choose another. */}
              {start.primaryCrop && !CROPS.some((crop) => crop === start.primaryCrop) && (
                <option value={start.primaryCrop}>{start.primaryCrop}</option>
              )}
              {CROPS.map((crop) => (
                <option key={crop} value={crop}>
                  {t(`common:crops.${crop}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {listError && <ErrorNotice error={listError} onRetry={retry} />}
      <Place start={start} refused={outside(error)} />
    </>
  );
}

function Place({ start, refused }: { start: DetailValues; refused: boolean }) {
  const { t } = useTranslation("account");
  const locating = useLocate();
  const [lat, setLat] = useState(start.lat ?? "");
  const [lon, setLon] = useState(start.lon ?? "");
  const [accuracy, setAccuracy] = useState<number>();

  async function useMine() {
    setAccuracy(undefined);
    const position = await locating.find({ precise: true });
    if (!position) return;
    setLat(position.lat.toFixed(5));
    setLon(position.lon.toFixed(5));
    setAccuracy(Math.max(1, Math.round(position.accuracyM)));
  }
  const typed = (set: (value: string) => void) => (value: string) => {
    locating.cancel();
    setAccuracy(undefined);
    set(value);
  };

  return (
    <fieldset className="form farm-place">
      <legend>{t("place.title")}</legend>
      <p>{t("place.why")}</p>
      <div>
        <Button look="soft" busy={locating.busy} onClick={() => void useMine()}>
          <LocateFixed size={18} aria-hidden="true" />
          {t("place.use")}
        </Button>
      </div>
      <LocationHelp of={locating} instead={t("place.instead")} />
      {accuracy !== undefined && <p role="status">{t("place.found", { metres: accuracy })}</p>}
      <div className="form-grid">
        <Coordinate name="lat" example="30.66120" min={23.5} max={37.2} value={lat} other={lon} onType={typed(setLat)} />
        <Coordinate name="lon" example="73.10450" min={60.8} max={77.9} value={lon} other={lat} onType={typed(setLon)} />
      </div>
      {refused && (
        <p className="field-error" role="alert">
          {t("place.outside")}
        </p>
      )}
    </fieldset>
  );
}

type CoordinateProps = {
  name: "lat" | "lon";
  example: string;
  min: number;
  max: number;
  value: string;
  other: string;
  onType: (value: string) => void;
};

function Coordinate({ name, example, value, other, onType, ...limits }: CoordinateProps) {
  const { t } = useTranslation("account");
  return (
    <TextField
      {...limits}
      label={t(`place.${name}`)}
      hint={t("place.example", { example })}
      name={name}
      type="number"
      dir="ltr"
      inputMode="decimal"
      step="any"
      // One number alone is no place.
      required={other !== ""}
      value={value}
      onChange={(event) => onType(event.target.value)}
    />
  );
}
