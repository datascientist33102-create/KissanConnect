import { Hammer } from "lucide-react";
import { useTranslation } from "react-i18next";
import BeingBuilt from "../../components/BeingBuilt";
import PanelShell from "../../components/panel/PanelShell";

function Soon() {
  const { t } = useTranslation();
  return <BeingBuilt title={t("panel.roles.expert")} text="panel" />;
}

export default function ExpertPanel() {
  const { t } = useTranslation();
  return <PanelShell panel="expert" tabs={[{ id: "soon", label: t("panel.soon"), Icon: Hammer, Component: Soon }]} />;
}
