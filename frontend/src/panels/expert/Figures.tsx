import { useState } from "react";
import { useTranslation } from "react-i18next";
import DistrictOptions from "../../components/DistrictOptions";
import { Button, EmptyState, Field, Notice, PageShell, Table, type Column } from "../../components/ui";
import { Loaded, Refusal, State, useCode, useStaffAction, useStaffQuery } from "../../features/adminpanel/parts";
import type { FigureRow, WeeklyReport } from "../../features/review/types";
import { useDistricts } from "../../lib/district";
import { useFormat } from "../../lib/format";

/** The figures that every report should have. A column that could not be read is shown, not left out. */
const EXPECTED = ["spots", "yellow_rust_pct", "aphid_above_etl_pct"];

export default function Figures() {
  const { t } = useTranslation("expert");
  const query = useStaffQuery<{ reports: WeeklyReport[] }>("expert", "/weekly-figures");
  return (
    <PageShell title={t("figures.title")} intro={t("figures.intro")}>
      <div className="staff">
        <Loaded query={query}>
          {({ reports }) =>
            reports.length === 0 ? (
              <EmptyState title={t("figures.none")}>
                <p>{t("figures.noneBody")}</p>
              </EmptyState>
            ) : (
              reports.map((report) => <Report key={report.id} report={report} />)
            )
          }
        </Loaded>
      </div>
    </PageShell>
  );
}

function Report({ report }: { report: WeeklyReport }) {
  const { t } = useTranslation(["expert", "common"]);
  const code = useCode("expert");
  const format = useFormat();
  const { nameOf } = useDistricts();
  const [chosen, setChosen] = useState<Record<number, string>>({});
  const waiting = report.rows.filter(({ status }) => status === "pending").length;
  const [open] = useState(waiting > 0); // does not close by itself after the last decision
  const measures = [...new Set([...EXPECTED, ...report.rows.flatMap(({ values }) => Object.keys(values))])];
  const title = t("figures.week", {
    crop: t(`common:crops.${report.crop}`, { defaultValue: report.crop }),
    from: format.date(report.weekStart),
    to: format.date(report.weekEnd),
  });
  const columns: Column<FigureRow>[] = [
    {
      key: "district",
      label: t("figures.district"),
      cell: (row) =>
        row.districtId ? (
          nameOf(row.districtId) || row.districtName || row.districtId
        ) : row.status === "pending" ? (
          <Field label={t("figures.unknown", { name: row.districtName || t("figures.blank") })}>
            {(id) => (
              <select id={id} value={chosen[row.id] ?? ""} onChange={(event) => setChosen({ ...chosen, [row.id]: event.target.value })}>
                <option value="">{t("choose")}</option>
                <DistrictOptions />
              </select>
            )}
          </Field>
        ) : (
          row.districtName || t("figures.blank")
        ),
    },
    ...measures.map((measure) => ({
      key: measure,
      label: code("figures.measures", measure),
      cell: ({ values }: FigureRow) => {
        const value = values[measure];
        if (value === undefined || value === null) return <span className="staff-note">{t("figures.missing")}</span>;
        return <bdi>{format.number(value, 2) + (measure.endsWith("_pct") ? "%" : "")}</bdi>;
      },
    })),
    { key: "decision", label: t("decision"), cell: (row) => <Decision row={row} districtId={chosen[row.id]} /> },
  ];
  return (
    <details open={open}>
      <summary>
        <bdi>{title}</bdi> <State mood={waiting ? "wait" : "good"}>{waiting ? t("figures.waiting", { count: waiting }) : t("figures.finished")}</State>
      </summary>
      {report.sourceUrl.startsWith("https://") ? (
        <a href={report.sourceUrl} target="_blank" rel="noreferrer">
          {t("figures.original")}
        </a>
      ) : (
        <p className="staff-note">{t("figures.fromFile")}</p>
      )}
      {report.problems.length > 0 && (
        <Notice kind="warning">
          {t("figures.problems")}
          <ul lang="en" dir="ltr">
            {report.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </Notice>
      )}
      <Table caption={title} hideCaption stacked columns={columns} rows={report.rows} rowKey={(row) => row.id} />
    </details>
  );
}

function Decision({ row, districtId }: { row: FigureRow; districtId?: string }) {
  const { t } = useTranslation("expert");
  const code = useCode("expert");
  const action = useStaffAction("expert");
  const [needDistrict, setNeedDistrict] = useState(false);
  const unknown = !row.districtId && !districtId;

  function send(decision: "approved" | "rejected") {
    if (decision === "approved" && unknown) return setNeedDistrict(true);
    return action.mutate({
      path: `/weekly-figures/${row.id}/review`,
      body: { decision, ...(!row.districtId && districtId && { districtId }) },
    });
  }

  return (
    <div className="form">
      {row.status === "pending" ? (
        <div className="actions">
          <Button busy={action.isPending} onClick={() => send("approved")}>
            {t("figures.approve")}
          </Button>
          <Button look="soft" busy={action.isPending} onClick={() => send("rejected")}>
            {t("figures.reject")}
          </Button>
        </div>
      ) : (
        <span role="status">
          <State mood={row.status === "approved" ? "good" : "bad"}>{code("figures.status", row.status)}</State>
        </span>
      )}
      {needDistrict && unknown && <Notice kind="error">{t("refusals.district_needed")}</Notice>}
      <Refusal panel="expert" about="row" error={action.error} />
    </div>
  );
}
