import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { PageShell } from "../../components/ui";
import Conversation from "../../features/advisor/Conversation";

export default function Advisor() {
  const { t } = useTranslation("advisor");
  const { status, user } = useAuth();
  return (
    <PageShell title={t("title")} intro={t("intro")}>
      <Conversation />
      {status === "ready" && !user && (
        <p className="source">
          <Trans t={t} i18nKey="guestNote" components={{ a: <Link to="/sign-in?next=/advisor" /> }} />
        </p>
      )}
    </PageShell>
  );
}
