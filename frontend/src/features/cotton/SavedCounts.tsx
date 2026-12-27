import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ErrorNotice, LevelChip, Skeleton, Table } from "../../components/ui";
import { useFormat } from "../../lib/format";
import type { Field } from "../fields/useFields";
import { averages } from "./count";
import { useDeleteCount, useTrapCounts, type Count, type FieldCounts } from "./useCotton";

const SHOWN = 10;

/** The level that the counts of this field give. No level is never the same as a low one. */
function FieldLevel({ risk, limits }: Pick<FieldCounts, "risk" | "limits">) {
  const { t } = useTranslation("cotton");
  if (risk.level === "alert")
    return (
      <div className="count-result">
        <LevelChip level="alert" />
        <p>{t("saved.reached")}</p>
        {!limits.confirmed && <p>{t("count.unconfirmed")}</p>}
      </div>
    );
  return <p>{t(risk.basedOn.length ? "saved.below" : "saved.noCount")}</p>;
}

/** The counts of the present season in one field, newest first. */
export default function SavedCounts({ field }: { field: Field }) {
  const { t } = useTranslation("cotton");
  const format = useFormat();
  const { data, error, isPending, refetch } = useTrapCounts(field.id);
  const remove = useDeleteCount();
  const dialog = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState<Count>();
  const [all, setAll] = useState(false);
  const missing = t("saved.notCounted");

  function ask(count: Count) {
    remove.reset();
    setChosen(count);
    dialog.current?.showModal();
  }

  const moths = (count: Count) => {
    const { perTrap } = averages(count);
    if (perTrap === null) return missing;
    return t("saved.mothsIn", {
      moths: format.number(count.moths!),
      traps: format.number(count.traps!),
      nights: count.nights ?? "–",
      value: format.number(perTrap, 2),
    });
  };
  const damage = (count: Count) => {
    const { percent } = averages(count);
    if (percent === null) return missing;
    return t(`saved.damaged.${count.part}`, {
      damaged: format.number(count.damaged!),
      checked: format.number(count.checked!),
      value: format.number(percent, 2),
    });
  };

  return (
    <div className="saved-counts">
      <h2 id="saved-title">
        {t("saved.title")} <bdi>{field.name}</bdi>
      </h2>
      {isPending && <Skeleton lines={3} />}
      {error && !data && <ErrorNotice error={error} onRetry={() => void refetch()} />}
      {data && <FieldLevel risk={data.risk} limits={data.limits} />}
      {data?.counts.length === 0 && <p className="lead-text">{t("saved.empty")}</p>}
      {data && data.counts.length > 0 && (
        <Table
          caption={`${t("saved.title")} ${field.name}`}
          hideCaption
          stacked
          columns={[
            { key: "date", label: t("table.date"), cell: (count) => format.date(count.date) },
            { key: "moths", label: t("saved.moths"), cell: moths },
            { key: "damage", label: t("saved.damage"), cell: damage },
            {
              key: "limit",
              label: t("saved.limit"),
              cell: (count) => t(count.limitsReached.length ? "saved.isReached" : "saved.isBelow"),
            },
            {
              key: "delete",
              label: t("saved.change"),
              cell: (count) => (
                <Button
                  look="danger"
                  aria-label={t("saved.deleteOf", { date: format.date(count.date) })}
                  onClick={() => ask(count)}
                >
                  {t("saved.delete")}
                </Button>
              ),
            },
          ]}
          rows={all ? data.counts : data.counts.slice(0, SHOWN)}
          rowKey={(count) => count.id}
        />
      )}
      {data && data.counts.length > SHOWN && !all && (
        <Button look="soft" onClick={() => setAll(true)}>
          {t("saved.all", { n: data.counts.length })}
        </Button>
      )}
      <dialog ref={dialog} className="confirm-dialog" aria-labelledby="delete-count">
        <div className="form">
          <h2 id="delete-count">{t("saved.delete")}</h2>
          <p>{chosen && t("saved.confirm", { date: format.date(chosen.date) })}</p>
          {remove.isError && <ErrorNotice error={remove.error} />}
          <div className="actions">
            <Button
              look="danger"
              busy={remove.isPending}
              onClick={() =>
                chosen &&
                remove.mutate({ fieldId: field.id, countId: chosen.id }, { onSuccess: () => dialog.current?.close() })
              }
            >
              {t("saved.delete")}
            </Button>
            <Button look="soft" onClick={() => dialog.current?.close()}>
              {t("saved.keep")}
            </Button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
