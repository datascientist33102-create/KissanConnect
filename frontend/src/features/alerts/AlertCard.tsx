import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ErrorNotice, LevelTag } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { useFeedback, type Alert, type Answer } from "./useAlerts";
import "./alerts.css";

const PEST_CATEGORIES = ["pest_forecast", "disease_forecast", "nearby_outbreak"];

export default function AlertCard({ alert, linkField = true }: { alert: Alert; linkField?: boolean }) {
  const { t } = useTranslation("alerts");
  const format = useFormat();
  const feedback = useFeedback();
  const answers: Answer[] = ["helpful", "not_accurate"];
  if (PEST_CATEGORIES.includes(alert.category)) answers.push("found_pest");
  return (
    <article className={`alert-card alert-${alert.level}`}>
      <header>
        <LevelTag level={alert.level} />
        <span className="alert-meta">
          {linkField && (
            <>
              <Link to={`/my-farm/${alert.field.id}`} dir="auto">
                {alert.field.name}
              </Link>{" "}
              ·{" "}
            </>
          )}
          {format.date(alert.createdAt)}
        </span>
      </header>
      <h3>{alert.text.title}</h3>
      <p>{alert.text.body}</p>
      <ul>
        {alert.text.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ul>
      <p className="alert-note">
        {alert.text.confidence} {alert.text.disclaimer} {alert.text.byModel && t("byModel")}
      </p>
      <div className="alert-feedback" role="group" aria-label={t("feedback.label")}>
        {answers.map((answer) => (
          <button
            key={answer}
            type="button"
            className="chip"
            aria-pressed={alert.feedback === answer}
            disabled={feedback.isPending}
            onClick={() => feedback.mutate({ id: alert.id, answer })}
          >
            {t(`feedback.${answer}`)}
          </button>
        ))}
      </div>
      {alert.feedback && <p role="status">{t("feedback.thanks")}</p>}
      {feedback.isError && <ErrorNotice error={feedback.error} />}
    </article>
  );
}
