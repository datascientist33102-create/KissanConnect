import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Card, PageShell } from "../../components/ui";
import { Bars, Loaded, useStaffQuery } from "../../features/adminpanel/parts";
import { useLanguage } from "../../features/pests/usePests";
import type { ReviewOverview } from "../../features/review/types";

/** What is waiting, and which districts the reports of the last seven days came from. */
export default function Overview() {
  const { t } = useTranslation("expert");
  const language = useLanguage();
  const query = useStaffQuery<ReviewOverview>("expert", "/review");
  const waiting = query.data?.waiting;
  const title = !waiting
    ? t("tabs.overview")
    : waiting.farmerReports > 0
      ? t("overview.waiting", { count: waiting.farmerReports })
      : t("overview.nothing");
  return (
    <PageShell
      title={title}
      intro={t("overview.intro")}
      actions={
        Boolean(waiting?.farmerReports) && (
          <Link className="button button-primary" to="/panel/expert/reports">
            {t("overview.start")}
          </Link>
        )
      }
    >
      <Loaded query={query}>
        {({ waiting: open, reportsByDistrict }) => (
          <div className="columns staff">
            <ul className="plain-list">
              {[
                { to: "figures", name: t("overview.figures"), state: t("overview.rows", { count: open.weeklyRows }) },
                { to: "rules", name: t("overview.rules"), state: t("overview.values", { count: open.ruleValues }) },
                { to: "visits", name: t("overview.visits"), state: t("overview.noVisits") },
              ].map(({ to, name, state }) => (
                <li key={to} className="staff-line">
                  <div>
                    <strong>{name}</strong>
                    <span className="staff-note">{state}</span>
                  </div>
                  <Link className="button button-soft" to={`/panel/expert/${to}`} aria-label={t("overview.openPage", { name })}>
                    {t("overview.open")}
                  </Link>
                </li>
              ))}
            </ul>
            <Card>
              <h2>{t("overview.places")}</h2>
              <p className="staff-note">{t("overview.placesNote")}</p>
              {reportsByDistrict.length === 0 ? (
                <p className="staff-part">{t("overview.noPlaces")}</p>
              ) : (
                <Bars
                  rows={reportsByDistrict.map(({ districtId, name, reports }) => ({
                    key: districtId,
                    name: name[language],
                    value: reports,
                  }))}
                />
              )}
            </Card>
          </div>
        )}
      </Loaded>
    </PageShell>
  );
}
