import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Card, EmptyState, Field, Notice, PageShell, TextField } from "../../components/ui";
import { Loaded, Pager, Refusal, State, useCode, useStaffAction, useStaffQuery, type Mood } from "../../features/adminpanel/parts";
import { useLanguage, type Pest } from "../../features/pests/usePests";
import ReportPhoto from "../../features/review/ReportPhoto";
import type { FarmerReport, FarmerReports } from "../../features/review/types";
import { useFormat } from "../../lib/format";

type Decision = "confirmed" | "not_confirmed" | "better_photo";
type Choice = { decision: Decision; pest?: string; note?: string };

const MOOD: Record<string, Mood> = { confirmed: "good", not_confirmed: "bad" };
/** The farmer answered the request: the report waits again, with the old note and date. */
const hasNewPhoto = ({ status, reviewedAt }: FarmerReport) => status === "waiting" && reviewedAt !== null;
const canDecide = ({ status }: FarmerReport) => status === "waiting" || status === "photo_requested";

/** Farmers' reports without names: a list, and the open report beside it. */
export default function Reports() {
  const { t } = useTranslation("expert");
  const code = useCode("expert");
  const format = useFormat();
  const language = useLanguage();
  const [onlyWaiting, setOnlyWaiting] = useState(false);
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState<string>();
  const [done, setDone] = useState<Decision>();
  const query = useStaffQuery<FarmerReports>("expert", `/farmer-reports?status=${onlyWaiting ? "waiting" : "all"}&page=${page}`);
  const action = useStaffAction("expert");
  const result = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);

  function show(change: () => void) {
    action.reset();
    setDone(undefined);
    setChosen(undefined);
    change();
  }

  function decide(id: string, choice: Choice) {
    setDone(undefined);
    setChosen(id); // stays open if the server refuses
    action.mutate(
      { path: `/farmer-reports/${id}/review`, body: choice },
      {
        onSuccess: () => {
          setDone(choice.decision);
          setChosen(undefined); // the next waiting report is on top
        },
        onSettled: () => result.current?.focus(),
      },
    );
  }

  return (
    <PageShell title={t("reports.title")} intro={t("reports.privacy")}>
      <div className="staff">
        <div className="actions" role="group" aria-label={t("reports.filter")}>
          {[false, true].map((value) => (
            <Button
              key={String(value)}
              look="soft"
              aria-pressed={onlyWaiting === value}
              onClick={() => show(() => (setOnlyWaiting(value), setPage(1)))}
            >
              {t(value ? "reports.onlyWaiting" : "reports.all")}
            </Button>
          ))}
        </div>
        <div ref={result} tabIndex={-1}>
          <Refusal panel="expert" about="report" error={action.error} />
          {done && <Notice kind="success">{t(`reports.done.${done}`)}</Notice>}
        </div>
        <Loaded query={query}>
          {({ reports, pests, ...pages }) => {
            const open = reports.find(({ id }) => id === chosen) ?? reports[0];
            return (
              <div className="staff-part">
                {!open && (
                  <EmptyState title={t(onlyWaiting ? "reports.noneWaiting" : "reports.none")}>
                    <p>{t("reports.noneBody")}</p>
                  </EmptyState>
                )}
                {open && (
                  <div className="staff-queue">
                    <ul className="staff-queue-list" aria-label={t("reports.list")}>
                      {reports.map((report) => (
                        <li key={report.id}>
                          <button
                            type="button"
                            aria-pressed={report.id === open.id}
                            onClick={() => {
                              show(() => setChosen(report.id));
                              // On a phone the open report stands below the list.
                              if (window.matchMedia?.("(max-width: 860px)").matches) detail.current?.focus();
                            }}
                          >
                            <span className="staff-queue-words" dir="auto">
                              {report.symptoms}
                            </span>
                            <span className="staff-note">
                              {report.district.name[language]}, {format.day(report.createdAt)}
                            </span>
                            <State mood={MOOD[report.status] ?? "wait"}>
                              {hasNewPhoto(report) ? t("reports.waitingAgain") : code("reports.status", report.status)}
                            </State>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="staff-report" ref={detail} tabIndex={-1} role="region" aria-label={t("reports.open")}>
                      <OpenReport
                        key={open.id}
                        report={open}
                        pests={pests}
                        busy={action.isPending}
                        onDecide={(choice) => decide(open.id, choice)}
                      />
                    </div>
                  </div>
                )}
                <Pager panel="expert" {...pages} onPage={(next) => show(() => setPage(next))} />
              </div>
            );
          }}
        </Loaded>
      </div>
    </PageShell>
  );
}

type OpenProps = { report: FarmerReport; pests: Pest[]; busy: boolean; onDecide: (choice: Choice) => void };

function OpenReport({ report, pests, busy, onDecide }: OpenProps) {
  const { t } = useTranslation(["expert", "common"]);
  const code = useCode("expert");
  const format = useFormat();
  const language = useLanguage();
  const [pest, setPest] = useState("");
  const [note, setNote] = useState("");
  const [needPest, setNeedPest] = useState(false);
  const choices = pests.filter(({ crop }) => crop === report.crop);
  const found = pests.find(({ id }) => id === report.confirmedPest)?.name[language] ?? report.confirmedPest;
  const crop = t(`common:crops.${report.crop}`, { defaultValue: report.crop });

  function send(decision: Decision) {
    if (decision === "confirmed" && !pest) return setNeedPest(true);
    return onDecide({ decision, ...(decision === "confirmed" && { pest }), ...(note.trim() && { note: note.trim() }) });
  }

  return (
    <Card className="form">
      {report.hasPhoto ? <ReportPhoto id={report.id} version={`${report.status} ${report.reviewedAt}`} /> : <p>{t("reports.noPhoto")}</p>}
      <div>
        <h2>
          {report.cropDay === null ? crop : t("reports.cropDay", { crop, day: report.cropDay })},{" "}
          {report.district.name[language]}
        </h2>
        <p className="staff-note">{t("reports.sent", { date: format.dateTime(report.createdAt) })}</p>
      </div>
      <p className="staff-words" dir="auto">
        {report.symptoms}
      </p>
      {hasNewPhoto(report) && (
        <div>
          <strong>{t("reports.newPhoto")}</strong>
          {report.note && (
            <p>
              {t("reports.noteWas")} <bdi>{report.note}</bdi>
            </p>
          )}
        </div>
      )}
      {report.status !== "waiting" && (
        <div>
          <State mood={MOOD[report.status] ?? "wait"}>{code("reports.status", report.status)}</State>
          {found && <p>{t("reports.found", { pest: found })}</p>}
          {report.note && (
            <p>
              {t("reports.noteWas")} <bdi>{report.note}</bdi>
            </p>
          )}
          {report.reviewedAt && <p className="staff-note">{t("decidedAt", { date: format.dateTime(report.reviewedAt) })}</p>}
        </div>
      )}
      {canDecide(report) && (
        <>
          {choices.length === 0 ? (
            <p>{t("reports.noChoices")}</p>
          ) : (
            <Field label={t("reports.what")} error={needPest && !pest ? t("reports.needPest") : undefined}>
              {(id, hintId) => (
                <select
                  id={id}
                  aria-describedby={hintId}
                  aria-invalid={needPest && !pest ? true : undefined}
                  value={pest}
                  onChange={(event) => setPest(event.target.value)}
                >
                  <option value="">{t("choose")}</option>
                  {choices.map(({ id: value, name }) => (
                    <option key={value} value={value}>
                      {name[language]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <TextField
            label={t("reports.note")}
            hint={t("reports.noteHint")}
            dir="auto"
            maxLength={200}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <div className="actions">
            {choices.length > 0 && (
              <Button busy={busy} onClick={() => send("confirmed")}>
                {t("reports.confirm")}
              </Button>
            )}
            <Button look="soft" busy={busy} onClick={() => send("not_confirmed")}>
              {t("reports.reject")}
            </Button>
            {report.status === "waiting" && (
              <Button look="soft" busy={busy} onClick={() => send("better_photo")}>
                {t("reports.askPhoto")}
              </Button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
