import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button, EmptyState, ErrorNotice, PageShell, Skeleton } from "../../components/ui";
import { estimateProfit } from "../../features/calculator/estimate";
import { currentSeason, useFields, type Field } from "../../features/fields/useFields";
import { useFormat } from "../../lib/format";
import { saveFile } from "../../lib/saveFile";
import TrapCounts from "./TrapCounts";
import { recordsFile, seasonsOf, type SeasonRecord } from "./recordsFile";

function Dates({ season }: Pick<SeasonRecord, "season">) {
  const { t } = useTranslation(["farmer", "farm"]);
  const format = useFormat();
  const from = season.sowingDate && format.date(season.sowingDate);
  const to = season.endedOn && format.date(season.endedOn);
  if (from && to) return t("records.dates", { from, to });
  if (to) return t("farm:detail.ended", { date: to });
  return from ? t("farm:detail.sownOn", { date: from }) : t("farm:notSown");
}

function SeasonName({ field, season }: SeasonRecord) {
  const { t } = useTranslation();
  return (
    <h3>
      {t(`crops.${season.crop}`)}, <bdi>{field.name}</bdi>
    </h3>
  );
}

function Lists({ fields }: { fields: Field[] }) {
  const { t } = useTranslation(["farmer", "calculator", "common"]);
  const format = useFormat();
  const seasons = seasonsOf(fields);
  const cotton = fields.filter((field) => currentSeason(field).crop === "cotton");
  const past = seasons.filter(({ season }) => season.endedOn);
  const estimates = seasons.flatMap((item) => {
    const result = item.season.estimate && estimateProfit(item.season.estimate);
    return result ? [{ ...item, net: result.net }] : [];
  });

  function download() {
    const file = recordsFile(fields, {
      column: (name) => t(`records.column.${name}`),
      crop: (id) => t(`common:crops.${id}`),
      unit: (id) => t(`calculator:units.${id}`),
    });
    saveFile("kissan-connect-records.csv", file, "text/csv;charset=utf-8");
  }

  return (
    <div className="columns">
      {cotton.length > 0 && <TrapCounts fields={cotton} />}
      <section aria-labelledby="estimates-title">
        <h2 id="estimates-title">{t("records.estimates")}</h2>
        {estimates.length === 0 && <p className="lead-text">{t("records.noEstimates")}</p>}
        {estimates.length > 0 && (
          <ul className="plain-list">
            {estimates.map(({ field, season, net }) => (
              <li key={season.id}>
                <SeasonName field={field} season={season} />
                <p>
                  {t(net < 0 ? "calculator:loss" : "calculator:profit")}: <strong>{format.rupees(Math.abs(net))}</strong>
                </p>
                <p className="source">
                  <Dates season={season} />
                </p>
              </li>
            ))}
          </ul>
        )}
        <div className="actions records-more">
          <Link className="button button-soft" to="/calculator">
            {t("records.calculator")}
          </Link>
        </div>
      </section>
      <section aria-labelledby="past-title">
        <h2 id="past-title">{t("records.past")}</h2>
        {past.length === 0 && <p className="lead-text">{t("records.noPast")}</p>}
        {past.length > 0 && (
          <ul className="plain-list">
            {past.map(({ field, season }) => (
              <li key={season.id}>
                <SeasonName field={field} season={season} />
                <p>
                  <Dates season={season} />
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card form" aria-labelledby="download-title">
        <h2 id="download-title">{t("records.file")}</h2>
        <p>{t("records.fileText")}</p>
        <div>
          <Button onClick={download}>{t("records.download")}</Button>
        </div>
      </section>
    </div>
  );
}

/** Trap counts, saved estimates and past seasons in one place, and as a file. */
export default function Records() {
  const { t } = useTranslation(["farmer", "farm"]);
  const { data, error, refetch } = useFields();
  return (
    <PageShell title={t("tabs.records")} intro={t("records.intro")}>
      {!data && !error && <Skeleton lines={5} />}
      {!data && error && <ErrorNotice error={error} onRetry={() => void refetch()} />}
      {data?.length === 0 && (
        <EmptyState title={t("records.emptyTitle")}>
          <p>{t("records.emptyBody")}</p>
          <Link className="button button-primary" to="/farm/new">
            {t("farm:add")}
          </Link>
        </EmptyState>
      )}
      {data && data.length > 0 && <Lists fields={data} />}
    </PageShell>
  );
}
