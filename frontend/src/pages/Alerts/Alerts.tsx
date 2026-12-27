import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { EmptyState, ErrorNotice, PageShell, Skeleton } from "../../components/ui";
import AlertCard from "../../features/alerts/AlertCard";
import PushSwitch from "../../features/alerts/PushSwitch";
import { useAlerts, useMarkRead } from "../../features/alerts/useAlerts";
import RiskMap from "../../features/pests/RiskMap";
import "./Alerts.css";

function MyAlerts() {
  const { t } = useTranslation("alerts");
  const query = useAlerts();
  const { mutate: markRead } = useMarkRead();
  const hasNew = query.data?.some((alert) => !alert.read) ?? false;
  useEffect(() => {
    if (hasNew) markRead();
  }, [hasNew, markRead]);
  if (query.isPending) return <Skeleton lines={5} />;
  if (query.isError) return <ErrorNotice error={query.error} onRetry={() => query.refetch()} />;
  if (!query.data.length)
    return (
      <EmptyState title={t("emptyTitle")}>
        <p>{t("emptyBody")}</p>
        <Link className="button button-soft" to="/my-farm">
          {t("toFarm")}
        </Link>
      </EmptyState>
    );
  return (
    <div className="alert-list">
      {query.data.map((alert) => (
        <AlertCard key={alert.id} alert={alert} />
      ))}
    </div>
  );
}

export default function Alerts() {
  const { t } = useTranslation("alerts");
  const { user } = useAuth();
  return (
    <PageShell title={t("title")} intro={t("intro")}>
      <div className="alerts-page">
        <section aria-labelledby="my-alerts-title">
          <h2 id="my-alerts-title">{t("mine")}</h2>
          {user ? (
            <>
              <PushSwitch />
              <MyAlerts />
            </>
          ) : (
            <p>
              {t("signedOut")} <Link to="/sign-in?next=/alerts">{t("signIn")}</Link>
            </p>
          )}
        </section>
        <RiskMap />
      </div>
    </PageShell>
  );
}
