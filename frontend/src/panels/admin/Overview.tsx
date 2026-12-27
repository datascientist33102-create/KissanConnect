import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Card, Notice, PageShell } from "../../components/ui";
import { JobName, JobState, LastSuccess } from "../../features/adminpanel/JobState";
import { Bars, Loaded, useCode, useStaffQuery } from "../../features/adminpanel/parts";
import type { AdminOverview } from "../../features/adminpanel/types";
import { useLanguage } from "../../features/pests/usePests";
import { useFormat } from "../../lib/format";

/** The main numbers and the state of each job. The title says the one thing that needs attention. */
export default function Overview() {
  const { t } = useTranslation(["admin", "common"]);
  const code = useCode("admin");
  const format = useFormat();
  const language = useLanguage();
  const query = useStaffQuery<AdminOverview>("admin", "/admin/overview");

  function title() {
    if (!query.data) return t("tabs.overview");
    const { attention, jobs } = query.data;
    if (attention.length === 1) return t("overview.oneJob", { job: code("jobs.names", attention[0]) });
    if (attention.length > 1) return t("overview.someJobs", { number: attention.length });
    return t(jobs.some(({ state }) => state === "never_run") ? "overview.notAllRun" : "overview.allGood");
  }

  return (
    <PageShell title={title()} intro={t("overview.intro")}>
      <Loaded query={query}>
        {(data) => (
          <div className="staff">
            {data.alertsPause.paused && (
              <Notice kind="warning">
                {t("alerts.off")} <Link to="/panel/admin/alerts">{t("overview.toAlerts")}</Link>
              </Notice>
            )}
            <dl className="staff-numbers">
              {(
                [
                  ["farmers", data.farmers],
                  ["fields", data.fields],
                  ["alertsThisWeek", data.alertsThisWeek],
                  ["farmerReports", data.waiting.farmerReports],
                  ["weeklyRows", data.waiting.weeklyRows],
                ] as const
              ).map(([name, value]) => (
                <div key={name}>
                  <dt>{t(`overview.${name}`)}</dt>
                  <dd className="big-number">{format.number(value)}</dd>
                </div>
              ))}
            </dl>
            <div className="columns">
              <Card>
                <h2>{t("overview.byProvince")}</h2>
                {data.alertsByProvince.length === 0 ? (
                  <p>{t("overview.noAlerts")}</p>
                ) : (
                  <>
                    <Bars
                      rows={data.alertsByProvince.map(({ province, alerts }) => ({
                        key: province,
                        name: t(`common:provinces.${province}`, { defaultValue: province }),
                        value: alerts,
                      }))}
                    />
                    <details>
                      <summary>{t("overview.byDistrict")}</summary>
                      <Bars
                        rows={data.alertsByDistrict.map(({ districtId, name, alerts }) => ({
                          key: districtId,
                          name: name[language],
                          value: alerts,
                        }))}
                      />
                    </details>
                  </>
                )}
                <h2 className="staff-part">{t("overview.rules")}</h2>
                <p>
                  {t("overview.rulesState", {
                    confirmed: data.rules.confirmed,
                    total: data.rules.total,
                    change: data.rules.needsChange,
                    waiting: data.rules.waiting,
                  })}
                </p>
              </Card>
              <section>
                <h2>{t("tabs.jobs")}</h2>
                <ul className="plain-list">
                  {data.jobs.map((job) => (
                    <li key={job.name} className="staff-line">
                      <div>
                        <JobName name={job.name} />
                      </div>
                      <div>
                        <JobState job={job} />
                        <span className="staff-note">
                          <LastSuccess job={job} />
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
                <p>
                  <Link className="link-button" to="/panel/admin/jobs">
                    {t("overview.toJobs")}
                  </Link>
                </p>
              </section>
            </div>
          </div>
        )}
      </Loaded>
    </PageShell>
  );
}
