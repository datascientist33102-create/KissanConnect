import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { EmptyState, ErrorNotice, PageShell, Skeleton } from "../../components/ui";
import { api } from "../../lib/api";
import { useFormat } from "../../lib/format";
import "./Schemes.css";

type Text = { en: string; ur: string };
type Scheme = {
  id: string;
  title: Text;
  summary: Text;
  source: { name: string; url: string };
  lastVerifiedAt: string;
  closesOn: string | null;
};

const OLD_AFTER_DAYS = 90;

export default function Schemes() {
  const { t, i18n } = useTranslation("schemes");
  const format = useFormat();
  const language = i18n.language === "ur" ? "ur" : "en";
  const query = useQuery({
    queryKey: ["schemes"],
    queryFn: () => api<{ schemes: Scheme[] }>("/v1/schemes"),
  });
  // An entry without a source is never shown, whatever the server sends.
  const schemes = query.data?.schemes.filter((scheme) => scheme.source.url);

  return (
    <PageShell title={t("title")} intro={t("intro")}>
      <p className="source">{t("check")}</p>
      {query.isPending && <Skeleton lines={6} />}
      {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
      {schemes?.length === 0 && (
        <EmptyState title={t("emptyTitle")}>
          <p>{t("emptyBody")}</p>
        </EmptyState>
      )}
      {schemes && schemes.length > 0 && (
        <ul className="plain-list schemes">
          {schemes.map((scheme) => {
            const age = (Date.now() - Date.parse(scheme.lastVerifiedAt)) / 86_400_000;
            return (
              <li key={scheme.id}>
                <div>
                  <h2>{scheme.title[language]}</h2>
                  <p className="lead-text">{scheme.summary[language]}</p>
                  {scheme.closesOn && (
                    <p>
                      <strong>{t("closes", { date: format.date(scheme.closesOn) })}</strong>
                    </p>
                  )}
                  <p className="source">
                    {t(age > OLD_AFTER_DAYS ? "old" : "verified", {
                      date: format.date(scheme.lastVerifiedAt),
                    })}
                  </p>
                </div>
                <a className="button button-soft" href={scheme.source.url} target="_blank" rel="noreferrer">
                  {t("source")}
                  <span className="visually-hidden">: {scheme.title[language]}</span>
                  <ExternalLink size={16} aria-hidden="true" />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </PageShell>
  );
}
