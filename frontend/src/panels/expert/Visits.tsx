import { useTranslation } from "react-i18next";
import { EmptyState, PageShell } from "../../components/ui";

/** No partner visits fields yet, so there is nothing to accept. The page says so plainly. */
export default function Visits() {
  const { t } = useTranslation("expert");
  return (
    <PageShell title={t("visits.title")} intro={t("visits.intro")}>
      <EmptyState title={t("visits.none")}>
        <p>{t("visits.noneBody")}</p>
      </EmptyState>
    </PageShell>
  );
}
