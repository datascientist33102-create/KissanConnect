import { Bell, BookOpen, House, Map, MessageSquare, Satellite, SlidersHorizontal } from "lucide-react";
import { lazy, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import PanelShell from "../../components/panel/PanelShell";
import { useUnread } from "../../features/alerts/useAlerts";
import { loadWords } from "../../lib/i18n";
import "./farmer.css";

type Load = () => Promise<{ default: ComponentType }>;

/** A tab that also needs the words of the survey page. */
const withSurveyWords = (load: Load) =>
  lazy(async () => {
    const [page] = await Promise.all([load(), loadWords("survey")]);
    return page;
  });

const Today = withSurveyWords(() => import("./Today"));
const Fields = lazy(() => import("../../pages/MyFarm/MyFarm"));
const Alerts = lazy(() => import("../../pages/Alerts/Alerts"));
const Surveys = withSurveyWords(() => import("../../pages/Survey/Survey"));
const Records = lazy(() => import("./Records"));
const Advisor = lazy(() => import("../../pages/Advisor/Advisor"));
const Details = lazy(() => import("../../pages/Account/Account"));

/** What a farmer sees after signing in. Five tabs are the pages of the website, so both always agree. */
export default function FarmerPanel() {
  const { t } = useTranslation("farmer");
  const unread = useUnread();
  return (
    <PanelShell
      panel="farmer"
      tabs={[
        { id: "today", label: t("tabs.today"), Icon: House, Component: Today },
        { id: "fields", label: t("tabs.fields"), Icon: Map, Component: Fields },
        { id: "alerts", label: t("tabs.alerts"), Icon: Bell, count: unread, Component: Alerts },
        { id: "surveys", label: t("tabs.surveys"), Icon: Satellite, Component: Surveys },
        { id: "records", label: t("tabs.records"), Icon: BookOpen, Component: Records },
        { id: "advisor", label: t("tabs.advisor"), Icon: MessageSquare, Component: Advisor },
        { id: "details", label: t("tabs.details"), Icon: SlidersHorizontal, Component: Details },
      ]}
    />
  );
}
