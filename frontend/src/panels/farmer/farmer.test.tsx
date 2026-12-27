import { configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FIELD, openPage, outlook, refuse } from "../../features/fields/testKit";
import { loadWords, setLanguage, startI18n } from "../../lib/i18n";
import FarmerPanel from "./index";

// A busy computer needs time.
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 40_000 });
beforeAll(async () => {
  await startI18n("en");
  await loadWords("farmer");
});
beforeEach(() => {
  sessionStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-28T06:00:00Z") });
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await setLanguage("en");
});

const FARMER = { id: "f1", email: "a@example.com", phone: null, language: "en", role: "farmer", profile: { fullName: "Tester", district: "sahiwal", village: null, primaryCrop: null, landAcres: null } };
const day = (date: string, maxC: number | null) => ({ date, minC: 5, maxC, rainMm: 0, rainChance: 0, windKmh: 3, code: 0 });
const USUAL = {
  "GET /api/v1/me": FARMER,
  "GET /api/v1/surveys": { surveys: [] },
  "GET /api/v1/alerts/unread": { unread: 0 },
  "GET /api/v1/weather": {
    days: [day("2026-12-27", 11), day("2026-12-28", 17), day("2026-12-29", null), day("2026-12-30", 19), day("2026-12-31", 23)],
    fetchedAt: "2026-12-28T05:00:00Z", stale: false, source: { name: "Open-Meteo.com", url: "https://open-meteo.com/" },
  },
  "GET /api/advisor/history": { sessions: [] },
};
const open = (tab = "", answers: object = {}) =>
  openPage(<FarmerPanel />, { ...USUAL, ...answers }, { path: "/panel/farmer/:tab?", at: `/panel/farmer${tab && `/${tab}`}` });
const down = refuse(503, "database_unavailable");
const h1 = (name: string | RegExp) => screen.findByRole("heading", { level: 1, name });
// The names of fields stand between invisible marks for the direction of writing.
const region = (name: string) => screen.findByRole("region", { name: (full) => full.replace(/[\u2068\u2069]/g, "") === name });
const past = { id: 2, crop: "cotton", sowingDate: "2026-05-01", endedOn: "2026-11-01", estimate: null };
const estimate = { acres: 10, unit: "maund", yieldPerAcre: 40, pricePerUnit: 3000, costsPerAcre: { seed: 5000 } };
const survey = (more: object) => ({
  id: "s1", fieldId: "a1", fieldName: "North plot", kind: "space", status: "received", reason: null, worry: null,
  createdAt: "2026-12-27T03:00:00Z", updatedAt: "2026-12-27T03:00:00Z", ...more,
});

test("the frame has the seven tabs and counts new alerts", async () => {
  open("", { "GET /api/v1/alerts/unread": { unread: 2 } });
  const nav = await screen.findByRole("navigation", { name: "Panel tabs" });
  expect(await within(nav).findByText("2")).toBeVisible();
  expect(within(nav).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "/panel/farmer", ...["fields", "alerts", "surveys", "records", "advisor", "details"].map((id) => `/panel/farmer/${id}`),
  ]);
});

test("today: the one thing, the list, fields, weather and survey", async () => {
  open("", { "GET /api/v1/surveys": { surveys: [survey({ status: "done" })] } });
  expect(await h1("One field needs you this week")).toBeVisible();
  const lead = await region("North plot: check for Yellow rust on Friday");
  expect(within(lead).getByText("Warning")).toBeVisible();
  expect(within(lead).getByText(/reaches 66 of 100. Go in the morning and check five places/)).toBeVisible();
  expect(within(lead).getByRole("link", { name: "Open the field" })).toHaveAttribute("href", "/farm/a1");
  expect(screen.getByText(/^Preview:/)).toBeVisible();
  expect(within(await region("Your fields")).getByText("Wheat, 10.5 acres")).toBeVisible();
  const weather = await region("Weather in Sahiwal");
  expect(await within(weather).findByText("17°")).toBeVisible();
  const days = within(weather).getAllByRole("listitem");
  expect(days).toHaveLength(3);
  expect(days[1]).toHaveTextContent("–"); // a missing value, not zero
  expect(within(weather).getByRole("link", { name: "Open-Meteo.com" })).toBeVisible();
  expect(await screen.findByRole("link", { name: "Read the report" })).toHaveAttribute("href", "/survey?report=s1");
});

