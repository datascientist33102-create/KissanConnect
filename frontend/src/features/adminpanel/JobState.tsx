import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import { State, useCode, type Mood } from "./parts";
import type { Job } from "./types";

const MOOD: Record<string, Mood> = { working: "good", late: "bad", failing: "bad" };

/** The name of a job with the time it usually runs. */
export function JobName({ name }: { name: string }) {
  const { t } = useTranslation("admin");
  const code = useCode("admin");
  return (
    <>
      <strong>{code("jobs.names", name)}</strong>
      <span className="staff-note">{t(`jobs.when.${name}`, { defaultValue: "" })}</span>
    </>
  );
}

/** How the job is doing, and whether it runs or waits for the worker now. */
export function JobState({ job }: { job: Job }) {
  const { t } = useTranslation("admin");
  const code = useCode("admin");
  return (
    <div>
      <State mood={MOOD[job.state] ?? "wait"}>{code("jobs.states", job.state)}</State>
      {(job.running || job.requestedAt) && (
        <span className="staff-note">{t(job.running ? "jobs.running" : "jobs.requested")}</span>
      )}
    </div>
  );
}

/** The last success, or that there was none. */
export function LastSuccess({ job }: { job: Job }) {
  const { t } = useTranslation("admin");
  const format = useFormat();
  return job.lastSuccessAt ? <time dateTime={job.lastSuccessAt}>{format.dateTime(job.lastSuccessAt)}</time> : t("jobs.never");
}
