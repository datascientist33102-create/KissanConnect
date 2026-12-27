import { Bell, BookOpen, House, List, Satellite, User } from "lucide-react";
import { lazy } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "../../app/useMe";
import PanelShell from "../../components/panel/PanelShell";
import { useStaffQuery } from "../../features/adminpanel/parts";
import type { AdminOverview } from "../../features/adminpanel/types";

const Overview = lazy(() => import("./Overview"));
const People = lazy(() => import("./People"));
const Alerts = lazy(() => import("./Alerts"));
const Schemes = lazy(() => import("./Schemes"));
const Jobs = lazy(() => import("./Jobs"));
const Log = lazy(() => import("./Log"));

/** What an administrator sees: people, alerts, content and the state of the system. */
export default function AdminPanel() {
  const { t } = useTranslation("admin");
  const me = useMe();
  // Somebody else gets a refusal from the frame, so nothing is asked for them.
  const { data } = useStaffQuery<AdminOverview>("admin", "/admin/overview", { enabled: me.data?.role === "admin" });
  return (
    <PanelShell
      panel="admin"
      tabs={[
        { id: "overview", label: t("tabs.overview"), Icon: House, Component: Overview },
        { id: "people", label: t("tabs.people"), Icon: User, Component: People },
        { id: "alerts", label: t("tabs.alerts"), Icon: Bell, Component: Alerts },
        { id: "schemes", label: t("tabs.schemes"), Icon: List, Component: Schemes },
        { id: "jobs", label: t("tabs.jobs"), Icon: Satellite, count: data?.attention.length, Component: Jobs },
        { id: "log", label: t("tabs.log"), Icon: BookOpen, Component: Log },
      ]}
    />
  );
}
