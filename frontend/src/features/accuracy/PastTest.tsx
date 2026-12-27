import { useTranslation } from "react-i18next";
import { Table } from "../../components/ui";
import { useFormat } from "../../lib/format";
import { useLanguage } from "../pests/usePests";
import past from "./backtest.json";

/** The dated test on past weather, copied from docs/BACKTEST.md. It is no result from the field. */
export default function PastTest() {
  const { t } = useTranslation("accuracy");
  const format = useFormat();
  const language = useLanguage();
  const [first, second] = past.weekEnds.map(format.date);
  type Row = (typeof past.pests)[number];
  const count = (key: string, value: (row: Row) => number) => ({
    key,
    label: t(`past.${key}`),
    numeric: true,
    cell: (row: Row) => format.number(value(row), 3),
  });
  return (
    <>
      <h2 id="past-title">{t("past.title", { date: format.date(past.ranOn) })}</h2>
      <p className="lead-text">{t("past.body", { first, second })}</p>
      <p>{t("past.verdict")}</p>
      <Table
        caption={t("past.table")}
        hideCaption
        columns={[
          { key: "pest", label: t("pest"), cell: (row) => row.name[language] },
          count("cases", (row) => row.cases),
          count("found", (row) => row.found),
          count("watch", (row) => row.watch.flagged),
          count("watchRight", (row) => row.watch.correct),
          count("warning", (row) => row.warning.flagged),
          count("brier", (row) => row.brier),
          count("reference", (row) => row.reference),
        ]}
        rows={past.pests}
        rowKey={(row) => row.id}
      />
      <p className="source">
        {t("past.source", { version: past.ruleVersion })}{" "}
        <a href={past.findings.url} target="_blank" rel="noreferrer">
          <bdi>{past.findings.name}</bdi>
        </a>{" "}
        {t("past.weather")}{" "}
        <a href={past.weather.url} target="_blank" rel="noreferrer">
          <bdi>{past.weather.name}</bdi>
        </a>
      </p>
    </>
  );
}
