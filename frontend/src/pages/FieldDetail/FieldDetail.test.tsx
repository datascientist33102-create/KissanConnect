import { configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FIELD, openPage, outlook, refuse } from "../../features/fields/testKit";
import { setLanguage, startI18n } from "../../lib/i18n";
import FieldDetail from "./FieldDetail";

vi.mock("../../features/map/FieldMap", () => ({ default: () => <div>MAP</div> }));
// A busy computer needs time.
configure({ asyncUtilTimeout: 5_000 });
vi.setConfig({ testTimeout: 30_000 });
beforeAll(async () => {
  HTMLDialogElement.prototype.showModal = function open() {
    this.open = true;
  };
  await startI18n("en");
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await setLanguage("en");
});

const AT = { path: "/farm/:id", at: "/farm/a1" };
const ALERT = {
  id: "x1", field: { id: "a1", name: "North plot" }, category: "disease_forecast", subject: "yellow_rust",
  level: "warning", createdAt: new Date().toISOString(), read: true, feedback: null,
  text: { title: "Yellow rust is possible", body: "Look.", steps: ["Walk"], confidence: "", disclaimer: "", byModel: false },
};

test("the page starts with the highest day and explains each day", async () => {
  openPage(<FieldDetail />, {}, AT);
  expect(await screen.findByRole("heading", { level: 1, name: /North plot.*look closely on Friday/ })).toBeVisible();
  expect(screen.getByText("Highest risk of the coming days: Yellow rust")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Friday, 1 Jan" })).toBeVisible();
  expect(screen.getByText("Go in the morning and check five places.")).toBeVisible();
  expect(screen.getByText("Yellow stripes on the leaves.")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Mon 34 Watch" }));
  expect(screen.getByRole("heading", { name: "Monday, 28 Dec" })).toBeVisible();
  expect(screen.getByText("Look at the crop when you are in the field.")).toBeVisible();
  expect(screen.getByRole("img", { name: /Yellow rust: risk for the coming days. Monday 34, Tuesday 41/ })).toBeVisible();
  expect(screen.getByRole("link", { name: "Open-Meteo.com" })).toBeVisible();
});

test("a touch on the chart chooses the day", async () => {
  openPage(<FieldDetail />, {}, AT);
  // Without a layout every touch lands on the left end, the first day.
  await userEvent.click(await screen.findByRole("img", { name: /risk for the coming days/ }));
  expect(screen.getByRole("heading", { name: "Monday, 28 Dec" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Mon 34 Watch" })).toHaveAttribute("aria-pressed", "true");
});

test("a day without weather data is unknown, never low", async () => {
  openPage(<FieldDetail />, { "GET /api/v1/fields/a1/outlook": outlook([5, null, 3]) }, AT);
  await userEvent.click(await screen.findByRole("button", { name: /Tue – Unknown/ }));
  expect(screen.getByText("Weather data is missing, so the risk is not known.")).toBeVisible();
  // The whole week is not called low because of the gap.
  expect(screen.queryByText(/nothing special this week/)).toBeNull();
});

test.each([
  ["basic district", { "GET /api/v1/fields": { fields: [{ ...FIELD, districtId: "gilgit" }] } }, /Only the weather and satellite pictures are available here/],
  ["old weather", { "GET /api/v1/fields/a1/outlook": outlook([3, 3], { old: true }) }, /The weather data is out of date/],
  ["no sowing date", { "GET /api/v1/fields/a1/outlook": outlook([], { reason: "no_sowing_date" }) }, /Add the sowing date to see/],
  ["other crop", { "GET /api/v1/fields/a1/outlook": outlook([], { reason: "crop_not_covered" }) }, /cover wheat only/],
])("unknown risk, %s: the reason is given and no level is shown", async (_, answers, reason) => {
  openPage(<FieldDetail />, answers, AT);
  expect(await screen.findByText(reason)).toBeVisible();
  expect(screen.getByText("Unknown")).toBeVisible();
  expect(screen.queryByText("Low")).toBeNull();
  expect(screen.getByRole("link", { name: "See the weather" })).toBeVisible();
});

test("found and not found answer the newest alert for this pest", async () => {
  const sent = openPage(<FieldDetail />, { "GET /api/v1/alerts": { alerts: [ALERT] } }, AT);
  await screen.findByRole("heading", { name: "Recent alerts for this field" });
  const answers = await screen.findByRole("group", { name: "Did you find it?" });
  await userEvent.click(within(answers).getByRole("button", { name: "I did not find it" }));
  await waitFor(() =>
    expect(sent).toEqual([{ method: "POST", path: "/api/v1/alerts/x1/feedback", body: { answer: "not_accurate" } }]),
  );
});

test("without an alert, found leads to a report and nothing is said to be saved", async () => {
  const sent = openPage(<FieldDetail />, {}, AT);
  await userEvent.click(await screen.findByRole("button", { name: "I found it" }));
  expect(screen.getByText(/It can be Yellow rust/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Send a report with a photo" })).toHaveAttribute("href", "#report");
  expect(screen.queryByText(/Thank you/)).toBeNull();
  expect(sent).toEqual([]);
});

test("every satellite picture has its date and cloud, with the credit", async () => {
  URL.createObjectURL = (() => { let n = 0; return () => `blob:${(n += 1)}`; })();
  URL.revokeObjectURL = () => undefined;
  const day = (date: string, ndvi: number) => ({ date, clearPercent: 100, sceneCloudPercent: 4, ndvi, ndre: null, ndmi: null });
  const picture = (id: string, date: string, kind: string, sceneCloudPercent: number) => ({
    id, date, kind, sceneCloudPercent, url: `/api/v1/pictures/${id}`,
  });
  openPage(<FieldDetail />, {
    "GET /api/v1/fields/a1/health": {
      badge: "good", reasons: ["within_normal"], checkedUntil: "2026-12-27", lastClearDate: "2026-12-15",
      change10d: null, zHistory: null, zPeers: null, percentVsNormal: null, normalBand: [], curve: [],
      observations: [day("2026-11-20", 0.09), day("2026-12-15", 0.82)],
      credit: "Contains modified Copernicus Sentinel data 2026",
    },
    "GET /api/v1/fields/a1/evidence": {
      pictures: [picture("p1", "2026-12-15", "rgb", 3), picture("p2", "2026-12-15", "ndvi", 3), picture("p3", "2026-11-20", "rgb", 12), picture("p4", "2026-11-20", "ndvi", 12)],
    },
    "GET /api/v1/pictures/p1": {}, "GET /api/v1/pictures/p2": {}, "GET /api/v1/pictures/p3": {}, "GET /api/v1/pictures/p4": {},
  }, AT);
  expect(await screen.findByRole("slider", { name: /Compare .*20.* with .*15/ })).toBeVisible();
  expect(screen.getAllByText("12% cloud in the whole scene")).toHaveLength(2);
  expect(screen.getAllByText("3% cloud in the whole scene")).toHaveLength(2);
  expect(screen.getByText(/Contains modified Copernicus Sentinel data 2026/)).toBeVisible();
  expect(screen.getByText(/Greenness went from 0\.09 on .* to 0\.82/)).toBeVisible();
});

test("a failed outlook leaves the rest of the page usable", async () => {
  openPage(<FieldDetail />, { "GET /api/v1/fields/a1/outlook": refuse(503, "database_unavailable") }, AT);
  expect(await screen.findByRole("alert")).toHaveTextContent("not available right now");
  expect(screen.getByRole("heading", { level: 1, name: /North plot/ })).toBeVisible();
  expect(screen.getByRole("link", { name: "Edit" })).toHaveAttribute("href", "/farm/a1/edit");
});

test("deleting asks first", async () => {
  const sent = openPage(<FieldDetail />, {}, AT);
  await userEvent.click(await screen.findByRole("button", { name: "Delete field" }));
  expect(sent).toEqual([]);
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete field" }));
  await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("/farm"));
  expect(sent[0]).toMatchObject({ method: "DELETE", path: "/api/v1/fields/a1" });
});

test("loading, then the page in Urdu", async () => {
  await setLanguage("ur");
  openPage(<FieldDetail />, {}, AT);
  expect(screen.getByRole("status", { name: /./ })).toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "زرد کنگی: آنے والے دنوں کا خطرہ" })).toBeVisible();
  expect(screen.getByRole("button", { name: "یہ ملا ہے" })).toBeVisible();
});

test("the field of somebody else looks like a missing page", async () => {
  openPage(<FieldDetail />, {}, { ...AT, at: "/farm/zz" });
  expect(await screen.findByText("There is nothing planted here")).toBeVisible();
});
