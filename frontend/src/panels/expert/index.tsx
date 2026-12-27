import { BookOpen, ClipboardCheck, House, List, MapPin } from "lucide-react";
import { lazy } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "../../app/useMe";
import PanelShell from "../../components/panel/PanelShell";
import { useStaffQuery } from "../../features/adminpanel/parts";
import type { ReviewOverview } from "../../features/review/types";

const Overview = lazy(() => import("./Overview"));
const Reports = lazy(() => import("./Reports"));
const Figures = lazy(() => import("./Figures"));
const Rules = lazy(() => import("./Rules"));
const Visits = lazy(() => import("./Visits"));

/** What an approved crop expert sees. No names, phone numbers or exact places. */
export default function ExpertPanel() {
  const { t } = useTranslation("expert");
  const me = useMe();
  // Somebody else gets a refusal from the frame, so nothing is asked for them.
  const { data } = useStaffQuery<ReviewOverview>("expert", "/review", { enabled: me.data?.role === "reviewer" });
  return (
    <PanelShell
      panel="expert"
      tabs={[
        { id: "overview", label: t("tabs.overview"), Icon: House, Component: Overview },
        { id: "reports", label: t("tabs.reports"), Icon: ClipboardCheck, count: data?.waiting.farmerReports, Component: Reports },
        { id: "figures", label: t("tabs.figures"), Icon: List, count: data?.waiting.weeklyRows, Component: Figures },
        { id: "rules", label: t("tabs.rules"), Icon: BookOpen, count: data?.waiting.ruleValues, Component: Rules },
        { id: "visits", label: t("tabs.visits"), Icon: MapPin, Component: Visits },
      ]}
    />
  );
}
