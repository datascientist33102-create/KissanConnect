import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { Card, EmptyState, ErrorNotice, PageHeader, Section, Skeleton } from "../../components/ui";
import AlertCard from "../../features/alerts/AlertCard";
import PushSwitch from "../../features/alerts/PushSwitch";
import { useAlerts, useMarkRead } from "../../features/alerts/useAlerts";
import { useFields } from "../../features/fields/useFields";
import { ReportForm, ReportList } from "../../features/pests/Reports";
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
        <Link className="button button-soft" to="/farm">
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

function MyReports() {
  const { t } = useTranslation("alerts");
  const query = useFields();
  const fields = query.data;
  return (
    <Card id="report">
      <h2>{t("report.title")}</h2>
      <p className="lead-text">{t("report.intro")}</p>
      {query.isPending && <Skeleton lines={4} />}
      {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
      {fields?.length === 0 && (
        <>
          <p>{t("report.needsField")}</p>
          <Link className="button button-primary" to="/farm/new">
            {t("report.addField")}
          </Link>
        </>
      )}
      {fields && fields.length > 0 && (
        <>
          <ReportForm fields={fields} />
          <ReportList fields={fields} />
        </>
      )}
    </Card>
  );
}

export default function Alerts() {
  const { t } = useTranslation("alerts");
  const { status, user } = useAuth();
  return (
    <>
      <div className="wrap alerts-page">
        <PageHeader title={t("title")} intro={t("intro")} />
        <div className="columns">
          <section className="alerts-mine" aria-labelledby="my-alerts-title">
            <h2 id="my-alerts-title">{t("mine")}</h2>
            {status === "loading" && <Skeleton lines={4} />}
            {status === "ready" && !user && (
              <p>
                {t("signedOut")} <Link to="/sign-in?next=/alerts">{t("signIn")}</Link>
              </p>
            )}
            {user && <MyAlerts />}
            <div>
              <a className="button button-soft" href="#risk-map-title">
                {t("toMap")}
              </a>
            </div>
            {user && <PushSwitch />}
          </section>
          {user && <MyReports />}
        </div>
      </div>
      <Section>
        <RiskMap />
      </Section>
    </>
  );
}
