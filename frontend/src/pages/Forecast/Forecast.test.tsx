import { configure, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { outlook, RUST } from "../../features/fields/testKit";
import { loadWords, setLanguage, startI18n } from "../../lib/i18n";
import { DISTRICTS, down, never, openPage } from "../../test/openPage";
import Forecast from "./Forecast";

// A busy computer needs time.
configure({ asyncUtilTimeout: 5_000 });
vi.setConfig({ testTimeout: 30_000 });
beforeAll(async () => {
  await startI18n("en");
  await loadWords("forecast");
});
beforeEach(() => localStorage.clear());
afterEach(async () => {
  vi.unstubAllGlobals();
  await setLanguage("en");
});

const ABOUT = {
  preview: true,
  source: { name: "Open-Meteo.com", url: "https://open-meteo.com/" },
  updatedAt: "2026-12-28T01:00:00+00:00",
  old: false,
};
const DAYS = ["2026-12-28", "2026-12-29", "2026-12-30"];
const square = (west: number) => ({
  type: "Polygon",
  coordinates: [[[west, 30], [west + 1, 30], [west + 1, 31], [west, 31], [west, 30]]],
});
const map = (day: string, lahore: [number, string], more = {}) => ({
  ...ABOUT,
  pest: RUST,
  day,
  days: DAYS,
  districts: [
    { id: "lahore", score: lahore[0], level: lahore[1], reason: null },
    { id: "attock", score: 12, level: "low", reason: null },
    { id: "quetta", score: null, level: null, reason: "no_weather" },
    { id: "hunza", score: null, level: null, reason: "no_calendar" },
  ],
  ...more,
});
const weather = (more = {}) => ({
  ...ABOUT,
  days: [
    { date: "2026-12-27", forecast: false, minC: 5, maxC: 18, humidity: 70, nightHumidity: 88, rainMm: 0 },
    { date: "2026-12-28", forecast: true, minC: 4, maxC: 19, humidity: 72, nightHumidity: 90, rainMm: 0 },
    { date: "2026-12-29", forecast: true, minC: null, maxC: 20, humidity: 75, nightHumidity: 80, rainMm: 6 },
  ],
  ...more,
});
const place = (id: string, en: string, nightC: number | null, nightHumidity: number | null, main = true) => ({
  id, name: { en, ur: "جگہ" }, province: "punjab", main, nights: 7, nightC, nightHumidity,
});
const NIGHTS = {
  ...ABOUT,
  from: "2026-12-28",
  to: "2027-01-03",
  places: [place("lahore", "Lahore", 7.8, 79), place("gilgit", "Gilgit", -1.5, 41), place("quetta", "Quetta", null, null), place("attock", "Attock", 5, 60, false)],
};
const ANSWERS = {
  "/v1/districts": DISTRICTS,
  "/v1/districts/outlines": {
    source: { name: "UN OCHA", url: "https://data.humdata.org/", licence: "CC BY 3.0 IGO" },
    features: [
      { id: "lahore", geometry: square(74) },
      { id: "attock", geometry: square(72) },
      { id: "quetta", geometry: square(66) },
      { id: "hunza", geometry: square(76) },
    ],
  },
  "/v1/pest/catalog": { preview: true, pests: [RUST, { ...RUST, id: "aphid", kind: "pest", name: { en: "Aphid", ur: "تیلا" } }] },
  "/v1/outlook/map": map(DAYS[0], [66, "warning"]),
  "/v1/outlook/map?pest=yellow_rust&day=2026-12-29": map(DAYS[1], [30, "watch"]),
  "/v1/outlook?": { ...outlook([34, 66, 48]), sowing: { date: "2026-11-15", source: { name: "FAO", url: "https://fao.org/" }, status: "unchecked" } },
  "/v1/outlook/weather": weather(),
  "/v1/outlook/nights": NIGHTS,
  "/v1/growth": { reason: "not_enough_fields", minFields: 10, weeks: [], source: { name: "Copernicus", url: "https://dataspace.copernicus.eu/" } },
  "/v1/official-alerts": { province: "punjab", updatedAt: null, preview: false, alerts: [] },
};
const mapOf = () => screen.findByRole("img", { name: /Map of districts/ });

test("the map shows levels, and a district without a value never looks or reads like Low", async () => {
  openPage(<Forecast />, ANSWERS);
  const drawing = await mapOf();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Yellow rust risk by district");
  const look = (id: string) => drawing.querySelector(`[data-id="${id}"]`)!;
  expect(look("attock")).toHaveClass("map-low");
  expect(look("quetta")).toHaveClass("map-none");
  expect(look("hunza")).toHaveClass("map-none");
  expect(look("quetta").getAttribute("fill")).toMatch(/^url/);
  const key = screen.getByRole("list", { name: "What the colours mean" });
  expect(within(key).getByText("Low (1)")).toBeVisible();
  expect(within(key).getByText("Unknown: weather data is missing (1)")).toBeVisible();
  expect(within(key).getByText(/^Basic: .*\(1\)$/)).toBeVisible();
  expect(screen.getByText(/Warning or higher in 1 of 2 districts with a value. Highest: Lahore, 66 of 100/)).toBeVisible();
  expect(screen.getAllByText("Preview").length).toBeGreaterThan(0);
  fireEvent.click(screen.getByText("All districts as a table"));
  const table = await screen.findByRole("table", { name: "All districts as a table", hidden: true });
  expect(within(table).getByRole("row", { name: /Hunza.*Basic/, hidden: true })).not.toHaveTextContent("Low");
});

test("the day slider names its day and brings another map", async () => {
  openPage(<Forecast />, ANSWERS);
  const slider = await screen.findByRole("slider", { name: /Day: Monday, 28 Dec/ });
  expect(slider).toHaveAttribute("aria-valuetext", expect.stringContaining("Monday"));
  fireEvent.change(slider, { target: { value: "1" } });
  expect(await screen.findByText(/Tuesday, 29 Dec: no district with a value reaches Warning/)).toBeVisible();
  expect(screen.getByRole("slider", { name: /Tuesday/ })).toHaveValue("1");
});

test("a day that cannot load says so and does not keep the old values", async () => {
  openPage(<Forecast />, { ...ANSWERS, "/v1/outlook/map?pest=yellow_rust&day=2026-12-29": down });
  fireEvent.change(await screen.findByRole("slider"), { target: { value: "1" } });
  expect(await screen.findByRole("alert")).toHaveTextContent("not available right now");
  expect(screen.queryByRole("img", { name: /Map of districts/ })).toBeNull();
});

test("a district is chosen by the list or on the map", async () => {
  const fetcher = openPage(<Forecast />, ANSWERS);
  const drawing = await mapOf();
  const picker = screen.getByLabelText("District");
  await userEvent.selectOptions(picker, "Hunza");
  expect(screen.getAllByText("Basic: no pest risk for this district yet")[0]).toBeVisible();
  await userEvent.click(drawing.querySelector('[data-id="attock"]')!);
  expect(picker).toHaveValue("attock");
  expect(localStorage.getItem("kc-district")).toBe("attock");
  await waitFor(() =>
    expect(fetcher.mock.calls.some(([url]) => url === "/api/v1/outlook?district=attock&crop=wheat")).toBe(true),
  );
});

test("the week is explained from its values, and a day of the chart moves the slider", async () => {
  openPage(<Forecast />, ANSWERS);
  await mapOf();
  expect(await screen.findByText("Highest on Tuesday, 29 Dec: 66 of 100 (Warning).")).toBeVisible();
  expect(screen.getByText(/crop sown around 15-Nov-2026. An expert has not checked/)).toBeVisible();
  const chart = screen.getByRole("img", { name: /Yellow rust: risk for the coming days/ });
  fireEvent.keyDown(chart, { key: "ArrowRight" });
  fireEvent.keyDown(chart, { key: "Enter" });
  expect(await screen.findByRole("slider", { name: /Tuesday/ })).toHaveValue("1");
});

test("a quiet week with a gap is not called low", async () => {
  openPage(<Forecast />, { ...ANSWERS, "/v1/outlook?": { ...outlook([5, null, 9]), sowing: null } });
  expect((await screen.findAllByText(/the whole week is not known.*Days without a value: 1\./))[0]).toBeVisible();
  expect(screen.queryByText(/Low on every day/)).toBeNull();
});

test("a Basic district and a crop without rules give the reason", async () => {
  openPage(<Forecast />, { ...ANSWERS, "/v1/outlook?": { ...outlook([], { reason: "no_calendar" as never }), sowing: null } });
  expect(await screen.findByText(/This is a Basic district/)).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText("Crop"), "Cotton");
  expect(screen.getByText(/pest risk for this crop is not known/)).toBeVisible();
  expect(screen.queryByRole("slider")).toBeNull();
  expect(screen.getByRole("link", { name: "Pink bollworm on cotton" })).toHaveAttribute("href", "/cotton");
});

