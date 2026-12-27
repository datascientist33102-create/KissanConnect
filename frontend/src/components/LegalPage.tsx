import { useTranslation } from "react-i18next";
import { Notice, PageShell } from "./ui";

export default function LegalPage({ page, sections }: { page: "privacy" | "terms"; sections: string[] }) {
  const { t } = useTranslation("legal");
  return (
    <PageShell title={t(`${page}.title`)} intro={t(`${page}.intro`)}>
      <div className="prose">
        <Notice kind="warning">{t("draft")}</Notice>
        {sections.map((name) => (
          <section key={name}>
            <h2>{t(`${page}.${name}.title`)}</h2>
            <p>{t(`${page}.${name}.body`)}</p>
          </section>
        ))}
      </div>
    </PageShell>
  );
}
