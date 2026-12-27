import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { EmptyState, ErrorNotice, Notice, PageShell, Skeleton } from "../../components/ui";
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
      <Notice kind="warning">{t("check")}</Notice>
      {query.isPending && <Skeleton lines={6} />}
      {query.isError && <ErrorNotice error={query.error} onRetry={() => query.refetch()} />}
      {schemes?.length === 0 && (
        <EmptyState title={t("emptyTitle")}>
          <p>{t("emptyBody")}</p>
        </EmptyState>
      )}
      <div className="schemes">
        {schemes?.map((scheme) => {
          const age = (Date.now() - Date.parse(scheme.lastVerifiedAt)) / 86_400_000;
          return (
            <article key={scheme.id}>
              <h2>{scheme.title[language]}</h2>
              <p>{scheme.summary[language]}</p>
              {scheme.closesOn && <p>{t("closes", { date: format.date(scheme.closesOn) })}</p>}
              <a href={scheme.source.url} target="_blank" rel="noreferrer">
                {t("source")} <ExternalLink size={16} aria-hidden="true" />
              </a>
              <p className="scheme-checked">
                {t(age > OLD_AFTER_DAYS ? "old" : "verified", {
                  date: format.date(scheme.lastVerifiedAt),
                })}
              </p>
            </article>
          );
        })}
      </div>
    </PageShell>
  );
}
