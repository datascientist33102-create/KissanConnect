import { useTranslation } from "react-i18next";
import { PageShell } from "../../components/ui";

export default function About() {
  const { t } = useTranslation("about");
  return (
    <PageShell title={t("title")} intro={t("intro")}>
      <div className="prose">
        {["now", "next", "limits"].map((name) => (
          <section key={name}>
            <h2>{t(`${name}.title`)}</h2>
            <p>{t(`${name}.body`)}</p>
          </section>
        ))}
        <section>
          <h2>{t("sources.title")}</h2>
          <ul>
            {["weather", "mandi", "ai"].map((name) => (
              <li key={name}>{t(`sources.${name}`)}</li>
            ))}
          </ul>
        </section>
      </div>
    </PageShell>
  );
}
