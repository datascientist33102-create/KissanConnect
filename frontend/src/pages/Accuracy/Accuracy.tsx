import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button, EmptyState, ErrorNotice, Field, Notice, PageHeader, Section, Skeleton } from "../../components/ui";
import Measures from "../../features/accuracy/Measures";
import PastTest from "../../features/accuracy/PastTest";
import RealityChart from "../../features/accuracy/RealityChart";
import { useAccuracy } from "../../features/accuracy/useAccuracy";
import { useCatalog, useLanguage } from "../../features/pests/usePests";
import "./Accuracy.css";

const RULES = ["before", "silence", "once", "private", "sample"];
const MIN_FARMERS = 5; // for the sentence while the answer is on its way

/** How forecasts compare with what was found. Without enough cases it says so and gives no number. */
export default function Accuracy() {
  const { t } = useTranslation("accuracy");
  const language = useLanguage();
  const catalog = useCatalog();
  const [chosen, setChosen] = useState<{ pest?: string; season?: string }>({});
  const pests = catalog.data?.pests ?? [];
  const pest = chosen.pest ?? pests[0]?.id;
  const query = useAccuracy(pest, chosen.season);
  const data = query.data;
  const failed = catalog.isError ? catalog : query.isError ? query : undefined;
  return (
    <>
      <Section>
        <PageHeader title={t("title")} intro={t("intro")} />
        {(data ?? catalog.data)?.preview && <Notice kind="warning">{t("preview")}</Notice>}
        <div className="accuracy-choose">
          {pests.length > 1 && (
            <div className="actions" role="group" aria-label={t("pest")}>
              {pests.map(({ id, name }) => (
                <Button key={id} look="soft" aria-pressed={id === pest} onClick={() => setChosen({ pest: id })}>
                  {name[language]}
                </Button>
              ))}
            </div>
          )}
          {data && data.seasons.length > 1 && (
            <Field label={t("season")}>
              {(id) => (
                <select
                  id={id}
                  value={data.season}
                  onChange={(event) => setChosen({ pest, season: event.target.value })}
                >
                  {data.seasons.map((season) => (
                    <option key={season}>{season}</option>
                  ))}
                </select>
              )}
            </Field>
          )}
        </div>
        {failed && <ErrorNotice error={failed.error} onRetry={() => void failed.refetch()} />}
        {!failed && !data && <Skeleton lines={6} />}
        {data && !data.comparedAt && (
          <EmptyState title={t("none.title")}>
            <p>{t("none.body")}</p>
            <p>{t("none.help")}</p>
            <div className="actions">
              <Link className="button button-primary" to="/farm">
                {t("toFarm")}
              </Link>
              <Link className="button button-soft" to="/forecast">
                {t("toForecast")}
              </Link>
            </div>
          </EmptyState>
        )}
        {data?.comparedAt && (
          <>
            <h2>{t("measures.title")}</h2>
            <Measures data={data} />
          </>
        )}
      </Section>
      {data?.comparedAt && (
        <Section aria-labelledby="reality-title">
          <RealityChart key={`${data.pest.id} ${data.season}`} data={data} />
        </Section>
      )}
      <Section quiet aria-labelledby="how-title">
        <h2 id="how-title">{t("how.title")}</h2>
        <ul className="plain-list">
          {RULES.map((name) => (
            <li key={name}>{t(`how.items.${name}`, { min: data?.minFarmers ?? MIN_FARMERS })}</li>
          ))}
        </ul>
      </Section>
      <Section aria-labelledby="past-title">
        <PastTest />
      </Section>
    </>
  );
}
