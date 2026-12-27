import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ErrorNotice, PageShell, PhotoFigure, Skeleton } from "../../components/ui";
import { useDistricts, type SupportLevel } from "../../lib/district";
import "./About.css";

const SOURCES: { name: string; href?: string }[] = [
  { name: "weather", href: "https://open-meteo.com/" },
  { name: "satellite", href: "https://dataspace.copernicus.eu/" },
  { name: "districts", href: "https://data.humdata.org/dataset/cod-ab-pak" },
  { name: "towns", href: "https://www.geonames.org/" },
  { name: "calendars", href: "https://cropcalendar.apps.fao.org/" },
  { name: "mandi", href: "https://amis.pk/" },
  { name: "maps", href: "https://www.openstreetmap.org/copyright" },
  { name: "ai" },
  { name: "photos" },
];
const LEVELS: SupportLevel[] = ["full", "preview", "basic"];

/** What works in how many districts, counted from the list that the server uses. */
function Coverage() {
  const { t } = useTranslation("about");
  const { list, error, retry } = useDistricts();
  const levels = LEVELS.map((level) => ({
    level,
    count: list.filter((district) => district.supportLevel === level).length,
  })).filter(({ count }) => count > 0);
  return (
    <section className="about-part">
      <h2>{t("coverage.title")}</h2>
      {error && <ErrorNotice error={error} onRetry={retry} />}
      {!error && list.length === 0 && <Skeleton />}
      {levels.length > 0 && (
        <>
          <p className="lead-text">{t("coverage.body", { total: list.length })}</p>
          <ul className="plain-list">
            {levels.map(({ level, count }) => (
              <li key={level}>{t(`coverage.${level}`, { value: count })}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export default function About() {
  const { t } = useTranslation("about");
  return (
    <PageShell title={t("title")} intro={t("intro")}>
      <PhotoFigure name="sunrise" alt="" ratio={2.95} sizes="(max-width: 1200px) 100vw, 1200px" eager />
      <div className="about-columns">
        {["now", "next", "limits"].map((name) => (
          <section key={name}>
            <h2>{t(`${name}.title`)}</h2>
            <p className="lead-text">{t(`${name}.body`)}</p>
          </section>
        ))}
      </div>
      <p className="about-accuracy">
        <Link className="button button-soft" to="/accuracy">
          {t("accuracy")}
        </Link>
      </p>
      <div className="columns">
        <Coverage />
        <section className="about-part">
          <h2>{t("sources.title")}</h2>
          <ul className="plain-list">
            {SOURCES.map(({ name, href }) => (
              <li key={name}>
                {t(`sources.${name}`)}{" "}
                {href && (
                  <a href={href} target="_blank" rel="noreferrer">
                    <bdi>{new URL(href).hostname}</bdi>
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </PageShell>
  );
}
