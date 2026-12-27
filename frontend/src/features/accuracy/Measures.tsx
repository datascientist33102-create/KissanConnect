import { useTranslation } from "react-i18next";
import { Card } from "../../components/ui";
import { useFormat } from "../../lib/format";
import type { Accuracy } from "./useAccuracy";

/** Four results, each with its number of cases. With too few cases there is no result. */
export default function Measures({ data }: { data: Accuracy }) {
  const { t } = useTranslation("accuracy");
  const format = useFormat();
  const { warnings, missed, leadTime, brier } = data;
  const percent = (value: number | null) => value !== null && t("percent", { value: format.number(value) });
  const items = [
    { name: "warnings", cases: warnings.cases, value: percent(warnings.percent) },
    { name: "missed", cases: missed.cases, value: percent(missed.percent) },
    {
      name: "leadTime",
      cases: leadTime.cases,
      value: leadTime.days !== null && t("days", { value: format.number(leadTime.days, 1) }),
    },
    { name: "brier", cases: brier.cases, value: brier.score !== null && format.number(brier.score, 3) },
  ];
  return (
    <ul className="accuracy-measures">
      {items.map(({ name, cases, value }) => (
        <li key={name}>
          <Card>
            <h3>{t(`measures.${name}.title`)}</h3>
            <p className={value === false ? "accuracy-few" : "big-number"}>{value === false ? t("few") : value}</p>
            <p>
              <strong>{t("cases", { n: format.number(cases) })}</strong>
            </p>
            <p>{t(`measures.${name}.body`)}</p>
            {name === "brier" && brier.reference !== null && (
              <p>{t("measures.brier.reference", { value: format.number(brier.reference, 3) })}</p>
            )}
            {value === false && <p>{t("fewHelp", { min: data.minCases })}</p>}
          </Card>
        </li>
      ))}
    </ul>
  );
}
