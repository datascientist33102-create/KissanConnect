import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, EmptyState, PageShell, Table, TextField, type Column } from "../../components/ui";
import { Confirm, Loaded, Pager, Refusal, State, useCode, useStaffAction, useStaffQuery } from "../../features/adminpanel/parts";
import type { People as Answer, Person } from "../../features/adminpanel/types";
import { useLanguage } from "../../features/pests/usePests";

const ROLES = ["farmer", "reviewer", "admin"];

export default function People() {
  const { t } = useTranslation("admin");
  const code = useCode("admin");
  const language = useLanguage();
  const [typed, setTyped] = useState("");
  const [{ search, page }, setAsked] = useState({ search: "", page: 1 });
  const query = useStaffQuery<Answer>("admin", `/admin/users?${new URLSearchParams({ q: search, page: String(page) })}`);

  // One question for the server after the typing stops, not one for each letter.
  useEffect(() => {
    const timer = setTimeout(() => setAsked((old) => (old.search === typed.trim() ? old : { search: typed.trim(), page: 1 })), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const columns: Column<Person>[] = [
    { key: "name", label: t("people.name"), cell: ({ name }) => <span dir="auto">{name ?? t("people.noName")}</span> },
    { key: "phone", label: t("people.phone"), cell: ({ phone }) => (phone ? <bdi dir="ltr">{phone}</bdi> : t("people.none")) },
    { key: "district", label: t("people.district"), cell: ({ district }) => district?.[language] ?? t("people.none") },
    {
      key: "access",
      label: t("people.access"),
      cell: (person) =>
        person.isYou ? (
          <span>
            <strong>{code("roles", person.role)}</strong> <span className="staff-note">{t("people.you")}</span>
          </span>
        ) : (
          <Access person={person} />
        ),
    },
  ];

  return (
    <PageShell title={t("tabs.people")} intro={t("people.intro")}>
      <div className="staff">
        <div className="toolbar">
          <TextField label={t("people.search")} type="search" dir="auto" maxLength={80} value={typed} onChange={(event) => setTyped(event.target.value)} />
        </div>
        <Loaded query={query}>
          {({ users, ...pages }) => (
            <div aria-busy={query.isPlaceholderData}>
              <p role="status">{t("people.found", { count: pages.total })}</p>
              {users.length === 0 ? (
                <EmptyState title={t("people.nobody")} />
              ) : (
                <Table caption={t("tabs.people")} hideCaption stacked columns={columns} rows={users} rowKey={({ id }) => id} />
              )}
              <Pager panel="admin" {...pages} onPage={(next) => setAsked({ search, page: next })} />
            </div>
          )}
        </Loaded>
        <section className="staff-part">
          <h2>{t("people.can")}</h2>
          <ul className="plain-list">
            {ROLES.map((role) => (
              <li key={role}>
                <strong>{t(`roles.${role}`)}</strong>
                <br />
                {t(`people.canDo.${role}`)}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </PageShell>
  );
}

/** The role and the state of one account. A change is sent only after the question is answered. */
function Access({ person }: { person: Person }) {
  const { t } = useTranslation("admin");
  const code = useCode("admin");
  const action = useStaffAction("admin");
  const [question, setQuestion] = useState<"pause" | { role: string }>();
  const name = person.name ?? t("people.thisPerson");
  const role = typeof question === "object" ? question.role : person.role;
  const change = (body: { role?: string; paused?: boolean }) =>
    action.mutate({ path: `/admin/users/${person.id}`, method: "PATCH", body });

  return (
    <div className="form">
      <div className="actions">
        <select
          aria-label={t("people.roleOf", { name })}
          value={role}
          disabled={action.isPending}
          onChange={(event) => setQuestion({ role: event.target.value })}
        >
          {(ROLES.includes(person.role) ? ROLES : [person.role, ...ROLES]).map((value) => (
            <option key={value} value={value}>
              {code("roles", value)}
            </option>
          ))}
        </select>
        <State mood={person.paused ? "bad" : "good"}>{t(person.paused ? "people.paused" : "people.active")}</State>
        <Button
          look="soft"
          busy={action.isPending}
          aria-label={t(person.paused ? "people.allowName" : "people.pauseName", { name })}
          onClick={() => (person.paused ? change({ paused: false }) : setQuestion("pause"))}
        >
          {t(person.paused ? "people.allow" : "people.pause")}
        </Button>
      </div>
      {action.isSuccess && (
        <span className="staff-note" role="status">
          {t("people.saved")}
        </span>
      )}
      <Refusal panel="admin" about="person" error={action.error} />
      {question && (
        <Confirm
          title={question === "pause" ? t("people.pauseTitle", { name }) : t("people.roleTitle", { name, role: code("roles", role) })}
          text={question === "pause" ? t("people.pauseText") : `${t(`people.roleText.${role}`)} ${t("people.roleLogged")}`}
          action={t(question === "pause" ? "people.pause" : "people.changeRole")}
          onYes={() => change(question === "pause" ? { paused: true } : { role })}
          onClose={() => setQuestion(undefined)}
        />
      )}
    </div>
  );
}
