import { useTranslation } from "react-i18next";
import { Button, Notice, PageShell, Table, type Column } from "../../components/ui";
import { JobName, JobState, LastSuccess } from "../../features/adminpanel/JobState";
import { Loaded, Refusal, useCode, useStaffAction, useStaffQuery } from "../../features/adminpanel/parts";
import type { Job } from "../../features/adminpanel/types";
import { useFormat } from "../../lib/format";

type Answer = { jobs: Job[] };
const needsHelp = ({ state }: Job) => state === "late" || state === "failing";
/** A requested job starts within about 20 seconds, so its result is looked up until it is there. */
const pollWhileBusy = (data?: Answer) => (data?.jobs.some((job) => job.running || job.requestedAt) ? 5_000 : false);

export default function Jobs() {
  const { t } = useTranslation("admin");
  const format = useFormat();
  const code = useCode("admin");
  const query = useStaffQuery<Answer>("admin", "/admin/jobs", { poll: pollWhileBusy });
  const columns: Column<Job>[] = [
    { key: "name", label: t("jobs.job"), cell: ({ name }) => <div><JobName name={name} /></div> },
    { key: "state", label: t("jobs.state"), cell: (job) => <JobState job={job} /> },
    { key: "success", label: t("jobs.success"), cell: (job) => <LastSuccess job={job} /> },
    {
      key: "failure",
      label: t("jobs.failure"),
      cell: ({ lastFailure, lastFailureAt }) =>
        lastFailureAt ? (
          <div>
            {format.dateTime(lastFailureAt)}
            {lastFailure && <span className="staff-note">{code("jobs.failures", lastFailure)}</span>}
          </div>
        ) : (
          t("jobs.noFailure")
        ),
    },
    { key: "due", label: t("jobs.due"), cell: ({ dueAt }) => (dueAt ? format.dateTime(dueAt) : t("jobs.unknown")) },
    { key: "run", label: t("jobs.again"), cell: (job) => <Run job={job} /> },
  ];
  return (
    <PageShell title={t("tabs.jobs")} intro={t("jobs.intro")}>
      <div className="staff">
        <Loaded query={query}>
          {({ jobs }) => {
            const sorted = [...jobs.filter(needsHelp), ...jobs.filter((job) => !needsHelp(job))];
            const names = jobs.filter(needsHelp).map(({ name }) => code("jobs.names", name));
            return (
              <>
                {names.length > 0 && <Notice kind="warning">{t("jobs.attention", { jobs: names.join(t("jobs.comma")) })}</Notice>}
                <Table caption={t("tabs.jobs")} hideCaption stacked columns={columns} rows={sorted} rowKey={({ name }) => name} />
              </>
            );
          }}
        </Loaded>
      </div>
    </PageShell>
  );
}

function Run({ job }: { job: Job }) {
  const { t } = useTranslation("admin");
  const code = useCode("admin");
  const action = useStaffAction("admin");
  return (
    <div className="form">
      <Button
        look={needsHelp(job) ? "primary" : "soft"}
        busy={action.isPending}
        disabled={job.running || Boolean(job.requestedAt)}
        aria-label={t("jobs.runName", { job: code("jobs.names", job.name) })}
        onClick={() => action.mutate({ path: `/admin/jobs/${encodeURIComponent(job.name)}/run` })}
      >
        {t("jobs.run")}
      </Button>
      <Refusal panel="admin" about="job" error={action.error} />
    </div>
  );
}
