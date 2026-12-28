import { LocateFixed } from "lucide-react";
import { lazy, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import DistrictOptions from "../../components/DistrictOptions";
import LocationHelp from "../../components/LocationHelp";
import { Button, Card, ErrorNotice, Field, Later, LevelChip, Notice, Section, Skeleton } from "../../components/ui";
import { saveDistrict, savedDistrict, useDistricts } from "../../lib/district";
import { nearest, useLocate } from "../../lib/location";
import Answer from "../outlook/Answer";
import { OldData, Origin } from "../outlook/Origin";
import { useDistrictOutlook, useRiskByDistrict } from "../outlook/usePublicOutlook";
import { weekOf } from "../outlook/week";
import { todayHere, useWords } from "../outlook/words";
import type { OutlookDay, PestOutlook } from "../pests/useOutlook";
import { useCatalog, useLanguage, type Pest } from "../pests/usePests";
import { LiveWatch } from "../satellite/live";
import { usePushKey } from "./usePush";
import "./alerts.css";

const OfficialAlerts = lazy(() => import("../outlook/OfficialAlerts"));
const HIGHEST_SHOWN = 5;

function Level({ day }: { day: OutlookDay | undefined }) {
  const { t } = useTranslation(["forecast", "alerts"]);
  if (!day?.level) return <>{t(day?.missing ? `short.${day.missing}` : "alerts:risk.unknown")}</>;
  return (
    <span className="with-score">
      <LevelChip level={day.level} /> <span>{t("score", { score: day.score })}</span>
    </span>
  );
}

/** One pest in one district: today, the highest day, why, and what to look for. */
function PestCard({ item }: { item: PestOutlook }) {
  const { t } = useTranslation(["forecast", "alerts", "common"]);
  const words = useWords();
  const language = useLanguage();
  const { highest, gaps } = weekOf(item.days);
  const facts = highest?.components;
  return (
    <article className="pest-watch">
      <h3>
        {item.pest.name[language]} <small>{t(`common:crops.${item.pest.crop}`)}</small>
      </h3>
      <dl>
        <div>
          <dt>{t("today")}</dt>
          <dd>
            <Level day={item.days.find(({ date }) => date === todayHere())} />
          </dd>
        </div>
        <div>
          <dt>{t("near.highest")}</dt>
          <dd>
            <Level day={highest ?? item.days[0]} />
            {highest && <span className="pest-watch-day">{words.day(highest.date)}</span>}
          </dd>
        </div>
      </dl>
      {highest?.level && facts && (
        <p>{t(facts.stage === 0 ? "alerts:risk.wrongStage" : `alerts:risk.do.${highest.level}`)}</p>
      )}
      {gaps > 0 && <p>{t("week.gaps", { n: gaps })}</p>}
      {facts && facts.stage > 0 && (
        <p className="source">
          {t("alerts:risk.weather", { days: facts.favourableDays, total: facts.weatherDays })}{" "}
          {facts.nearbyReports ? t("alerts:map.reports", { count: facts.nearbyReports }) : t("alerts:map.noReports")}{" "}
          {facts.heldAtWatch && t("alerts:risk.held")}
        </p>
      )}
      <h4>{t("near.look")}</h4>
      <p>{item.pest.signs[language]}</p>
    </article>
  );
}

/** All covered pests of one crop in the chosen district. */
function CropWatch({ crop, district, place }: { crop: string; district: string; place: string }) {
  const query = useDistrictOutlook(district, crop);
  if (query.isPending) return <Skeleton lines={5} />;
  if (query.isError) return <ErrorNotice error={query.error} onRetry={() => query.refetch()} />;
  const outlook = query.data;
  return (
    <div className="crop-watch">
      <OldData about={outlook} />
      <Answer outlook={outlook} place={place} />
      {outlook.pests.length > 0 && (
        <div className="pest-watches">
          {outlook.pests.map((item) => (
            <PestCard key={item.pest.id} item={item} />
          ))}
        </div>
      )}
      <Origin about={outlook} />
    </div>
  );
}

/** Where one pest is highest today. Districts at Low are not listed: they need no closer look. */
function Highest({ pest, nameOf }: { pest: Pest; nameOf: (id: string) => string }) {
  const { t } = useTranslation(["forecast", "alerts"]);
  const words = useWords();
  const language = useLanguage();
  const query = useRiskByDistrict(pest.id);
  const map = query.data;
  const known = map?.districts.filter((item) => item.score !== null) ?? [];
  const raised = known.filter((item) => item.level !== "low").sort((a, b) => b.score! - a.score!);
  return (
    <div>
      <h3>{pest.name[language]}</h3>
      {query.isPending && <Skeleton lines={4} />}
      {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
      {map && <OldData about={map} />}
      {map && !known.length && <p>{t("map.nothing", { day: words.day(map.day) })}</p>}
      {map && known.length > 0 && !raised.length && <p>{t("map.saysLow", { day: words.day(map.day), known: known.length })}</p>}
      {map && raised.length > 0 && (
        <>
          <p className="lead-text">{t("near.raised", { day: words.day(map.day), n: raised.length, known: known.length })}</p>
          <ol className="plain-list highest-list">
            {raised.slice(0, HIGHEST_SHOWN).map(({ id, level, score }) => (
              <li key={id}>
                <strong>{nameOf(id) || id}</strong> <LevelChip level={level!} /> <span>{t("score", { score })}</span>
              </li>
            ))}
          </ol>
        </>
      )}
      {map && <Origin about={map} />}
    </div>
  );
}

function Offer() {
  const { t } = useTranslation(["forecast", "alerts"]);
  const push = usePushKey();
  return (
    <Card className="alerts-offer">
      <h2>{t("offer.title")}</h2>
      <ul>
        <li>{t("offer.field")}</li>
        {/* Only promised while the server can send them. */}
        {push.data && <li>{t("offer.phone")}</li>}
        <li>{t("offer.photo")}</li>
      </ul>
      <div className="actions">
        <Link className="button button-primary" to="/sign-in?mode=register&next=/alerts">
          {t("offer.account")}
        </Link>
        <Link className="button button-soft" to="/farm/new">
          {t("offer.addField")}
        </Link>
      </div>
      <p>
        {t("offer.have")} <Link to="/sign-in?next=/alerts">{t("alerts:signIn")}</Link>
      </p>
    </Card>
  );
}

/** Free for every visitor: the risk in a district, from the same stored values as the map. */
export default function PublicAlerts({ signedIn }: { signedIn: boolean }) {
  const { t } = useTranslation(["forecast", "weather", "alerts"]);
  const { list, nameOf, error, retry } = useDistricts();
  const catalog = useCatalog();
  const [district, setDistrict] = useState(savedDistrict);
  const [found, setFound] = useState(false);
  const location = useLocate();
  const place = nameOf(district) || t("district");
  const pests = catalog.data?.pests ?? [];
  const crops = [...new Set(pests.map(({ crop }) => crop))];

  function choose(id: string) {
    location.cancel();
    setFound(false);
    saveDistrict(id);
    setDistrict(id);
  }

  async function locate() {
    const position = await location.find();
    const closest = position && nearest(list, position.lat, position.lon);
    if (!closest) return;
    choose(closest.id);
    setFound(true);
  }

  return (
    <>
      <Section quiet={signedIn} aria-labelledby="near-title">
        <div className={signedIn ? undefined : "alerts-public"}>
          <div>
            <h2 id="near-title">{t("near.title", { place })}</h2>
            <p className="lead-text">{t("near.intro")}</p>
            <div className="alerts-place">
              <Field label={t("district")}>
                {(id) => (
                  <select id={id} value={district} onChange={(event) => choose(event.target.value)}>
                    {!nameOf(district) && (
                      <option value={district} disabled>
                        {t("choose")}
                      </option>
                    )}
                    <DistrictOptions />
                  </select>
                )}
              </Field>
              <Button look="soft" busy={location.busy} disabled={!list.length} onClick={() => void locate()}>
                <LocateFixed size={20} aria-hidden="true" />
                {t(location.busy ? "weather:locating" : "weather:useLocation")}
              </Button>
            </div>
            <LocationHelp of={location} instead={t("near.instead")} />
            {found && <Notice kind="success">{t("near.found", { place })}</Notice>}
            {error && <ErrorNotice error={error} onRetry={retry} />}
            {catalog.isPending && <Skeleton lines={6} />}
            {catalog.isError && <ErrorNotice error={catalog.error} onRetry={() => catalog.refetch()} />}
            {crops.map((crop) => (
              <CropWatch key={crop} crop={crop} district={district} place={place} />
            ))}
            <div className="actions">
              <Link className="button button-soft" to="/forecast">
                {t("near.toMap")}
              </Link>
              <Link className="button button-soft" to="/cotton">
                {t("toCotton")}
              </Link>
            </div>
          </div>
          {!signedIn && <Offer />}
        </div>
      </Section>

      <Section aria-labelledby="live-title">
        <Later height="34rem">
          <LiveWatch district={district} place={place} />
        </Later>
      </Section>
      {pests.length > 0 && (
        <Section quiet={!signedIn} aria-labelledby="highest-title">
          <h2 id="highest-title">{t("near.where")}</h2>
          <div className="columns highest">
            {pests.map((pest) => (
              <Highest key={pest.id} pest={pest} nameOf={nameOf} />
            ))}
          </div>
        </Section>
      )}
      <Section quiet={signedIn} aria-labelledby="official-title">
        <Later height="8rem">
          <OfficialAlerts province={list.find(({ id }) => id === district)?.province} />
        </Later>
      </Section>
    </>
  );
}
