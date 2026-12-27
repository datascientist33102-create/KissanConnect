import { useTranslation } from "react-i18next";
import { ErrorNotice, Skeleton } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { useLanguage } from "../pests/usePests";
import { useOfficialAlerts } from "./usePublicOutlook";

/** Alerts that an office has published, each with its date and source. Usually there are none. */
export default function OfficialAlerts({ province }: { province: string | undefined }) {
  const { t } = useTranslation(["forecast", "common"]);
  const format = useFormat();
  const language = useLanguage();
  const query = useOfficialAlerts(province);
  if (!province) return null;
  const place = t(`common:provinces.${province}`);
  return (
    <>
      <h2 id="official-title">{t("official.title", { place })}</h2>
      {query.isPending && <Skeleton lines={3} />}
      {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
      {query.data?.alerts.length === 0 && <p className="lead-text">{t("official.empty", { place })}</p>}
      {query.data && query.data.alerts.length > 0 && (
        <>
          <ul className="plain-list">
            {query.data.alerts.map(({ id, issuedOn, summary, source, province: area }) => (
              <li key={id}>
                <h3>
                  {t("official.line", {
                    date: format.date(issuedOn),
                    place: area ? t(`common:provinces.${area}`) : t("official.country"),
                  })}
                </h3>
                <p>{summary[language]}</p>
                <p className="source">
                  {t("source")}{" "}
                  <a href={source.url} target="_blank" rel="noreferrer">
                    {source.name}
                  </a>
                </p>
              </li>
            ))}
          </ul>
          {query.data.updatedAt && <p className="source">{t("updated", { time: format.dateTime(query.data.updatedAt) })}</p>}
        </>
      )}
    </>
  );
}
