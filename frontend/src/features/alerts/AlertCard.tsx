import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button, ErrorNotice, LevelChip } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { PEST_CATEGORIES, useFeedback, type Alert, type Answer } from "./useAlerts";
import "./alerts.css";

export default function AlertCard({ alert, linkField = true }: { alert: Alert; linkField?: boolean }) {
  const { t } = useTranslation("alerts");
  const format = useFormat();
  const feedback = useFeedback();
  const answers: Answer[] = ["helpful", "not_accurate"];
  if (PEST_CATEGORIES.includes(alert.category)) answers.push("found_pest");
  return (
    <article className="alert-card">
      <header>
        <h3>{alert.text.title}</h3>
        <LevelChip level={alert.level} />
      </header>
      <p className="alert-meta">
        {linkField && (
          <>
            <Link to={`/farm/${alert.field.id}`} dir="auto">
              {alert.field.name}
            </Link>
            ,{" "}
          </>
        )}
        {format.date(alert.createdAt)}
      </p>
      <p>{alert.text.body}</p>
      <ul>
        {alert.text.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ul>
      <p className="alert-note">
        {alert.text.confidence} {alert.text.disclaimer} {alert.text.byModel && t("byModel")}
      </p>
      <div className="actions" role="group" aria-label={t("feedback.label")}>
        <span aria-hidden="true">{t("feedback.label")}</span>
        {answers.map((answer) => (
          <Button
            key={answer}
            look="soft"
            aria-pressed={alert.feedback === answer}
            disabled={feedback.isPending}
            onClick={() => feedback.mutate({ id: alert.id, answer })}
          >
            {t(`feedback.${answer}`)}
          </Button>
        ))}
      </div>
      <div role="status">{alert.feedback && <p>{t("feedback.thanks")}</p>}</div>
      {feedback.isError && <ErrorNotice error={feedback.error} />}
    </article>
  );
}
