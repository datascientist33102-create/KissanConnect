import { lazy, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../app/auth";
import DistrictOptions from "../../components/DistrictOptions";
import { Button, ErrorNotice, Field, Later, Notice, PageHeader, PhotoFigure, Section, Skeleton, TextField } from "../../components/ui";
import HeatView from "../../features/cotton/HeatView";
import OpenValues from "../../features/cotton/OpenValues";
import {
  useDistrictHeat,
  useFieldHeat,
  useTrapCounts,
  type DistrictHeat,
  type FieldHeat,
  type Heat,
  type HeatReason,
  type Start,
} from "../../features/cotton/useCotton";
import { currentSeason, useFields, type Field as SavedField } from "../../features/fields/useFields";
import { useLanguage } from "../../features/pests/usePests";
import { saveDistrict, savedDistrict, useDistricts } from "../../lib/district";
import { useFormat } from "../../lib/format";
import "./Cotton.css";

// Below the first screen: fetched when the reader comes near.
const SavedCounts = lazy(() => import("../../features/cotton/SavedCounts"));
const TrapCheck = lazy(() => import("../../features/cotton/TrapCheck"));

const SIGNS = ["rose", "holes", "across"];
const DISTRICT = "district";

/** The same day one year later, if the server allows it. */
function nextSeason({ usualSowing, sowingBounds }: DistrictHeat) {
  if (!usualSowing) return undefined;
  const date = `${Number(usualSowing.date.slice(0, 4)) + 1}${usualSowing.date.slice(4)}`;
  return date <= sowingBounds.to ? date : undefined;
}

/** Whether the crop stands now, and what the chart shows if it does not. */
function SeasonNote({ heat, field, onSowing }: { heat: DistrictHeat | FieldHeat; field?: SavedField; onSowing: (date: string) => void }) {
  const { t } = useTranslation("cotton");
  const format = useFormat();
  const { now, days, sowingDate } = heat;
  if (!days.length || !sowingDate) return null;
  if (!now || now.date < sowingDate) return <Notice>{t("season.ahead")}</Notice>;
  if (!now.seasonOver) return null;
  const end = format.date(now.date);
  if (field)
    return (
      <Notice>
        {t("season.fieldOver", { date: end })} <Link to={`/farm/${field.id}`}>{t("season.newSeason")}</Link>
      </Notice>
    );
  const { usualSowing } = heat as DistrictHeat;
  const latest = !usualSowing || sowingDate.slice(0, 4) >= usualSowing.date.slice(0, 4);
  const next = latest && nextSeason(heat as DistrictHeat);
  return (
    <Notice>
      {t(latest ? "season.over" : "season.earlier", { date: end })}{" "}
      {next && (
        <button type="button" className="link-button" onClick={() => onSowing(next)}>
          {t("season.next")}
        </button>
      )}
    </Notice>
  );
}

function StartChoice({ value, onChange }: { value: Start; onChange: (start: Start) => void }) {
  const { t } = useTranslation("cotton");
  return (
    <div>
      <div className="actions" role="group" aria-label={t("start.label")}>
        {(["sowing", "january"] as const).map((start) => (
          <Button key={start} look="soft" aria-pressed={value === start} onClick={() => onChange(start)}>
            {t(`start.${start}`)}
          </Button>
        ))}
      </div>
      {value === "january" && <p className="source">{t("start.note")}</p>}
    </div>
  );
}

/** Why there is no curve. It is never shown as zero or low. */
function Reason({ reason, field }: { reason: HeatReason; field?: SavedField }) {
  const { t } = useTranslation("cotton");
  const text = reason === "not_ready" ? (field ? "field_not_ready" : "district_not_ready") : reason;
  return (
    <Notice>
      {t(`reason.${text}`)}{" "}
      {field && reason === "no_sowing_date" && <Link to={`/farm/${field.id}/edit`}>{t("addSowing")}</Link>}
      {field && reason === "season_over" && <Link to={`/farm/${field.id}`}>{t("season.newSeason")}</Link>}
    </Notice>
  );
}

export default function Cotton() {
  const { t } = useTranslation(["cotton", "common"]);
  const format = useFormat();
  const language = useLanguage();
  const [query] = useSearchParams();
  const { user } = useAuth();
  const { nameOf, error: listError, retry } = useDistricts();
  const fields = useFields();
  const cotton = fields.data?.filter((item) => currentSeason(item).crop === "cotton") ?? [];

  const [source, setSource] = useState(query.get("field") ?? undefined);
  const [district, setDistrict] = useState(savedDistrict);
  const [sowing, setSowing] = useState<string>();
  const [typedDate, setTypedDate] = useState<string>();
  const [start, setStart] = useState<Start>();
  const [countIn, setCountIn] = useState<string>();

  // Until something is chosen, the own field comes first.
  const field = source === DISTRICT ? undefined : (cotton.find(({ id }) => id === source) ?? cotton[0]);
  const waitsForFields = Boolean(user) && fields.isPending && source !== DISTRICT;
  const ofDistrict = useDistrictHeat({ district, sowing, start }, !waitsForFields && !field);
  const ofField = useFieldHeat(field?.id, start);
  const answer = field ? ofField : ofDistrict;
  const heat: DistrictHeat | FieldHeat | undefined = answer.data;
  const place = field ? undefined : ofDistrict.data;

  const countField = cotton.find(({ id }) => id === countIn) ?? field ?? cotton[0];
  const counts = useTrapCounts(countField?.id);
  const limits = counts.data?.limits ?? ofDistrict.data?.limits;
  const inWords = heat?.values.find(({ id }) => id === "warning_limits")?.used[language];

  function chooseDistrict(id: string) {
    saveDistrict(id);
    setDistrict(id);
    setSource(DISTRICT);
    setTypedDate(undefined);
  }

  const bounds = place?.sowingBounds;
  const outside = (date: string) => Boolean(bounds && (date < bounds.from || date > bounds.to));
  // While a year is typed it starts as 0002, which is no mistake yet.
  const wrongDate = Boolean(typedDate && typedDate >= "1000" && outside(typedDate));

  function chooseSowing(date: string) {
    setTypedDate(date);
    if (!date || outside(date)) return; // the last curve stays
    setSowing(date);
    setSource(DISTRICT);
  }

  const name = field ? field.name : nameOf(district);
  const titleOf = ({ days, countedFrom }: Heat) =>
    t(countedFrom === "january" ? "chart.january" : "chart.sowing", {
      place: name,
      date: days.length ? format.date(days[0].date) : "",
    });

  const controls = (
    <>
      <div className="form-grid">
        {cotton.length > 0 && (
          <Field label={t("showFor")}>
            {(id) => (
              <select id={id} value={field?.id ?? DISTRICT} onChange={(event) => setSource(event.target.value)}>
                {cotton.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
                <option value={DISTRICT}>{t("anyDistrict")}</option>
              </select>
            )}
          </Field>
        )}
        {!field && (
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
        )}
        {place && place.reason !== "no_calendar" && (
          <TextField
            label={t("sowing")}
            type="date"
            min={place.sowingBounds.from}
            max={place.sowingBounds.to}
            value={typedDate ?? sowing ?? place.usualSowing?.date ?? ""}
            error={
              wrongDate
                ? t("sowingBounds", { from: format.date(place.sowingBounds.from), to: format.date(place.sowingBounds.to) })
                : undefined
            }
            onChange={(event) => chooseSowing(event.target.value)}
            onBlur={() => !typedDate && setTypedDate(undefined)}
          />
        )}
      </div>
      {!field && listError && <ErrorNotice error={listError} onRetry={retry} />}
      {field && heat?.sowingDate && (
        <p>
          {t("sownOn", { date: format.date(heat.sowingDate) })}{" "}
          <Link to={`/farm/${field.id}/edit`}>{t("changeSowing")}</Link>
        </p>
      )}
      {place?.usualSowing && (
        <p className="source">
          {t(place.usualSowing.status === "checked" ? "usual" : "usualUnchecked", { date: format.date(place.usualSowing.date) })}{" "}
          <a href={place.usualSowing.source.url} target="_blank" rel="noreferrer">
            {place.usualSowing.source.name}
          </a>
        </p>
      )}
      {heat && heat.days.length > 0 && <StartChoice value={start ?? heat.countedFrom} onChange={setStart} />}
      {heat && !answer.isPlaceholderData && <SeasonNote heat={heat} field={field} onSowing={chooseSowing} />}
    </>
  );

  let instead = <Skeleton lines={8} />;
  if (heat) instead = heat.reason ? <Reason reason={heat.reason} field={field} /> : <Notice>{t("reason.no_weather")}</Notice>;
  else if (answer.isError) instead = <ErrorNotice error={answer.error} onRetry={() => void answer.refetch()} />;

  return (
    <div className="cotton-page">
      <Section>
        <PageHeader title={t("title")} intro={t("intro")} />
        {heat ? <OpenValues heat={heat} /> : answer.isPending && <div className="values-space" />}
        <HeatView
          heat={heat}
          title={heat ? titleOf(heat) : ""}
          waiting={answer.isPlaceholderData}
          controls={controls}
          instead={instead}
        />
      </Section>

      <Section quiet aria-labelledby="count-title">
        <div className="columns">
          <div>
            {user && fields.isError && <ErrorNotice error={fields.error} onRetry={() => void fields.refetch()} />}
            <Later height="42rem">
              <TrapCheck
                fields={user && fields.data ? cotton : undefined}
                field={countField}
                onField={setCountIn}
                limits={limits}
                inWords={inWords}
              />
            </Later>
          </div>
          <div>
            <PhotoFigure name="cotton" alt="" ratio={1.6} />
            <h2 className="look-title">{t("look.title")}</h2>
            <ul className="plain-list">
              {SIGNS.map((sign) => (
                <li key={sign}>{t(`look.${sign}`)}</li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      {countField && (
        <Section aria-labelledby="saved-title">
          <Later height="14rem">
            <SavedCounts key={countField.id} field={countField} />
          </Later>
        </Section>
      )}
    </div>
  );
}
