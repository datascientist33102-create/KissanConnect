import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { ErrorNotice, PageHeader, PhotoFigure, Section, Skeleton } from "../../components/ui";
import { useFields } from "../../features/fields/useFields";
import SurveyForm from "../../features/surveys/SurveyForm";
import SurveyList from "../../features/surveys/SurveyList";
import SurveyReport from "../../features/surveys/SurveyReport";
import "./Survey.css";

const STATES = ["received", "planned", "done", "not_possible"] as const;
const PARTS = ["image", "growth", "weak", "pest", "step"] as const;

function Request({ start }: { start: string | null }) {
  const { t } = useTranslation("survey");
  const fields = useFields();
  if (fields.isPending) return <Skeleton lines={6} />;
  if (fields.isError) return <ErrorNotice error={fields.error} onRetry={() => fields.refetch()} />;
  if (fields.data.length) return <SurveyForm fields={fields.data} start={start} />;
  return (
    <div className="form">
      <p>{t("needsField")}</p>
      <div className="actions">
        <Link className="button button-primary" to="/farm/new">
          {t("addField")}
        </Link>
      </div>
    </div>
  );
}

export default function Survey() {
  const { t } = useTranslation("survey");
  const { status, user } = useAuth();
  const [address] = useSearchParams();
  const report = address.get("report");
  const field = address.get("field");
  if (report && user) return <SurveyReport key={report} id={report} />;
  const query = address.toString();
  const signIn = `/sign-in?next=${encodeURIComponent(query ? `/survey?${query}` : "/survey")}`;

  return (
    <>
      <Section>
        <PageHeader title={t("title")} intro={t("intro")} />
        <div className="survey-top">
          <div>
            {status === "loading" && <Skeleton lines={6} />}
            {status === "ready" && !user && (
              <div className="form">
                <p>{t(report ? "signedOutReport" : "signedOut")}</p>
                <div className="actions">
                  <Link className="button button-primary" to={signIn}>
                    {t("signIn")}
                  </Link>
                </div>
                <h2>{t("kind.space.name")}</h2>
                <p>{t("kind.space.text")}</p>
                <h2>{t("kind.visit.name")}</h2>
                <p>{t("kind.visit.text")}</p>
              </div>
            )}
            {user && <Request start={field} />}
          </div>
          <PhotoFigure name="sat-dec" alt="" ratio={1.25} caption={t("photo")} />
        </div>
      </Section>
      {user && (
        <Section aria-labelledby="surveys-title">
          <SurveyList />
        </Section>
      )}
      <Section aria-labelledby="states-title">
        <h2 id="states-title">{t("statesTitle")}</h2>
        <ul className="survey-states">
          {STATES.map((state) => (
            <li key={state}>
              <h3>{t(`status.${state}`)}</h3>
              <p>{t(`statusText.${state}`)}</p>
            </li>
          ))}
        </ul>
      </Section>
      <Section quiet aria-labelledby="contents-title">
        <div className="columns">
          <PhotoFigure name="green" alt="" ratio={1.4} />
          <div>
            <h2 id="contents-title">{t("contents.title")}</h2>
            <ul className="plain-list">
              {PARTS.map((part) => (
                <li key={part}>
                  <h3>{t(`${part}.title`)}</h3>
                  <p>{t(`contents.${part}`)}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>
    </>
  );
}
