import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useSignedApi } from "../../app/useSignedApi";
import { Button, ErrorNotice, Notice, Skeleton, Table } from "../../components/ui";
import type { Field } from "../../features/fields/useFields";
import { useFormat } from "../../lib/format";
import { saveFile } from "../../lib/saveFile";
import { csv } from "./recordsFile";

type Count = {
  id: number;
  date: string;
  traps: number | null;
  moths: number | null;
  nights: number | null;
  part: "flowers" | "bolls" | null;
  checked: number | null;
  damaged: number | null;
  mothsPerTrap: number | null;
  damagePercent: number | null;
  limitsReached: ("moths" | "damage")[];
};
type Counts = { limits: { mothsPerTrap: number; damagePercent: number; confirmed: boolean }; counts: Count[] };

const SHOWN = 10;

function FieldCounts({ field }: { field: Field }) {
  const { t } = useTranslation("farmer");
  const format = useFormat();
  const call = useSignedApi();
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ["fields", "trap-counts", field.id],
    queryFn: () => call<Counts>(`/v1/fields/${field.id}/trap-counts`),
  });
  const show = (value: number | null, digits = 0) => (value === null ? "–" : format.number(value, digits));

  function download({ counts }: Counts) {
    const names = ["field", "date", "traps", "moths", "nights", "perTrap", "part", "checked", "damaged", "percent"];
    const rows = counts.map((count) => [
      field.name, count.date, count.traps, count.moths, count.nights, count.mothsPerTrap,
      count.part && t(`traps.${count.part}`), count.checked, count.damaged, count.damagePercent,
    ]);
    saveFile("kissan-connect-trap-counts.csv", csv([names.map((name) => t(`traps.column.${name}`)), ...rows]), "text/csv;charset=utf-8");
  }

  return (
    <div className="trap-counts">
      <h3 dir="auto">{field.name}</h3>
      {isPending && <Skeleton lines={3} />}
      {error && !data && <ErrorNotice error={error} onRetry={() => void refetch()} />}
      {data?.counts.length === 0 && <p className="lead-text">{t("traps.empty")}</p>}
      {data && data.counts.length > 0 && (
        <>
          {data.counts[0].limitsReached.length > 0 && (
            <Notice kind="warning">
              {t("traps.limit", { moths: format.number(data.limits.mothsPerTrap), percent: format.number(data.limits.damagePercent) })}{" "}
              {!data.limits.confirmed && t("traps.unconfirmed")}
            </Notice>
          )}
          <Table
            caption={`${t("traps.title")}: ${field.name}`}
            hideCaption
            stacked
            columns={[
              { key: "date", label: t("traps.column.date"), cell: (count) => format.date(count.date) },
              { key: "traps", label: t("traps.column.traps"), numeric: true, cell: (count) => show(count.traps) },
              { key: "moths", label: t("traps.column.moths"), numeric: true, cell: (count) => show(count.moths) },
              { key: "perTrap", label: t("traps.column.perTrap"), numeric: true, cell: (count) => show(count.mothsPerTrap, 1) },
              {
                key: "percent",
                label: t("traps.column.percent"),
                numeric: true,
                cell: (count) => (count.part ? `${show(count.damagePercent, 1)} (${t(`traps.${count.part}`)})` : "–"),
              },
            ]}
            rows={data.counts.slice(0, SHOWN)}
            rowKey={(count) => count.id}
          />
          {data.counts.length > SHOWN && <p className="source">{t("traps.more", { shown: SHOWN, total: data.counts.length })}</p>}
          <Button look="soft" onClick={() => download(data)}>
            {t("traps.download")}
          </Button>
        </>
      )}
    </div>
  );
}

/** What the farmer counted this season, for each cotton field. New counts are entered on the cotton page. */
export default function TrapCounts({ fields }: { fields: Field[] }) {
  const { t } = useTranslation("farmer");
  return (
    <section aria-labelledby="traps-title">
      <h2 id="traps-title">{t("traps.title")}</h2>
      {fields.map((field) => (
        <FieldCounts key={field.id} field={field} />
      ))}
      <div className="actions records-more">
        <Link className="button button-soft" to="/cotton">
          {t("traps.add")}
        </Link>
      </div>
    </section>
  );
}