test("the weather sentences come from the coming days and tell gaps", async () => {
  openPage(<Forecast />, ANSWERS);
  expect(await screen.findByText("Between 4 °C and 20 °C in the coming days. Some days have no value.")).toBeVisible();
  expect(screen.getByText("Coming nights are at 85% on average. The dampest, at 90%, ends on Monday, 28 Dec.")).toBeVisible();
  expect(screen.getByText("6 mm expected in the coming days, most on Tuesday, 29 Dec.")).toBeVisible();
});

test("the nights chart names its extremes and counts places without data", async () => {
  openPage(<Forecast />, ANSWERS);
  expect(await screen.findByText("Gilgit has the coolest nights (-1.5 °C) and Lahore the dampest (79%).")).toBeVisible();
  expect(screen.getByText(/without enough weather data: 1 of 3/)).toBeVisible();
  expect(screen.getByText("Lahore: 7.8 °C, 79%")).toBeVisible();
  fireEvent.keyDown(screen.getByRole("img", { name: /Where are the nights/ }), { key: "ArrowLeft" });
  expect(screen.getByText("Gilgit: -1.5 °C, 41%")).toBeVisible();
});

test("old data says that it is old", async () => {
  openPage(<Forecast />, {
    ...ANSWERS,
    "/v1/outlook/map": map(DAYS[0], [66, "warning"], { old: true }),
    "/v1/outlook/weather": weather({ old: true }),
  });
  await mapOf();
  await waitFor(() => expect(screen.getAllByText(/This data is old. It was last updated 28-Dec-2026/)).toHaveLength(2));
});

