import { useTranslation } from "react-i18next";
import BeingBuilt from "../../components/BeingBuilt";

export default function Cotton() {
  const { t } = useTranslation();
  return <BeingBuilt title={t("titles.cotton")} text="cotton" />;
}
