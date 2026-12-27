import { outlook } from "../fields/testKit";
import { readRisk } from "./useOutlook";

test("the highest coming day gives the level", () => {
  const { peak } = readRisk(outlook([34, 66, 48]), false);
  expect(peak).toMatchObject({ level: "warning", pest: { id: "yellow_rust" }, day: { date: "2026-12-29" } });
});

test("a quiet week is low only when every day is known", () => {
  expect(readRisk(outlook([5, 9, 3]), false).peak?.level).toBe("low");
  expect(readRisk(outlook([5, null, 3]), false)).toEqual({ why: "no_weather" });
  // A high day is worth knowing even when another day is missing.
  expect(readRisk(outlook([5, null, 60]), false).peak?.level).toBe("warning");
});

test("without a sound basis the risk is unknown, never low", () => {
  expect(readRisk(outlook([5, 9]), true)).toEqual({ why: "basic" });
  expect(readRisk(outlook([5, 9], { old: true }), false)).toEqual({ why: "old" });
  expect(readRisk(outlook([null, null]), false)).toEqual({ why: "no_weather" });
  expect(readRisk(outlook([]), false)).toEqual({ why: "not_ready" });
  for (const reason of ["crop_not_covered", "no_sowing_date", "not_ready"] as const)
    expect(readRisk(outlook([], { reason }), false)).toEqual({ why: reason });
});
