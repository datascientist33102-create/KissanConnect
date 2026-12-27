import { useTranslation } from "react-i18next";
import { PageShell } from "./ui";
import "./LegalPage.css";

export default function LegalPage({ page, sections }: { page: "privacy" | "terms"; sections: string[] }) {
  const { t } = useTranslation("legal");
  return (
    <PageShell title={t(`${page}.title`)} intro={t(`${page}.intro`)} actions={<span className="draft">{t("draft")}</span>}>
      <div className="prose">
        {sections.map((name) => (
          <section key={name}>
            <h2>{t(`${page}.${name}.title`)}</h2>
            <p className="lead-text">{t(`${page}.${name}.body`)}</p>
          </section>
        ))}
      </div>
    </PageShell>
  );
}
