import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import { Component, useId, type ComponentProps, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../lib/api";
import "./ui.css";

export { Compare, type ComparePicture } from "./Compare";
export { Later, More } from "./Later";
export { PhotoFigure } from "./PhotoFigure";
export { photo, type PhotoName } from "./photos";
export { Table, type Column } from "./Table";

type HeaderProps = {
  title: string;
  intro?: ReactNode;
  /** Buttons or links that belong to the whole page. */
  actions?: ReactNode;
};

/** The title of a page or panel tab, with one short sentence below it. */
export function PageHeader({ title, intro, actions }: HeaderProps) {
  return (
    <header className="page-heading">
      <h1>{title}</h1>
      {intro && <p>{intro}</p>}
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}

/** A whole page with its title. Pages with full-width bands use PageHeader and Section instead. */
export function PageShell({ children, ...header }: HeaderProps & { children: ReactNode }) {
  return (
    <section className="wrap page">
      <PageHeader {...header} />
      {children}
    </section>
  );
}

/** A band over the full width of the page. `quiet` gives it the pale green background. */
export function Section({ quiet, children, ...props }: ComponentProps<"section"> & { quiet?: boolean }) {
  return (
    <section {...props} className={quiet ? "section is-mist" : "section"}>
      <div className="wrap">{children}</div>
    </section>
  );
}

const noticeIcons = { info: Info, success: Info, warning: TriangleAlert, error: CircleAlert };

/** A short message. An error is read aloud at once. */
export function Notice(props: { kind?: keyof typeof noticeIcons; children: ReactNode }) {
  const kind = props.kind ?? "info";
  const Icon = noticeIcons[kind];
  return (
    <div className={`notice notice-${kind}`} role={kind === "error" ? "alert" : "status"}>
      <Icon size={20} aria-hidden="true" />
      <div>{props.children}</div>
    </div>
  );
}

/** Translate an API error by its code; the English server text is the last resort. */
export function useErrorText() {
  const { t } = useTranslation();
  return (error: unknown) => {
    if (!(error instanceof ApiError)) return t("errors.unknown");
    return t(`errors.${error.code}`, { defaultValue: t("errors.unknown") });
  };
}

export function ErrorNotice({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  const text = useErrorText();
  return (
    <Notice kind="error">
      {text(error)}{" "}
      {onRetry && (
        <button type="button" className="link-button" onClick={onRetry}>
          {t("retry")}
        </button>
      )}
    </Notice>
  );
}

export type Level = "info" | "low" | "watch" | "warning" | "alert";

/** The level in words beside its colour. The colour only repeats the word. */
export function LevelChip({ level }: { level: Level }) {
  const { t } = useTranslation();
  return <span className={`level level-${level}`}>{t(`levels.${level}`)}</span>;
}

/** The former name of LevelChip. */
export const LevelTag = LevelChip;

/** A quiet pale green box inside a page. */
export function Card({ className = "", ...props }: ComponentProps<"div">) {
  return <div className={`card ${className}`} {...props} />;
}

type ButtonProps = ComponentProps<"button"> & {
  /** `sun` is for the one thing to notice on a page. `soft` with aria-pressed is a choice. */
  look?: "primary" | "soft" | "danger" | "sun";
  /** Something is on its way: the button cannot be pressed again. */
  busy?: boolean;
};

/** For a link that looks like a button use className="button button-primary" on the link. */
export function Button({ look = "primary", busy, className = "", children, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={`button button-${look} ${className}`}
      disabled={props.disabled || busy}
      aria-busy={busy || undefined}
    >
      {children}
    </button>
  );
}

type FieldProps = {
  label: string;
  hint?: string;
  /** What is wrong with the value. It is read aloud and shown below the input. */
  error?: string;
  /** Gets the id for the input and the id of the texts that describe it. */
  children: (id: string, hintId?: string) => ReactNode;
};

/** A label, its input and an optional hint. */
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const hintId = hint || error ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id, hintId)}
      {hintId && (
        <div id={hintId}>
          {hint && <small>{hint}</small>}
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** A Field with a plain input. It takes everything an <input> takes. */
export function TextField({
  label,
  hint,
  error,
  ...props
}: ComponentProps<"input"> & Pick<FieldProps, "label" | "hint" | "error">) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(id, hintId) => (
        <input {...props} id={id} aria-describedby={hintId} aria-invalid={error ? true : undefined} />
      )}
    </Field>
  );
}

/** Still grey bars in the place of something that is loading. */
export function Skeleton({ lines = 3 }: { lines?: number }) {
  const { t } = useTranslation();
  return (
    <div className="skeleton" role="status" aria-label={t("loading")}>
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} />
      ))}
    </div>
  );
}

/** Says honestly that there is nothing yet, and what to do next. */
export function EmptyState(props: { title: string; children?: ReactNode }) {
  return (
    <div className="empty-state">
      <svg viewBox="0 0 120 80" aria-hidden="true">
        <path d="M8 58 44 30 112 46 76 74Z" />
        <path d="m44 30 32 44M26 44l68 16M61 34 42 66" />
        <path className="empty-sprout" d="M60 40V18m0 8c-9 0-13-5-13-12 8 0 13 4 13 12Zm0-4c0-7 4-11 12-11 0 7-4 11-12 11Z" />
      </svg>
      <h2>{props.title}</h2>
      {props.children}
    </div>
  );
}

function CrashMessage() {
  const { t } = useTranslation();
  return (
    <div className="wrap page">
      <Notice kind="error">
        {t("errors.page")}{" "}
        <button type="button" className="link-button" onClick={() => window.location.reload()}>
          {t("reload")}
        </button>
      </Notice>
    </div>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <CrashMessage /> : this.props.children;
  }
}
