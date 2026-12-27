import { useTranslation } from "react-i18next";
import BeingBuilt from "../../components/BeingBuilt";

export default function Forecast() {
  const { t } = useTranslation();
  return <BeingBuilt title={t("titles.forecast")} text="forecast" />;
}
