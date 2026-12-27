import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Card, EmptyState, Field, LevelChip, PageShell, Table, type Column } from "../../components/ui";
import { Confirm, Loaded, Refusal, useCode, useStaffAction, useStaffQuery } from "../../features/adminpanel/parts";
import type { AlertGroup, AlertsPause, AlertsSent } from "../../features/adminpanel/types";
import { useLanguage } from "../../features/pests/usePests";
import { useFormat } from "../../lib/format";

const PERIODS = [7, 30, 90, 365];

/** What farmers received and what they answered. Nobody can write an alert by hand here. */
export default function Alerts() {
  const { t } = useTranslation("admin");
  const code = useCode("admin");
  const format = useFormat();
  const language = useLanguage();
  const [days, setDays] = useState(7);
  const query = useStaffQuery<AlertsSent>("admin", `/admin/alerts?days=${days}`);

  const columns: Column<AlertGroup>[] = [
    {
      key: "alert",
      label: t("alerts.alert"),
      cell: ({ category, name, level }) => (
        <div>
          {name?.[language] ?? code("alerts.categories", category)}
          <br />
          <LevelChip level={level} />
        </div>
      ),
    },
    {
      key: "sent",
      label: t("alerts.sentTo"),
      cell: (group) => (
        <div>
          {t("alerts.places", { fields: format.number(group.fields), districts: format.number(group.districts) })}
          <span className="staff-note">
            {t("alerts.amounts", { alerts: format.number(group.alerts), notified: format.number(group.notified) })}
          </span>
        </div>
      ),
    },
    {
      key: "answers",
      label: t("alerts.answers"),
      cell: ({ answers }) => {
        const given = (["helpful", "notAccurate", "foundPest"] as const).filter((name) => answers[name] > 0);
        if (!given.length) return t("alerts.noAnswers");
        return (
          <ul className="staff-answers">
            {given.map((name) => (
              <li key={name}>{t(`alerts.${name}`, { number: format.number(answers[name]) })}</li>
            ))}
          </ul>
        );
      },
    },
    { key: "last", label: t("alerts.last"), cell: ({ lastSentAt }) => format.dateTime(lastSentAt) },
  ];

  return (
    <PageShell title={t("tabs.alerts")} intro={t("alerts.intro")}>
      <div className="staff">
        <div className="toolbar">
          <Field label={t("alerts.period")}>
            {(id) => (
              <select id={id} value={days} onChange={(event) => setDays(Number(event.target.value))}>
                {PERIODS.map((period) => (
                  <option key={period} value={period}>
                    {t("alerts.days", { days: period })}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Loaded query={query}>
          {({ groups, pause }) => (
            <>
              {groups.length === 0 ? (
                <EmptyState title={t("alerts.none")} />
              ) : (
                <Table
                  caption={t("tabs.alerts")}
                  hideCaption
                  stacked
                  columns={columns}
                  rows={groups}
                  rowKey={({ category, subject, level }) => `${category} ${subject} ${level}`}
                />
              )}
              <PauseSwitch pause={pause} />
            </>
          )}
        </Loaded>
      </div>
    </PageShell>
  );
}

function PauseSwitch({ pause }: { pause: AlertsPause }) {
  const { t } = useTranslation("admin");
  const format = useFormat();
  const action = useStaffAction("admin");
  const [asking, setAsking] = useState(false);
  const set = (paused: boolean) => action.mutate({ path: "/admin/alerts/pause", method: "PUT", body: { paused } });
  return (
    <Card className="form staff-part">
      <div role="status">
        <h2>{t(pause.paused ? "alerts.off" : "alerts.on")}</h2>
        {pause.changedAt && (
          <p className="staff-note">{t(pause.paused ? "alerts.offSince" : "alerts.onSince", { date: format.dateTime(pause.changedAt) })}</p>
        )}
      </div>
      <p>{t(pause.paused ? "alerts.resumeWhen" : "alerts.pauseWhen")}</p>
      <Refusal panel="admin" about="alerts" error={action.error} />
      <div>
        {pause.paused ? (
          <Button busy={action.isPending} onClick={() => set(false)}>
            {t("alerts.resume")}
          </Button>
        ) : (
          <Button look="danger" busy={action.isPending} onClick={() => setAsking(true)}>
            {t("alerts.pause")}
          </Button>
        )}
      </div>
      {asking && (
        <Confirm
          title={t("alerts.pauseTitle")}
          text={t("alerts.pauseText")}
          action={t("alerts.pause")}
          onYes={() => set(true)}
          onClose={() => setAsking(false)}
        />
      )}
    </Card>
  );
}
