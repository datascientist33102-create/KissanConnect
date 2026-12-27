import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { PageShell, PhotoFigure } from "../../components/ui";

/** Opens later. Until then the page only says what is planned. */
export default function Community() {
  const { t } = useTranslation("community");
  return (
    <PageShell title={t("title")} intro={t("intro")}>
      <div className="columns">
        <div className="form">
          <h2>{t("soonTitle")}</h2>
          <p className="lead-text">{t("soonBody")}</p>
          <h3 id="planned">{t("plannedTitle")}</h3>
          <ul className="plain-list" aria-labelledby="planned">
            {["share", "expert", "ask"].map((name) => (
              <li key={name}>{t(`planned.${name}`)}</li>
            ))}
          </ul>
          <div className="actions">
            <Link className="button button-primary" to="/alerts">
              {t("report")}
            </Link>
          </div>
        </div>
        <PhotoFigure name="rice" alt="" ratio={1.4} />
      </div>
    </PageShell>
  );
}
