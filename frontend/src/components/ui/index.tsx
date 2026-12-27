import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import { Component, useId, type ComponentProps, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../lib/api";
import "./ui.css";

export function PageShell(props: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section className="wrap page">
      <header className="page-heading">
        <h1>{props.title}</h1>
        {props.intro && <p>{props.intro}</p>}
      </header>
      {props.children}
    </section>
  );
}

const noticeIcons = { info: Info, success: Info, warning: TriangleAlert, error: CircleAlert };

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

/** The level in words. Colour only repeats it. */
export function LevelTag({ level }: { level: Level }) {
  const { t } = useTranslation();
  return <span className={`level level-${level}`}>{t(`levels.${level}`)}</span>;
}

export function Card({ className = "", ...props }: ComponentProps<"div">) {
  return <div className={`card ${className}`} {...props} />;
}

type ButtonProps = ComponentProps<"button"> & { look?: "primary" | "soft" | "danger"; busy?: boolean };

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

type FieldProps = { label: string; hint?: string; children: (id: string, hintId?: string) => ReactNode };

export function Field({ label, hint, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id, hintId)}
      {hint && <small id={hintId}>{hint}</small>}
    </div>
  );
}

export function TextField({
  label,
  hint,
  ...props
}: ComponentProps<"input"> & { label: string; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      {(id, hintId) => <input {...props} id={id} aria-describedby={hintId} />}
    </Field>
  );
}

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
