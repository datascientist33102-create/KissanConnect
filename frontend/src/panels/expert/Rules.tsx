import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, EmptyState, Field, Notice, PageShell, Table, type Column } from "../../components/ui";
import { Loaded, Refusal, State, useCode, useStaffAction, useStaffQuery } from "../../features/adminpanel/parts";
import { useLanguage } from "../../features/pests/usePests";
import type { Rule } from "../../features/review/types";
import { useFormat } from "../../lib/format";

/** Every value behind the warnings. An expert confirms it or says what has to change; no number changes here. */
export default function Rules() {
  const { t } = useTranslation("expert");
  const query = useStaffQuery<{ rules: Rule[] }>("expert", "/rules");
  return (
    <PageShell title={t("rules.title")} intro={t("rules.intro")}>
      <div className="staff">
        <Loaded query={query}>
          {({ rules }) =>
            rules.length === 0 ? (
              <EmptyState title={t("rules.none")} />
            ) : (
              grouped(rules).map((group) => <Group key={`${group[0].crop} ${group[0].group.en}`} rules={group} />)
            )
          }
        </Loaded>
      </div>
    </PageShell>
  );
}

function grouped(rules: Rule[]) {
  const groups = new Map<string, Rule[]>();
  for (const rule of rules) {
    const key = `${rule.crop} ${rule.group.en}`;
    groups.set(key, [...(groups.get(key) ?? []), rule]);
  }
  return [...groups.values()];
}

function Group({ rules }: { rules: Rule[] }) {
  const { t } = useTranslation(["expert", "common"]);
  const language = useLanguage();
  const [{ crop, group }] = rules;
  const waiting = rules.filter(({ status }) => status === "waiting").length;
  const title = `${t(`common:crops.${crop}`, { defaultValue: crop })}: ${group[language]}`;
  const columns: Column<Rule>[] = [
    { key: "label", label: t("rules.value"), cell: ({ label }) => label[language] },
    { key: "value", label: t("rules.now"), cell: ({ value }) => <span dir="auto">{value[language]}</span> },
    {
      key: "source",
      label: t("rules.source"),
      cell: ({ source }) =>
        !source ? (
          <State mood="wait">{t("rules.noSource")}</State>
        ) : source.url.startsWith("https://") ? (
          <a href={source.url} target="_blank" rel="noreferrer" dir="auto">
            {source.name}
          </a>
        ) : (
          <span dir="auto">{source.name}</span>
        ),
    },
    ...(rules.some(({ toSettle }) => toSettle)
      ? [{ key: "settle", label: t("rules.settle"), cell: ({ toSettle }: Rule) => toSettle?.[language] ?? t("rules.nothingToSettle") }]
      : []),
    { key: "decision", label: t("decision"), cell: (rule) => <Decision rule={rule} /> },
  ];
  return (
    <section className="staff-part">
      <h2>{title}</h2>
      <p className="staff-note">{waiting ? t("rules.waiting", { count: waiting, total: rules.length }) : t("rules.allDecided")}</p>
      {crop === "cotton" && <Notice>{t("rules.cotton")}</Notice>}
      <Table caption={title} hideCaption stacked columns={columns} rows={rules} rowKey={(rule) => rule.id} />
    </section>
  );
}

function Decision({ rule }: { rule: Rule }) {
  const { t } = useTranslation("expert");
  const code = useCode("expert");
  const format = useFormat();
  const language = useLanguage();
  const action = useStaffAction("expert");
  const [again, setAgain] = useState(false);
  const [writing, setWriting] = useState(false);
  const { status, review } = rule;

  function send(decision: "confirmed" | "needs_change", comment?: string) {
    action.mutate(
      { path: `/rules/${encodeURIComponent(rule.id)}/review`, body: { decision, version: rule.version, comment } },
      {
        onSuccess: () => {
          setAgain(false);
          setWriting(false);
        },
      },
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const comment = String(new FormData(event.currentTarget).get("comment")).trim();
    if (comment) send("needs_change", comment);
  }

  return (
    <div className="form">
      {status !== "waiting" && (
        <div role="status">
          <State mood={status === "confirmed" ? "good" : "bad"}>{code("rules.status", status)}</State>
          {review && (
            <span className="staff-note">
              {t(review.byYou ? "rules.byYou" : "rules.byOther", { date: format.date(review.at) })}
            </span>
          )}
          {review?.comment && (
            <p className="staff-words" dir="auto">
              {review.comment}
            </p>
          )}
        </div>
      )}
      {status !== "waiting" && !again ? (
        <button type="button" className="link-button" onClick={() => setAgain(true)}>
          {t("rules.again")}
        </button>
      ) : writing ? (
        <form className="form" onSubmit={submit}>
          <Field label={t("rules.comment", { value: rule.label[language] })}>
            {(id) => <textarea id={id} name="comment" dir="auto" rows={3} maxLength={500} required autoFocus />}
          </Field>
          <div className="actions">
            <Button type="submit" busy={action.isPending}>
              {t("rules.send")}
            </Button>
            <Button look="soft" onClick={() => setWriting(false)}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <div className="actions">
          <Button busy={action.isPending} onClick={() => send("confirmed")}>
            {t("rules.confirm")}
          </Button>
          <Button look="soft" busy={action.isPending} onClick={() => setWriting(true)}>
            {t("rules.change")}
          </Button>
        </div>
      )}
      <Refusal panel="expert" about="rule" error={action.error} />
    </div>
  );
}