test("today: a tick stays when the tab is opened again", async () => {
  open();
  await userEvent.click(await screen.findByRole("checkbox", { name: /check for Yellow rust/ }));
  await userEvent.click(screen.getByRole("link", { name: "Farm records" }));
  await h1("Farm records");
  await userEvent.click(screen.getByRole("link", { name: "Today" }));
  expect(await screen.findByRole("checkbox", { name: /check for Yellow rust/ })).toBeChecked();
});

test("today: an unknown risk is said, never called quiet", async () => {
  open("", { "GET /api/v1/fields/a1/outlook": outlook([], { reason: "crop_not_covered" }) });
  expect(await region("North plot: the pest risk is not known")).toHaveTextContent("Look at your fields as usual");
  expect(screen.queryByText("Nothing urgent this week")).toBeNull();
  expect(within(await region("Your fields")).getByText("Unknown")).toBeVisible();
});

test("today: a low risk everywhere is a quiet week", async () => {
  open("", { "GET /api/v1/fields/a1/outlook": outlook([5, 9]) });
  expect(await region("Nothing urgent this week")).toBeVisible();
  expect(await h1("Your farm today")).toBeVisible();
});

test("today: a new farmer is asked for a field", async () => {
  open("", { "GET /api/v1/fields": { fields: [] } });
  const lead = await region("Add your first field");
  expect(within(lead).getByRole("link", { name: "Add a field" })).toHaveAttribute("href", "/farm/new");
  expect(await region("Weather in Sahiwal")).toBeVisible(); // the district of the profile
  expect(await screen.findByText("You have not asked for a survey yet.")).toBeVisible();
});

test("today: a failed part says so and the rest stays", async () => {
  open("", { "GET /api/v1/alerts": down, "GET /api/v1/fields/a1/outlook": outlook([5, 9]), "GET /api/v1/weather": down });
  expect(await region("We cannot say yet if something is urgent")).toBeVisible();
  await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
  expect(screen.getByRole("link", { name: "North plot" })).toBeVisible();
});

test("today: without the list of fields there is only the fault", async () => {
  open("", { "GET /api/v1/fields": down });
  expect(await screen.findByRole("alert")).toHaveTextContent("not available right now");
  expect(screen.queryByText("Nothing urgent this week")).toBeNull();
});

test("today in Urdu", async () => {
  await setLanguage("ur");
  open();
  expect(await h1("اس ہفتے ایک کھیت کو آپ کی ضرورت ہے")).toBeVisible();
  expect(await screen.findByRole("checkbox", { name: /زرد کنگی/ })).toBeVisible();
  expect(document.documentElement.dir).toBe("rtl");
});

test.each([
  ["fields", { "GET /api/v1/fields": { fields: [] } }, "No fields yet"],
  ["alerts", {}, "No alerts for your fields"],
  ["surveys", {}, "You have not asked for a survey yet."],
  ["records", { "GET /api/v1/fields": { fields: [] } }, "No records yet"],
  ["advisor", {}, "Your chats will appear here."],
])("%s: nothing there yet is said honestly", async (tab, answers, text) => {
  open(tab, answers);
  expect(await screen.findByText(text)).toBeVisible();
});

test.each([
  ["fields", "GET /api/v1/fields"],
  ["alerts", "GET /api/v1/alerts"],
  ["surveys", "GET /api/v1/surveys"],
  ["records", "GET /api/v1/fields"],
  ["advisor", "GET /api/advisor/history"],
])("%s: a fault is shown", async (tab, path) => {
  open(tab, { [path]: down });
  expect((await screen.findAllByRole("alert"))[0]).toHaveTextContent("not available right now");
});

test("fields, alerts and surveys show the farmer's own data", async () => {
  open("fields");
  expect(await screen.findByRole("link", { name: "Open field: North plot" })).toBeVisible();
  await userEvent.click(screen.getByRole("link", { name: "Alerts and reports" }));
  expect(await screen.findByRole("button", { name: "Send report" })).toBeVisible();
  await userEvent.click(screen.getByRole("link", { name: "Surveys" }));
  expect(await screen.findByRole("button", { name: "Request the survey" })).toBeVisible();
});

