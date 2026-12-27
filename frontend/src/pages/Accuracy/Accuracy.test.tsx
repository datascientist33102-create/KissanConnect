import { configure, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RUST } from "../../features/fields/testKit";
import { loadWords, setLanguage, startI18n } from "../../lib/i18n";
import { down, never, openPage } from "../../test/openPage";
import Accuracy from "./Accuracy";

// A busy computer needs time.
configure({ asyncUtilTimeout: 5_000 });
vi.setConfig({ testTimeout: 30_000 });
beforeAll(async () => {
  await startI18n("en");
  await loadWords("accuracy");
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await setLanguage("en");
});

const EMPTY = {
  pest: RUST, season: "2026-27", seasons: [], preview: true, ruleVersions: [], comparedAt: null, minCases: 30, minFarmers: 5,
  warnings: { cases: 0, percent: null }, missed: { cases: 0, percent: null }, leadTime: { cases: 0, days: null },
  brier: { cases: 0, score: null, reference: null }, weeks: [], hiddenWeeks: 0,
};
const week = (id: string, en: string, score: number, level: string, officialPercent: number | null, farmersPercent: number | null = null) => ({
  district: { id, name: { en, ur: "ضلع" } }, from: "2027-01-15", to: "2027-01-21", score, level, officialPercent,
  farmers: farmersPercent === null ? null : 6, farmersPercent,
});
const COMPARED = {
  ...EMPTY,
  comparedAt: "2027-01-28T06:00:00+00:00",
  seasons: ["2026-27", "2025-26"],
  warnings: { cases: 40, percent: 63 },
  missed: { cases: 12, percent: null },
  leadTime: { cases: 25, days: null },
  brier: { cases: 72, score: 0.154, reference: 0.148 },
  weeks: [week("lahore", "Lahore", 66, "warning", 4), week("multan", "Multan", 60, "warning", 0, 50), week("attock", "Attock", 12, "low", 2)],
  hiddenWeeks: 3,
};
const answers = (accuracy: unknown) => ({
  "/v1/pest/catalog": { preview: true, pests: [RUST, { ...RUST, id: "aphid", name: { en: "Aphid", ur: "تیلا" } }] },
  "/v1/accuracy": accuracy,
});

test("before the first comparison the page says so and shows no result", async () => {
  openPage(<Accuracy />, answers(EMPTY));
  expect(await screen.findByRole("heading", { name: "Nothing has been compared yet" })).toBeVisible();
  expect(screen.queryByText("Right warnings")).toBeNull();
  expect(screen.queryByRole("img", { name: /Forecast against reality/ })).toBeNull();
  expect(screen.getByText(/No expert has approved them yet/)).toBeVisible();
});

test("the test on past weather is dated, limited and has its sources", async () => {
  openPage(<Accuracy />, answers(EMPTY));
  expect(screen.getByRole("heading", { name: "A test on past weather, 28-Dec-2026" })).toBeVisible();
  expect(screen.getByText(/This is a test, not a result from farmers’ fields.*21-Jan-2026 and 21-Feb-2026/)).toBeVisible();
  expect(screen.getByText(/did no better than always giving the average rate/)).toBeVisible();
  const table = screen.getByRole("table", { name: "Results of the test on past weather" });
  expect(within(table).getByRole("row", { name: /rust 72 13 3 2 0 0.154 0.148$/i })).toBeVisible();
  expect(screen.getByRole("link", { name: "Pest Warning wing, Punjab" })).toHaveAttribute("href", expect.stringMatching(/^https:/));
});

test("every result has its number of cases, and too few cases give no percentage", async () => {
  openPage(<Accuracy />, answers(COMPARED));
  const card = (title: string) => within(screen.getByRole("heading", { name: title }).parentElement!);
  expect(await screen.findByText("63%")).toBeVisible();
  expect(card("Right warnings").getByText("Cases: 40")).toBeVisible();
  expect(card("Missed outbreaks").getByText("Too few cases")).toBeVisible();
  expect(card("Missed outbreaks").getByText("Cases: 12")).toBeVisible();
  expect(card("Missed outbreaks").getByText("A result is given from 30 cases on.")).toBeVisible();
  expect(card("Missed outbreaks").queryByText(/%/)).toBeNull();
  expect(card("Error of the forecast").getByText("Always giving the average rate would score 0.148.")).toBeVisible();
});

test("one dot per district and week, with a sentence, exact values, a table and hidden weeks", async () => {
  openPage(<Accuracy />, answers(COMPARED));
  const says = /Weeks shown: 3. The forecast reached Warning in 2, and the pest was found in 1 of these. It was also found in 1 of the other 1/;
  expect(await screen.findByText(says)).toBeVisible();
  const chart = screen.getByRole("img", { name: /Forecast against reality/ });
  expect(chart.querySelectorAll("circle")).toHaveLength(3);
  expect(screen.getByText("Lahore, 15 Jan to 21 Jan: forecast 66 of 100, found 4%")).toBeVisible();
  fireEvent.keyDown(chart, { key: "Home" });
  expect(screen.getByText("Attock, 15 Jan to 21 Jan: forecast 12 of 100, found 2%")).toBeVisible();
  const table = screen.getByRole("table", { name: "All weeks as a table", hidden: true });
  expect(within(table).getByRole("row", { name: /Lahore.*66 Warning 4% Not known/, hidden: true })).toBeInTheDocument();
  expect(screen.getByText(/fewer than 5 farmers answered: 3/)).toBeVisible();
  // Farmers' answers measure something else than official figures, so they never share a picture.
  await userEvent.click(screen.getByRole("button", { name: "Farmers’ answers" }));
  expect(screen.getByRole("img", { name: /Forecast against reality/ }).querySelectorAll("circle")).toHaveLength(1);
  expect(screen.getByText(/Multan.*found 50%/)).toBeVisible();
});

test("a season and a pest can be chosen", async () => {
  const fetcher = openPage(<Accuracy />, answers(COMPARED));
  await userEvent.selectOptions(await screen.findByLabelText("Season"), "2025-26");
  await screen.findByText("63%");
  await userEvent.click(screen.getByRole("button", { name: "Aphid" }));
  await screen.findByText("63%");
  const asked = fetcher.mock.calls.map(([url]) => url);
  expect(asked).toContain("/api/v1/accuracy?pest=yellow_rust&season=2025-26");
  expect(asked).toContain("/api/v1/accuracy?pest=aphid");
});

test("compared, but nothing that can be shown", async () => {
  openPage(<Accuracy />, answers({ ...COMPARED, weeks: [] }));
  expect(await screen.findByText("No district and week can be shown yet.")).toBeVisible();
  expect(screen.queryByRole("table", { name: "All weeks as a table", hidden: true })).toBeNull();
});

test("loading and errors are told", async () => {
  openPage(<Accuracy />, answers(never));
  expect(await screen.findByRole("status", { name: "Loading" })).toBeInTheDocument();
});

test("a failure can be tried again and is no result", async () => {
  openPage(<Accuracy />, answers(down));
  expect(await screen.findByRole("alert")).toHaveTextContent("not available right now");
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(screen.queryByText("Nothing has been compared yet")).toBeNull();
});

test("the page speaks Urdu", async () => {
  await setLanguage("ur");
  openPage(<Accuracy />, answers(COMPARED));
  expect(await screen.findByRole("heading", { level: 1, name: "کیا پیش گوئی درست نکلی؟" })).toBeVisible();
  expect(await screen.findByText("63 فیصد")).toBeVisible();
});
