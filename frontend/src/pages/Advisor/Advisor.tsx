import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { PageShell } from "../../components/ui";
import ChatList from "../../features/advisor/ChatList";
import Conversation from "../../features/advisor/Conversation";
import { useAdvisorChat } from "../../features/advisor/useAdvisorChat";

export default function Advisor() {
  const { t } = useTranslation("advisor");
  const { status, user } = useAuth();
  const chat = useAdvisorChat();
  return (
    <PageShell title={t("title")} intro={t("intro")}>
      <div className="advisor-page">
        {user && <ChatList user={user} chat={chat} />}
        <Conversation chat={chat} />
      </div>
      {status === "ready" && !user && (
        <p className="source">
          <Trans t={t} i18nKey="guestNote" components={{ a: <Link to="/sign-in?next=/advisor" /> }} />
        </p>
      )}
    </PageShell>
  );
}
