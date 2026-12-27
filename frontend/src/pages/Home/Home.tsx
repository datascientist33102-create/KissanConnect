import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Compare, photo, PhotoFigure, Section, type PhotoName } from "../../components/ui";
import { useFormat } from "../../lib/format";
import "./Home.css";

const doors: { name: string; to: string; picture: PhotoName }[] = [
  { name: "farm", to: "/farm", picture: "ears" },
  { name: "cotton", to: "/cotton", picture: "cotton" },
  { name: "survey", to: "/survey", picture: "sat-dec" },
  { name: "weather", to: "/weather", picture: "sunrise" },
  { name: "mandi", to: "/mandi", picture: "rice" },
  { name: "calculator", to: "/calculator", picture: "green" },
  { name: "alerts", to: "/alerts", picture: "hero" },
];
const BEFORE = "2026-10-31";
const AFTER = "2026-12-15";

/** Real satellite pictures of the same land. Drag to see the crop come up. */
function Growth() {
  const { t } = useTranslation("home");
  const format = useFormat();
  const dates = { before: format.day(BEFORE), after: format.day(AFTER) };
  const picture = (name: PhotoName, date: string) => ({
    ...photo(name),
    label: date,
    alt: t("growth.alt", { date }),
  });
  return (
    <Section quiet>
      <div className="home-growth">
        <figure className="photo">
          <Compare
            before={picture("sat-oct", dates.before)}
            after={picture("sat-dec", dates.after)}
            label={t("growth.slider", dates)}
          />
          <figcaption>{t("growth.caption", dates)}</figcaption>
        </figure>
        <div>
          <h2>{t("growth.title")}</h2>
          <p className="lead-text">{t("growth.text")}</p>
          <Link className="button button-primary" to="/farm">
            {t("growth.action")}
          </Link>
        </div>
      </div>
    </Section>
  );
}

export default function Home() {
  const { t } = useTranslation("home");
  return (
    <>
      <section className="hero">
        <img {...photo("hero")} sizes="100vw" alt={t("heroAlt")} fetchPriority="high" />
        <div className="wrap">
          <div className="hero-panel">
            <h1>{t("title")}</h1>
            <p className="lead-text">{t("intro")}</p>
            <div className="actions">
              <Link className="button button-primary" to="/farm/new">
                {t("addField")}
              </Link>
              <Link className="button button-soft" to="/forecast">
                {t("seeForecast")}
              </Link>
            </div>
          </div>
        </div>
      </section>
      <Section>
        <h2>{t("doorsTitle")}</h2>
        <ul className="doors">
          {doors.map(({ name, to, picture }) => (
            <li key={name}>
              <Link to={to}>
                <PhotoFigure name={picture} alt="" sizes="(max-width: 860px) 50vw, 300px" />
                <h3>{t(`doors.${name}.title`)}</h3>
                <p>{t(`doors.${name}.text`)}</p>
              </Link>
            </li>
          ))}
        </ul>
        <Link className="button button-soft" to="/advisor">
          {t("advisor")}
        </Link>
        <p className="source">
          <Trans t={t} i18nKey="coverage" components={{ a: <Link to="/about" /> }} />
        </p>
      </Section>
      <Growth />
    </>
  );
}
