import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { EmptyState } from "../../components/ui";

export default function NotFound() {
  const { t } = useTranslation();
  return (
    <section className="wrap page">
      <h1 className="visually-hidden">{t("titles.notFound")}</h1>
      <EmptyState title={t("notFound.title")}>
        <p>{t("notFound.body")}</p>
        <Link className="button button-primary" to="/">
          {t("notFound.home")}
        </Link>
      </EmptyState>
    </section>
  );
}
