import { keepPreviousData, useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSignedApi } from "../../app/useSignedApi";
import { Button, ErrorNotice, Notice, Skeleton } from "../../components/ui";
import { ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import "./parts.css";

/** What the crop expert panel and the administrator panel share. The name is also the name of their words. */
export type StaffPanel = "expert" | "admin";
export type Words = { en: string; ur: string };

type Options<T> = { enabled?: boolean; /** Milliseconds until the next look, or false. */ poll?: (data?: T) => number | false };

/** Reads one address. All answers of a panel are kept together, so an action can refresh them all. */
export function useStaffQuery<T>(panel: StaffPanel, path: string, { enabled = true, poll }: Options<T> = {}) {
  const call = useSignedApi();
  return useQuery<T>({
    queryKey: [panel, path],
    enabled,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    refetchInterval: poll && ((query) => poll(query.state.data)),
    queryFn: ({ signal }) => call<T>(`/v1${path}`, { signal }),
  });
}

export type Action = { path: string; method?: "POST" | "PUT" | "PATCH"; body?: unknown };

/** Sends one decision. After the answer, also after a refusal, the panel is read again. */
export function useStaffAction(panel: StaffPanel) {
  const call = useSignedApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method = "POST", body }: Action) => call(`/v1${path}`, { method, body }),
    onSettled: () => client.invalidateQueries({ queryKey: [panel] }),
  });
}

/** The words for a code of the server. An unknown code is shown as it is. */
export function useCode(panel: StaffPanel) {
  const { t } = useTranslation([panel, "common"]);
  return (group: string, code: string) => {
    const words: unknown = t(`${group}.${code}`, { defaultValue: code, returnObjects: true });
    return typeof words === "string" ? words : code;
  };
}

/** Why the server refused. `about` picks the words that fit the thing it was about, such as a report. */
export function Refusal({ panel, about, error }: { panel: StaffPanel; about: string; error: unknown }) {
  const { t } = useTranslation([panel, "common"]);
  if (!error) return null;
  const code = error instanceof ApiError ? error.code : "unknown";
  const keys = [`refusals.${about}.${code}`, `refusals.${code}`, `common:errors.${code}`, "common:errors.unknown"];
  return <Notice kind="error">{t(keys)}</Notice>;
}

/** Waiting, failed with a way to try again, or the content. Old content stays while new is on its way. */
export function Loaded<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  return (
    <>
      {query.isError && <ErrorNotice error={query.error} onRetry={() => void query.refetch()} />}
      {query.data !== undefined ? children(query.data) : query.isPending && <Skeleton lines={6} />}
    </>
  );
}

export type Mood = "good" | "bad" | "wait";

/** A state in words. The colour only repeats it. */
export function State({ mood, children }: { mood: Mood; children: ReactNode }) {
  return <strong className={`staff-state is-${mood}`}>{children}</strong>;
}

/** Amounts by place, the largest first. The number stands beside its bar. */
export function Bars({ rows }: { rows: { key: string; name: string; value: number }[] }) {
  const format = useFormat();
  const most = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className="staff-bars">
      {rows.map(({ key, name, value }) => (
        <li key={key}>
          <span>{name}</span>
          <span className="staff-bar" aria-hidden="true">
            <span style={{ inlineSize: `${(value / most) * 100}%` }} />
          </span>
          <strong>{format.number(value)}</strong>
        </li>
      ))}
    </ul>
  );
}

type PagerProps = { panel: StaffPanel; page: number; pageSize: number; total: number; onPage: (page: number) => void };

export function Pager({ panel, page, pageSize, total, onPage }: PagerProps) {
  const { t } = useTranslation(panel);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1 && page === 1) return null;
  return (
    <nav className="actions staff-pager" aria-label={t("pager.label")}>
      <Button look="soft" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {t("pager.previous")}
      </Button>
      <span role="status">{t("pager.page", { page, pages })}</span>
      <Button look="soft" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {t("pager.next")}
      </Button>
    </nav>
  );
}

type ConfirmProps = {
  title: string;
  /** What will happen, in plain words. */
  text: string;
  /** The word on the button that does it. */
  action: string;
  onYes: () => void;
  onClose: () => void;
};

/** Asks before something that matters. Show it only while there is a question. */
export function Confirm({ title, text, action, onYes, onClose }: ConfirmProps) {
  const { t } = useTranslation("admin");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="confirm-dialog" aria-label={title} onClose={onClose}>
      <div className="form">
        <h2 dir="auto">{title}</h2>
        <p dir="auto">{text}</p>
        <div className="actions">
          <Button
            look="danger"
            onClick={() => {
              dialog.current?.close(); // gives the focus back to the button that asked
              onYes();
            }}
          >
            {action}
          </Button>
          <Button look="soft" onClick={() => dialog.current?.close()}>
            {t("cancel")}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
