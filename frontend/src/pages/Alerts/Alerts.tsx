import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { PageHeader, Skeleton } from "../../components/ui";
import { loadWords } from "../../lib/i18n";
import "./Alerts.css";

const OwnAlerts = lazy(() => import("./OwnAlerts"));
// It speaks with the words of the forecast page, which come with it.
const PublicAlerts = lazy(async () => {
  const [part] = await Promise.all([import("../../features/alerts/PublicAlerts"), loadWords("forecast")]);
  return part;
});

/** The own alerts of a farmer first, then the risk by district, which is free for every visitor. */
export default function Alerts() {
  const { t } = useTranslation("alerts");
  const { status, user } = useAuth();
  const waiting = (
    <div className="wrap page">
      <Skeleton lines={6} />
    </div>
  );
  return (
    <div className="alerts-page">
      <div className="wrap">
        <PageHeader title={t("title")} intro={t("intro")} />
      </div>
      {status === "loading" && waiting}
      {status === "ready" && (
        <Suspense fallback={waiting}>
          {user && (
            <div className="wrap">
              <OwnAlerts />
            </div>
          )}
          <PublicAlerts signedIn={Boolean(user)} />
        </Suspense>
      )}
    </div>
  );
}
