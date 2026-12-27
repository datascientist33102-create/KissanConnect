import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button, ErrorNotice, Skeleton } from "../../components/ui";
import { useFormat } from "../../lib/format";
import SurveyError from "./SurveyError";
import { isOpen, useChangeSurvey, useSurveys, type Survey, type SurveyStatus } from "./useSurveys";

const KNOWN_REASONS = ["images_not_loaded", "waiting_clear_image", "no_clear_image", "not_sown"];

/** How far a request is: received, planned, then done or not possible. */
export function Progress({ status }: { status: SurveyStatus }) {
  const { t } = useTranslation("survey");
  const steps: SurveyStatus[] = ["received", "planned", status === "not_possible" ? "not_possible" : "done"];
  const now = steps.indexOf(status);
  return (
    <ol className="survey-progress" aria-label={t("list.progress")}>
      {steps.map((step, index) => (
        <li key={step} className={index <= now ? "is-reached" : undefined} aria-current={index === now ? "step" : undefined}>
          {t(`status.${step}`)}
        </li>
      ))}
    </ol>
  );
}

export function useStateText() {
  const { t } = useTranslation("survey");
  return ({ status, reason }: Survey) =>
    reason && KNOWN_REASONS.includes(reason) ? t(`reason.${reason}`) : t(`statusText.${status}`);
}

function SurveyItem({ survey }: { survey: Survey }) {
  const { t } = useTranslation("survey");
  const format = useFormat();
  const stateText = useStateText();
  const change = useChangeSurvey();
  const [asking, setAsking] = useState(false);
  return (
    <li>
      <article aria-labelledby={`survey-${survey.id}`}>
        <h3 id={`survey-${survey.id}`} dir="auto">
          {survey.fieldName}
        </h3>
        <p className="source">
          {t(`kind.${survey.kind}.name`)} · {t("list.asked", { date: format.date(survey.createdAt) })}
        </p>
        <Progress status={survey.status} />
        <p>{stateText(survey)}</p>
        {survey.worry && (
          <p className="survey-worry">
            <span>{t("list.worry")}</span> <bdi>{survey.worry}</bdi>
          </p>
        )}
        <div className="actions">
          {survey.status === "done" && (
            <Link className="button button-primary" to={`/survey?report=${survey.id}`}>
              {t("list.open")}
            </Link>
          )}
          {isOpen(survey) && !asking && (
            <Button look="danger" onClick={() => setAsking(true)}>
              {t("list.cancel")}
            </Button>
          )}
          {isOpen(survey) && asking && (
            <>
              <p role="status">{t("list.sure")}</p>
              <Button look="danger" busy={change.isPending} onClick={() => change.mutate({ cancel: survey.id })}>
                {t("list.yes")}
              </Button>
              <Button look="soft" autoFocus onClick={() => setAsking(false)}>
                {t("list.keep")}
              </Button>
            </>
          )}
        </div>
        {change.isError && <SurveyError error={change.error} />}
      </article>
    </li>
  );
}

export default function SurveyList() {
  const { t } = useTranslation("survey");
  const query = useSurveys();
  return (
    <>
      <h2 id="surveys-title">{t("list.title")}</h2>
      {query.isPending && <Skeleton lines={4} />}
      {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
      {query.data?.length === 0 && <p className="lead-text">{t("list.empty")}</p>}
      {query.data && query.data.length > 0 && (
        <ul className="plain-list survey-list">
          {query.data.map((survey) => (
            <SurveyItem key={survey.id} survey={survey} />
          ))}
        </ul>
      )}
    </>
  );
}