test("the advisor takes the field from the address", async () => {
  openPage(<FarmerPanel />, USUAL, { path: "/panel/farmer/:tab?", at: "/panel/farmer/advisor?field=a1" });
  expect(await screen.findByRole("combobox")).toHaveValue("a1");
});

test("records: estimates, past seasons and a file", async () => {
  const save = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  let file: Blob | undefined;
  URL.createObjectURL = (blob) => ((file = blob as Blob), "blob:x");
  URL.revokeObjectURL = () => undefined;
  open("records", {
    "GET /api/v1/fields": { fields: [{ ...FIELD, name: '=1+1,"x"', seasons: [{ ...FIELD.seasons[0], estimate }, past] }] },
  });
  expect(within(await region("Saved estimates")).getByText("Rs 1,150,000")).toBeVisible();
  expect(within(await region("Past seasons")).getByText("01-May-2026 to 01-Nov-2026")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Download my records" }));
  expect(save).toHaveBeenCalledOnce();
  const lines = (await file!.text()).trim().split("\r\n");
  expect(lines[0]).toMatch(/Field,Acres,Crop,Sown on/);
  expect(lines[1]).toBe(`"'=1+1,""x""",10,Wheat,2026-11-08,,40,Maund (40 kg),3000,5000,,,,,,1200000,50000,1150000`);
  expect(lines[2]).toBe(`"'=1+1,""x""",10.5,Cotton,2026-05-01,2026-11-01,,,,,,,,,,,,`);
});

const COTTON = { ...FIELD, seasons: [{ ...FIELD.seasons[0], crop: "cotton", sowingDate: "2026-05-01" }] };
const COUNTS = "GET /api/v1/fields/a1/trap-counts";
const limits = { mothsPerTrap: 8, damagePercent: 10, confirmed: false, ruleVersion: "1" };
const count = (id: number, more: object) => ({
  id, date: "2026-09-14", traps: 5, moths: 31, nights: 3, part: null, checked: null, damaged: null, mothsPerTrap: 6.2,
  damagePercent: null, limitsReached: [], createdAt: "2026-09-14T05:00:00Z", ...more,
});

test("records: trap counts of a cotton field, a missing part as missing", async () => {
  open("records", {
    "GET /api/v1/fields": { fields: [COTTON] },
    [COUNTS]: {
      limits,
      counts: [
        count(2, { traps: null, moths: null, nights: null, mothsPerTrap: null, part: "bolls", checked: 50, damaged: 6, damagePercent: 12, limitsReached: ["damage"] }),
        count(1, { date: "2026-09-07" }),
      ],
    },
  });
  const [, newest, older] = await screen.findAllByRole("row");
  expect(within(newest).getAllByRole("cell").map((item) => item.textContent)).toEqual(["–", "–", "–", "12 (bolls)"]);
  expect(within(older).getAllByRole("cell").map((item) => item.textContent)).toEqual(["5", "31", "6.2", "–"]);
  expect(screen.getByText(/reaches the limit of the guide.*has not confirmed these limits/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Add a count" })).toHaveAttribute("href", "/cotton");
});

test("records: no count yet and a fault are told apart", async () => {
  open("records", { "GET /api/v1/fields": { fields: [COTTON, { ...COTTON, id: "b2" }] }, [COUNTS]: { limits, counts: [] }, "GET /api/v1/fields/b2/trap-counts": down });
  expect(await screen.findByText("No count is saved for this field this season.")).toBeVisible();
  expect(await screen.findByRole("alert")).toHaveTextContent("not available right now");
});

test("records in Urdu, without any estimate or past season", async () => {
  await setLanguage("ur");
  open("records");
  expect(await screen.findByText(/ابھی کوئی حساب محفوظ نہیں/)).toBeVisible();
  expect(screen.getByText(/ابھی کوئی پچھلی فصل محفوظ نہیں/)).toBeVisible();
});

test("my details: the profile, the data and signing out", async () => {
  open("details");
  expect(await screen.findByLabelText("Name")).toHaveValue("Tester");
  expect(screen.getByRole("button", { name: "Download my data" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Delete my account" })).toBeVisible();
});
