import { useTranslation } from "react-i18next";
import { EmptyState, PageShell } from "../../components/ui";

export default function Community() {
  const { t } = useTranslation("community");
  return (
    <PageShell title={t("title")} intro={t("intro")}>
      <EmptyState title={t("soonTitle")}>
        <p>{t("soonBody")}</p>
      </EmptyState>
    </PageShell>
  );
}
