import { useTranslation } from "react-i18next";
import BeingBuilt from "../../components/BeingBuilt";

export default function Survey() {
  const { t } = useTranslation();
  return <BeingBuilt title={t("titles.survey")} text="survey" />;
}
