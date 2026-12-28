import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { loadWords, setLanguage, startI18n } from "../../lib/i18n";
import FieldRadar from "./FieldRadar";
import { openPage, RADAR, refuse } from "./testKit";
import type { Radar } from "./useRadar";

const KEY = "GET /api/v1/fields/a1/radar";
const open = (radar: Partial<Radar> = {}) => openPage(<FieldRadar fieldId="a1" />, { [KEY]: { ...RADAR, ...radar } });
/** Two orbits in turn. The second echo is stronger by nature, which must not look like a change. */
const orbits: Radar["orbits"] = [
  { direction: "ascending", relativeOrbit: 173, changeDb: 2, passes: [
    { date: "2026-11-14", vv: -10, vh: -17 }, { date: "2026-11-26", vv: -10, vh: -17.2 },
    { date: "2026-12-08", vv: -9, vh: -15 }, { date: "2026-12-20", vv: -9, vh: -14.6 }] },
  { direction: "descending", relativeOrbit: 107, changeDb: 1.9, passes: [
    { date: "2026-11-22", vv: -8, vh: -15 }, { date: "2026-12-04", vv: -8, vh: -14 }, { date: "2026-12-16", vv: -8, vh: -13 }] },
];
const rising: Partial<Radar> = {
  state: "rising", reason: "compared", comparedFrom: "2026-11-14", comparedTo: "2026-12-20",
  lastRadarDate: "2026-12-20", lastClearDate: "2026-12-05", noClearImage: true, orbits,
};

beforeAll(async () => {
  await startI18n("en");
  await loadWords("radar");
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await setLanguage("en");
});

test("without a clear image the change stands first, with its dates and its limits", async () => {
  open(rising);
  expect(await screen.findByText(/no clear image from the last 10 days/)).toBeVisible();
  expect(screen.getByText(/Between .*14.* and .*20.* the radar echo of this field became stronger/)).toHaveClass("is-main");
  expect(screen.getByText(/Last radar pass: .*20.*Last clear image: .*5/)).toBeVisible();
  expect(screen.getByText(/does not show how green or healthy.*never shows a pest.*irrigation and ploughing/)).toBeVisible();
  expect(screen.getByRole("link", { name: /Planetary Computer/ })).toBeVisible();
  expect(screen.getByText(/Contains modified Copernicus Sentinel data/)).toBeVisible();
  expect(screen.getByRole("img", { name: /Change of the radar echo/ })).toBeVisible();
});

test("each orbit has its own line from its own first pass, and they are never joined", async () => {
  open(rising);
  const chart = await screen.findByRole("img", { name: /evening pass: \u2066\+2.4\u2069 dB.*morning pass: \u2066\+2\u2069 dB/ });
  const lines = [...chart.querySelectorAll(".chart-line")].map((line) => line.getAttribute("d")!);
  expect(lines.map((d) => [d.match(/M/g)!.length, d.match(/L/g)!.length])).toEqual([[1, 3], [1, 2]]);
  const heights = lines.map((d) => d.slice(1).split("L")[0].split(" ")[1]);
  expect(heights[0]).toBe(heights[1]); // both start at 0
  fireEvent.keyDown(chart, { key: "Home" });
  fireEvent.keyDown(chart, { key: "ArrowRight" });
  expect(screen.getByText(/22.*, morning pass: \u20660\u2069 dB/)).toBeVisible();
});

test("the table has every pass, newest first", async () => {
  open(rising);
  await userEvent.click(await screen.findByText("Show as a table"));
  const rows = within(screen.getByRole("table")).getAllByRole("row");
  expect(rows).toHaveLength(8);
  expect(within(rows[0]).getAllByRole("columnheader").map((head) => head.textContent)).toEqual(["Date", "Pass", "Change (dB)"]);
  expect(rows[1]).toHaveTextContent(/20.*evening pass.*\+2\.4\u2069$/);
  expect(rows[2]).toHaveTextContent(/16.*morning pass.*\+2/);
});

test("with a new clear image radar stays small and its chart waits", async () => {
  open({ ...rising, noClearImage: false });
  expect(await screen.findByText(/became stronger/)).not.toHaveClass("is-main");
  expect(screen.queryByText(/no clear image from/)).toBeNull();
  expect(screen.queryByRole("img")).toBeNull();
  await userEvent.click(screen.getByText("Show the radar chart"));
  expect(await screen.findByRole("img")).toBeVisible();
});

test.each([
  ["falling", "compared", /became weaker/],
  ["steady", "compared", /no clear change. The crop can still have grown/],
  ["unclear", "orbits_disagree", /do not agree/],
  ["not_enough_passes", "too_few_passes", /not enough radar passes/],
  ["not_enough_passes", "no_recent_pass", /last radar pass was on .*20/],
] as const)("%s, %s: said in plain words", async (state, reason, words) => {
  open({ ...rising, state, reason });
  expect(await screen.findByText(words)).toBeVisible();
});

test.each([
  ["no_passes", /no radar pass of this field yet/],
  ["not_checked_yet", /We are fetching/],
  ["field_too_small", /too small for radar/],
] as const)("%s: the reason and no empty chart", async (reason, words) => {
  open({ state: "not_enough_passes", reason, orbits: [], lastRadarDate: null });
  expect(await screen.findByText(words)).toBeVisible();
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.queryByText(/Last radar pass/)).toBeNull();
});

test("a fault is told and can be tried again", async () => {
  let ready = false;
  openPage(<FieldRadar fieldId="a1" />, {
    [KEY]: () => (ready ? Response.json({ ...RADAR, ...rising }) : refuse(503, "database_unavailable")()),
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("not available right now");
  ready = true;
  await userEvent.click(screen.getByRole("button", { name: /again/i }));
  expect(await screen.findByText(/became stronger/)).toBeVisible();
});

test("two passes on the same side are told apart, also in Urdu", async () => {
  await setLanguage("ur");
  open({ ...rising, orbits: [orbits[0], { ...orbits[1], direction: "ascending" }] });
  expect(await screen.findByRole("heading", { name: "بادلوں کے پار سے نظر" })).toBeVisible();
  expect(await screen.findByText("شام کا چکر 173")).toBeVisible();
  expect(screen.getByText("شام کا چکر 107")).toBeVisible();
});
