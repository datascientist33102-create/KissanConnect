import { useTranslation } from "react-i18next";
import { Notice } from "../../components/ui";
import { useLanguage } from "../pests/usePests";
import type { Heat } from "./useCotton";

/** Says first of all what these numbers are not, and lists what an expert still has to settle. */
export default function OpenValues({ heat }: { heat: Pick<Heat, "preview" | "values"> }) {
  const { t } = useTranslation("cotton");
  const language = useLanguage();
  const open = heat.values.filter((value) => !value.confirmed).length;
  return (
    <Notice kind={heat.preview ? "warning" : "info"}>
      {heat.preview && (
        <p>
          <strong>{t("open.title")}</strong> {t("open.noAlerts")}
        </p>
      )}
      <p>{t("open.noProof")}</p>
      <details className="heat-values">
        <summary>{t(heat.preview ? "open.list" : "open.listConfirmed", { n: open, all: heat.values.length })}</summary>
        <ul>
          {heat.values.map(({ id, label, guide, used, why, toSettle, confirmed }) => (
            <li key={id}>
              <h3>{label[language]}</h3>
              <dl>
                <dt>{t("open.guide")}</dt>
                <dd>{guide[language]}</dd>
                <dt>{t("open.used")}</dt>
                <dd>{used[language]}</dd>
                <dt>{t("open.why")}</dt>
                <dd>{why[language]}</dd>
                <dt>{t("open.state")}</dt>
                <dd>{confirmed ? t("open.confirmed") : t("open.toSettle", { text: toSettle[language] })}</dd>
              </dl>
            </li>
          ))}
        </ul>
      </details>
    </Notice>
  );
}
