import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { EmptyState, PageShell } from "./ui";

type Props = { title: string; text: "forecast" | "cotton" | "survey" | "panel" };

/** The honest page behind an address whose content does not work yet. */
export default function BeingBuilt({ title, text }: Props) {
  const { t } = useTranslation();
  return (
    <PageShell title={title}>
      <EmptyState title={t("building.title")}>
        <p>{t(`building.${text}`)}</p>
        <p>{t("building.body")}</p>
        {text !== "panel" && (
          <Link className="button button-primary" to="/">
            {t("building.home")}
          </Link>
        )}
      </EmptyState>
    </PageShell>
  );
}
