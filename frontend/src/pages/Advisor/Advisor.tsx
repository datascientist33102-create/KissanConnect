import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../app/auth";
import { Field, PageShell, PhotoFigure } from "../../components/ui";
import ChatList from "../../features/advisor/ChatList";
import Conversation from "../../features/advisor/Conversation";
import { useAdvisorChat } from "../../features/advisor/useAdvisorChat";
import { useFields } from "../../features/fields/useFields";

export default function Advisor() {
  const { t } = useTranslation("advisor");
  const { status, user } = useAuth();
  const chat = useAdvisorChat();
  const fields = useFields().data;
  const [params] = useSearchParams();
  const [chosen, setFieldId] = useState(params.get("field") ?? "");
  // Ignore a link to a field that is not in this account.
  const fieldId = fields?.some((field) => field.id === chosen) ? chosen : "";
  return (
    <PageShell title={t("title")} intro={t("intro")}>
      {fields && fields.length > 0 && (
        <div className="advisor-field">
          <Field label={t("about")} hint={fieldId ? t("aboutHint") : undefined}>
            {(id, hintId) => (
              <select
                id={id}
                aria-describedby={hintId}
                value={fieldId}
                onChange={(event) => setFieldId(event.target.value)}
              >
                <option value="">{t("general")}</option>
                {fields.map((field) => (
                  <option key={field.id} value={field.id}>
                    {field.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      )}
      <div className="advisor-page">
        <Conversation chat={chat} fieldId={fieldId} />
        <div className="advisor-side">
          <PhotoFigure name="green" alt="" ratio={2} />
          <p>
            <Trans t={t} i18nKey="photo" components={{ a: <Link to={fieldId ? `/photo?field=${fieldId}` : "/photo"} /> }} />
          </p>
          {user && <ChatList user={user} chat={chat} />}
          {status === "ready" && !user && (
            <p className="source">
              <Trans t={t} i18nKey="guestNote" components={{ a: <Link to="/sign-in?next=/advisor" /> }} />
            </p>
          )}
        </div>
      </div>
    </PageShell>
  );
}