test("official alerts have a date and a source, and none is not the same as no danger", async () => {
  openPage(<Forecast />, ANSWERS);
  expect(await screen.findByText(/No official alert for Punjab is stored here. That does not mean there is no danger/)).toBeVisible();
});

test("an official alert is shown with its source", async () => {
  openPage(<Forecast />, {
    ...ANSWERS,
    "/v1/official-alerts": {
      updatedAt: "2026-12-27T08:00:00+00:00",
      alerts: [{ id: 1, province: null, issuedOn: "2026-12-20", summary: { en: "Watch for rust.", ur: "کنگی دیکھیں۔" }, source: { name: "Office", url: "https://example.org/a" } }],
    },
  });
  expect(await screen.findByRole("heading", { name: "20-Dec-2026, All of Pakistan" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Office" })).toHaveAttribute("href", "https://example.org/a");
});

test("crop growth is a line with a table, and a gap stays a gap", async () => {
  const week = (from: string, greenness: number | null) => ({ from, to: "2026-12-27", greenness });
  openPage(<Forecast />, {
    ...ANSWERS,
    "/v1/growth": { ...ANSWERS["/v1/growth"], reason: null, weeks: [week("2026-11-30", null), week("2026-12-07", 0.31), week("2026-12-14", null), week("2026-12-21", 0.52)] },
  });
  expect(await screen.findByText("Greenness went from 0.31 in the week from 7 Dec to 0.52 in the week from 21 Dec.")).toBeVisible();
  const table = screen.getByRole("table", { name: "Mean greenness per week, Greenness, 0 to 1", hidden: true });
  expect(within(table).getAllByRole("row", { hidden: true })).toHaveLength(4);
  expect(within(table).getByRole("row", { name: "14 Dec No value", hidden: true })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Was the forecast right?" })).toHaveAttribute("href", "/accuracy");
});

test("too few fields give no chart and no number of fields", async () => {
  openPage(<Forecast />, ANSWERS);
  expect(await screen.findByText("There are not enough fields in this district for an average yet.")).toBeVisible();
  expect(screen.queryByRole("img", { name: /Mean greenness/ })).toBeNull();
});

test("before the first run nothing is shown as low", async () => {
  openPage(<Forecast />, {
    ...ANSWERS,
    "/v1/outlook/map": {
      ...map(DAYS[0], [0, "low"]),
      days: [],
      updatedAt: null,
      districts: DISTRICTS.districts.map(({ id }) => ({ id, score: null, level: null, reason: "not_ready" })),
    },
    "/v1/outlook/weather": { ...ABOUT, updatedAt: null, days: [] },
    "/v1/outlook/nights": { ...NIGHTS, places: [] },
  });
  expect(await screen.findByText(/The first map appears after/)).toBeVisible();
  expect(screen.getByText(/No district has a value/)).toBeVisible();
  expect(await screen.findByText("No weather is stored for this district yet.")).toBeVisible();
  expect(await screen.findByText(/not enough weather data/)).toBeVisible();
  expect(screen.queryByRole("slider")).toBeNull();
});

test("loading and errors are told, and an error can be tried again", async () => {
  openPage(<Forecast />, { "/v1/outlook/nights": never });
  expect((await screen.findAllByRole("alert")).length).toBeGreaterThan(1);
  expect(screen.getAllByRole("status", { name: "Loading" }).length).toBeGreaterThan(0);
  expect(screen.getAllByRole("button", { name: "Try again" }).length).toBeGreaterThan(1);
});

test("the page speaks Urdu", async () => {
  await setLanguage("ur");
  openPage(<Forecast />, ANSWERS);
  expect(await screen.findByRole("heading", { level: 1, name: "ضلعوں میں زرد کنگی کا خطرہ" })).toBeVisible();
  expect(await screen.findByText(/سب سے زیادہ: لاہور، 100 میں سے 66 \(خبردار\)/)).toBeVisible();
  expect(await screen.findByRole("option", { name: "ہنزہ" })).toBeInTheDocument();
});
