import { render, screen } from "@testing-library/react";
import { loadWords, setLanguage, startI18n } from "../../lib/i18n";
import type { WeakArea, WeakAreasFacts } from "./useSurveys";
import WeakAreas from "./WeakAreas";

beforeAll(async () => {
  await startI18n("en");
  await loadWords("survey");
});
afterEach(() => setLanguage("en"));

const spread = { p10: 0.41, p90: 0.78 };
const area = (direction: string, more: Partial<WeakArea> = {}): WeakArea => ({
  direction, sharePercent: 14, ndvi: 0.4, belowMiddle: 0.24, ...more,
});
const found = (...areas: WeakArea[]): WeakAreasFacts => ({ available: true, spread, middle: 0.64, areas });
const missing = (reason: "no_pixel_map" | "too_few_dots"): WeakAreasFacts => ({ available: false, reason, spread });
const SPREAD = /greenness of 0.41 or less. The best tenth has 0.78 or more/;

test("each weak part has its place, share and distance from the middle, and no cause", () => {
  render(<WeakAreas facts={found(area("north_east"), area("centre", { sharePercent: 6, ndvi: 0.5, belowMiddle: 0.14 }))} />);
  expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "North-east: about 14% of the visible field. Greenness 0.4, which is 0.24 below the middle of the field (0.64).",
    "Centre: about 6% of the visible field. Greenness 0.5, which is 0.14 below the middle of the field (0.64).",
  ]);
  expect(screen.getByText(/The picture does not show the cause/)).toBeVisible();
  expect(screen.getByText(SPREAD)).toBeVisible();
});

test("no clearly weak part does not mean a healthy crop", () => {
  render(<WeakAreas facts={found()} />);
  expect(screen.getByText(/No part of the field is clearly less green.*does not mean the crop is healthy/)).toBeVisible();
  expect(screen.queryByRole("list")).toBeNull();
});

test("a field too small to judge says so and keeps the spread", () => {
  render(<WeakAreas facts={missing("too_few_dots")} />);
  expect(screen.getByText(/too small, or too much of it was hidden/)).toBeVisible();
  expect(screen.getByText(SPREAD)).toBeVisible();
});

test("an older report without a map of its dots says so and keeps the spread", () => {
  render(<WeakAreas facts={missing("no_pixel_map")} />);
  expect(screen.getByText(/cannot show where a weak corner lies/)).toBeVisible();
  expect(screen.getByText(SPREAD)).toBeVisible();
});

test.each(["en", "ur"] as const)("all ten places have words in %s", async (language) => {
  await setLanguage(language);
  const places = ["north", "north_east", "east", "south_east", "south", "south_west", "west", "north_west", "centre", "several_sides"];
  render(<WeakAreas facts={found(...places.map((place) => area(place)))} />);
  const items = screen.getAllByRole("listitem").map((item) => item.textContent!);
  expect(new Set(items).size).toBe(places.length);
  for (const item of items) expect(item).not.toMatch(/direction|_/);
});
