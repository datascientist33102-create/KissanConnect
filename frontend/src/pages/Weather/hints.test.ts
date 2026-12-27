import type { ForecastDay } from "../../lib/district";
import { farmHints } from "./hints";

const day = (date: string, changes: Partial<ForecastDay> = {}): ForecastDay => ({
  date,
  minC: 10,
  maxC: 25,
  rainMm: 0,
  rainChance: 0,
  windKmh: 10,
  code: 0,
  ...changes,
});
const keys = (days: ForecastDay[]) => farmHints(days).map((hint) => hint.key);

test("a calm dry week only mentions irrigation planning", () => {
  expect(keys([day("2026-12-27"), day("2026-12-28")])).toEqual(["dry"]);
});

test("each hazard names its worst day", () => {
  const days = [day("2026-12-27", { minC: 2 }), day("2026-12-28", { minC: 0, rainMm: 22, windKmh: 55 })];
  expect(farmHints(days)).toEqual([
    { key: "frost", day: "2026-12-28", value: 0 },
    { key: "rain", day: "2026-12-28", value: 22 },
    { key: "wind", day: "2026-12-28", value: 55 },
  ]);
});

test("missing rain figures never become a dry-week claim", () => {
  expect(keys([day("2026-12-27", { rainMm: null })])).toEqual(["missing"]);
  expect(keys([])).toEqual([]);
});

test("a week without a hazard or a dry spell says so", () => {
  expect(keys([day("2026-12-27", { rainMm: 4 }), day("2026-12-28")])).toEqual(["none"]);
});
