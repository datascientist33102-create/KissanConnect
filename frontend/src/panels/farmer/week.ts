import { PEST_CATEGORIES, type Alert } from "../../features/alerts/useAlerts";
import type { Risk, RiskLevel, Unknown } from "../../features/pests/useOutlook";
import type { Pest, PestReport } from "../../features/pests/usePests";

/** `risk` is undefined when it could not be loaded. */
export type WatchedField = { id: string; name: string; sown: boolean; risk?: Risk };
type Raised = Exclude<RiskLevel, "low">;
export type Step =
  | { kind: "risk"; level: Raised; field: WatchedField; pest: Pest; date: string; score: number }
  | { kind: "alert"; level: Raised; alert: Alert }
  | { kind: "photo"; report: PestReport; field: WatchedField }
  | { kind: "sowing"; field: WatchedField }
  | { kind: "field" }
  | { kind: "answer"; alert: Alert };
export type Top =
  | Exclude<Step, { kind: "answer" }>
  | { kind: "unknown"; fields: { name: string; id: string; why?: Unknown }[] }
  | { kind: "quiet" };
/** A list that could not be loaded is undefined: something urgent may hide in it. */
export type Known = { fields: WatchedField[]; alerts?: Alert[]; reports?: PestReport[]; now: number };

const RECENT = 7 * 86_400_000;
const RAISED: Record<Raised, number> = { alert: 0, warning: 1, watch: 2 };
const ORDER = { photo: 3, sowing: 4, field: 5, answer: 6 };
const rank = (step: Step) => ("level" in step ? RAISED[step.level] : ORDER[step.kind]);
const isRaised = (level: string): level is Raised => level in RAISED;

/**
 * What the farmer can do this week, the most urgent first, and the one thing to show on top.
 * All is called quiet only when the risk of every field is known and low.
 */
export function planWeek({ fields, alerts, reports, now }: Known): { top: Top; steps: Step[] } {
  const steps: Step[] = [];
  for (const field of fields) {
    const peak = field.risk?.peak;
    if (peak && isRaised(peak.level))
      steps.push({ kind: "risk", level: peak.level, field, pest: peak.pest, date: peak.day.date, score: peak.day.score ?? 0 });
    if (!field.sown) steps.push({ kind: "sowing", field });
  }

  // The newest comes first, so an older alert about the same thing is left out.
  const seen = new Set<string>();
  for (const alert of alerts ?? []) {
    const about = `${alert.field.id} ${alert.category} ${alert.subject}`;
    if (now - Date.parse(alert.createdAt) > RECENT || seen.has(about)) continue;
    seen.add(about);
    if (alert.feedback) continue;
    // The risk of today is newer than a pest alert of last week, so then only the answer is missing.
    const known = PEST_CATEGORIES.includes(alert.category) && fields.some(({ id, risk }) => id === alert.field.id && risk?.peak);
    if (!known && isRaised(alert.level)) steps.push({ kind: "alert", level: alert.level, alert });
    else if (!steps.some(({ kind }) => kind === "answer")) steps.push({ kind: "answer", alert });
  }

  for (const report of reports ?? []) {
    const field = fields.find(({ id }) => id === report.fieldId);
    if (report.status === "needs_photo" && field) steps.push({ kind: "photo", report, field });
  }
  if (!fields.length) steps.push({ kind: "field" });

  const score = (step: Step) => (step.kind === "risk" ? step.score : 0);
  steps.sort((a, b) => rank(a) - rank(b) || score(b) - score(a));

  const first = steps[0];
  if (first && first.kind !== "answer") return { top: first, steps };
  const unknown = fields.filter(({ risk }) => !risk?.peak).map(({ id, name, risk }) => ({ id, name, why: risk?.why }));
  const allKnown = !unknown.length && alerts && reports;
  return { top: allKnown ? { kind: "quiet" } : { kind: "unknown", fields: unknown }, steps };
}
