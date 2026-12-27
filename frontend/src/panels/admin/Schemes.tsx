import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState, PageShell } from "../../components/ui";
import { Confirm, Loaded, Refusal, State, useStaffAction, useStaffQuery } from "../../features/adminpanel/parts";
import type { AdminScheme } from "../../features/adminpanel/types";
import { useLanguage } from "../../features/pests/usePests";
import { useFormat } from "../../lib/format";

export default function Schemes() {
  const { t } = useTranslation("admin");
  const query = useStaffQuery<{ schemes: AdminScheme[] }>("admin", "/admin/schemes");
  return (
    <PageShell title={t("schemes.title")} intro={t("schemes.intro")}>
      <div className="staff">
        <Loaded query={query}>
          {({ schemes }) =>
            schemes.length === 0 ? (
              <EmptyState title={t("schemes.none")} />
            ) : (
              <ul className="plain-list">
                {schemes.map((scheme) => (
                  <Scheme key={scheme.id} scheme={scheme} />
                ))}
              </ul>
            )
          }
        </Loaded>
      </div>
    </PageShell>
  );
}

function Scheme({ scheme }: { scheme: AdminScheme }) {
  const { t } = useTranslation("admin");
  const format = useFormat();
  const language = useLanguage();
  const client = useQueryClient();
  const action = useStaffAction("admin");
  const [asking, setAsking] = useState(false);
  const title = scheme.title[language];
  const { source, shown, closed, closesOn } = scheme;
  const show = (next: boolean) =>
    action.mutate(
      { path: `/admin/schemes/${encodeURIComponent(scheme.id)}`, method: "PATCH", body: { shown: next } },
      { onSuccess: () => client.invalidateQueries({ queryKey: ["schemes"] }) }, // the public page
    );
  return (
    <li>
      <div className="staff-line">
        <div>
          <strong>{title}</strong>
          <span className="staff-note">
            {t("schemes.checked", { date: format.date(scheme.lastVerifiedAt) })}
            {closesOn && ` ${t(closed ? "schemes.closedOn" : "schemes.closesOn", { date: format.date(closesOn) })}`}
          </span>
          {source.url.startsWith("https://") ? (
            <a className="link-button" href={source.url} target="_blank" rel="noreferrer" aria-label={t("schemes.officialOf", { title })}>
              {t("schemes.official")}
            </a>
          ) : (
            <span dir="auto">{source.name}</span>
          )}
        </div>
        <State mood={shown && !closed ? "good" : "wait"}>
          {t(!shown ? "schemes.hidden" : closed ? "schemes.closed" : "schemes.shown")}
        </State>
        <label className="staff-check">
          <input
            type="checkbox"
            checked={shown}
            disabled={action.isPending}
            aria-label={t("schemes.showName", { title })}
            onChange={() => (shown ? setAsking(true) : show(true))}
          />
          {t("schemes.show")}
        </label>
      </div>
      <Refusal panel="admin" about="scheme" error={action.error} />
      {asking && (
        <Confirm
          title={t("schemes.hideTitle", { title })}
          text={t("schemes.hideText")}
          action={t("schemes.hide")}
          onYes={() => show(false)}
          onClose={() => setAsking(false)}
        />
      )}
    </li>
  );
}
