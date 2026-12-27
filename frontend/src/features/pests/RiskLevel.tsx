import { useTranslation } from "react-i18next";
import { LevelChip } from "../../components/ui";
import type { RiskLevel as Level } from "./useOutlook";
import "./FieldRisk.css";

/** The level as a word beside its colour, or the word "Unknown". */
export default function RiskLevel({ level }: { level: Level | null | undefined }) {
  const { t } = useTranslation("alerts");
  if (level) return <LevelChip level={level} />;
  return <span className="level level-unknown">{t("risk.unknown")}</span>;
}
