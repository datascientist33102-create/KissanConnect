import type { Alert } from "../../features/alerts/useAlerts";
import { outlook, RUST } from "../../features/fields/testKit";
import { readRisk, type Risk } from "../../features/pests/useOutlook";
import type { PestReport } from "../../features/pests/usePests";
import { planWeek, type Known, type WatchedField } from "./week";

const NOW = Date.parse("2026-12-28T06:00:00Z");
const risk = (...scores: (number | null)[]) => readRisk(outlook(scores), false);
const field = (id: string, risk?: Risk, sown = true): WatchedField => ({ id, name: `Field ${id}`, sown, risk });
const alert = (more: Partial<Alert> = {}): Alert => ({
  id: "x1", field: { id: "a", name: "Field a" }, category: "crop_health", subject: "stress", level: "warning",
  createdAt: "2026-12-27T03:00:00Z", read: true, feedback: null,
  text: { title: "", body: "", steps: [], confidence: "", disclaimer: "", byModel: false }, ...more,
});
const report = { id: "r1", fieldId: "a", status: "needs_photo" } as PestReport;
const plan = (more: Partial<Known>) => planWeek({ fields: [], alerts: [], reports: [], now: NOW, ...more });
const kinds = (more: Partial<Known>) => plan(more).steps.map((step) => ("level" in step ? step.level : step.kind));

test("the most urgent comes first: alert, warning, watch, photo, sowing date", () => {
  const fields = [field("a", { why: "no_sowing_date" }, false), field("b", risk(30)), field("c", risk(60)), field("d", risk(20, 90))];
  expect(kinds({ fields, reports: [report] })).toEqual(["alert", "warning", "watch", "photo", "sowing"]);
  expect(plan({ fields }).top).toMatchObject({ kind: "risk", field: { id: "d" }, pest: { id: RUST.id }, date: "2026-12-29", score: 90 });
  expect(plan({ fields: [fields[0]], reports: [report] }).top.kind).toBe("photo");
  expect(plan({ fields: [fields[0]] }).top.kind).toBe("sowing");
});

test("of two fields with the same level the higher score comes first", () => {
  expect(plan({ fields: [field("a", risk(55)), field("b", risk(70))] }).top).toMatchObject({ field: { id: "b" } });
});

test("without a field the first thing is to add one", () => {
  expect(plan({}).top.kind).toBe("field");
});

test("quiet needs a known low risk in every field", () => {
  expect(plan({ fields: [field("a", risk(10, 20))] })).toEqual({ top: { kind: "quiet" }, steps: [] });
});

test.each<[string, Risk | undefined]>([
  ["a gap in the weather", risk(10, null)],
  ["old weather", readRisk(outlook([10], { old: true }), false)],
  ["a crop without rules", { why: "crop_not_covered" }],
  ["a basic district", { why: "basic" }],
  ["a risk that could not be loaded", undefined],
])("%s is unknown, never quiet", (_, unknown) => {
  const { top } = plan({ fields: [field("a", risk(10)), field("b", unknown)] });
  expect(top).toMatchObject({ kind: "unknown", fields: [{ id: "b" }] });
});

test("alerts or reports that could not be loaded are never quiet", () => {
  const fields = [field("a", risk(10))];
  expect(plan({ fields, alerts: undefined }).top).toEqual({ kind: "unknown", fields: [] });
  expect(plan({ fields, reports: undefined }).top).toEqual({ kind: "unknown", fields: [] });
});

test("a recent alert about the crop counts with its level", () => {
  const fields = [field("a", risk(30))];
  expect(kinds({ fields, alerts: [alert()] })).toEqual(["warning", "watch"]);
  expect(kinds({ fields, alerts: [alert({ level: "info" })] })).toEqual(["watch", "answer"]);
});

test("an answered, old or repeated alert is left out", () => {
  const fields = [field("a", risk(10))];
  expect(plan({ fields, alerts: [alert({ feedback: "helpful" }), alert({ id: "x0" })] }).top.kind).toBe("quiet");
  expect(plan({ fields, alerts: [alert({ createdAt: "2026-12-20T03:00:00Z" })] }).top.kind).toBe("quiet");
  expect(plan({ fields, alerts: [alert(), alert({ id: "x0" })] }).steps).toHaveLength(1);
});

test("the risk of today replaces a pest alert, which then only waits for an answer", () => {
  const rust = alert({ category: "disease_forecast", subject: RUST.id });
  const known = plan({ fields: [field("a", risk(10))], alerts: [rust] });
  expect(known.top.kind).toBe("quiet");
  expect(known.steps.map(({ kind }) => kind)).toEqual(["answer"]);
  expect(plan({ fields: [field("a")], alerts: [rust] }).top.kind).toBe("alert");
});

test("a photo request for a field that is gone cannot be done", () => {
  expect(kinds({ fields: [field("b", risk(10))], reports: [report] })).toEqual([]);
});
