import { configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openPanel, refuse } from "../../features/adminpanel/testKit";
import { loadWords, setLanguage, startI18n } from "../../lib/i18n";
import { down } from "../../test/openPage";
import ExpertPanel from "./index";

configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });
beforeAll(async () => {
  await startI18n("en");
  await loadWords("expert");
  URL.createObjectURL = () => "blob:photo";
  URL.revokeObjectURL = () => undefined;
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await setLanguage("en");
});

const words = (en: string, ur: string) => ({ en, ur });
const OVERVIEW = {
  waiting: { farmerReports: 2, weeklyRows: 1, ruleValues: 4 },
  reportsByDistrict: [{ districtId: "quetta", name: words("Quetta", "کوئٹہ"), reports: 3 }],
};
const REPORT = {
  id: "r1", status: "waiting", crop: "wheat", cropDay: 49, symptoms: "<b>Yellow</b> stripes", hasPhoto: true,
  createdAt: "2026-12-27T05:00:00Z", district: { id: "quetta", name: words("Quetta", "کوئٹہ") },
  confirmedPest: null, note: null, reviewedAt: null,
};
const PESTS = [
  { id: "yellow_rust", crop: "wheat", kind: "disease", name: words("Yellow rust", "زرد کنگی"), signs: words("", "") },
  { id: "whitefly", crop: "cotton", kind: "pest", name: words("Whitefly", "سفید مکھی"), signs: words("", "") },
];
const reports = (...list: object[]) => ({ reports: list, pests: PESTS, page: 1, pageSize: 25, total: list.length });
const WEEK = {
  id: 1, sourceUrl: "https://example.gov/report.pdf", crop: "wheat", weekStart: "2026-12-14", weekEnd: "2026-12-20",
  problems: ["Page 2: columns not found"],
  rows: [
    { id: 11, districtName: "Lahore", districtId: "lahore", values: { spots: 120, yellow_rust_pct: 2, new_measure: 7 }, status: "pending" },
    { id: 12, districtName: "Atock", districtId: null, values: { spots: 96 }, status: "pending" },
    { id: 13, districtName: "Quetta", districtId: "quetta", values: {}, status: "approved" },
  ],
};
const rule = (more: object) => ({
  id: "fusion.bias", version: "3", crop: "wheat", group: words("Score", "سکور"), label: words("Start", "آغاز"),
  value: words("-4", "-4"), source: { name: "FAO", url: "https://example.org/fao" }, toSettle: null, status: "waiting", review: null, ...more,
});
const COTTON = rule({
  id: "pink_bollworm.base_temperature", version: "guide-1", crop: "cotton", group: words("Pink bollworm", "گلابی سنڈی"),
  label: words("Base temperature", "بنیادی درجہ حرارت"), value: words("12.8 to 13 °C", "12.8 تا 13 °C"), source: null, toSettle: words("One value", "ایک قدر"),
});

const open = (tab: string, answers: Record<string, unknown> = {}, role = "reviewer") =>
  openPanel(ExpertPanel, `/panel/expert${tab && `/${tab}`}`, role, { "/v1/review": OVERVIEW, ...answers });
const photo = () => new Response("x");
const row = (name: RegExp) => screen.findByRole("row", { name });

test("the overview says what waits and where reports come from", async () => {
  open("");
  expect(await screen.findByRole("heading", { level: 1, name: "2 farmer reports are waiting for you." })).toBeVisible();
  expect(screen.getByRole("link", { name: "Start checking" })).toHaveAttribute("href", "/panel/expert/reports");
  expect(screen.getByText("1 row")).toBeVisible();
  expect(screen.getByText("4 values")).toBeVisible();
  expect(screen.getByText("Quetta").closest("li")).toHaveTextContent("Quetta3");
});

test("an empty overview says so, and a fault offers to try again", async () => {
  open("", { "/v1/review": { waiting: { farmerReports: 0, weeklyRows: 0, ruleValues: 0 }, reportsByDistrict: [] } });
  expect(await screen.findByRole("heading", { level: 1, name: "No farmer report is waiting." })).toBeVisible();
  expect(screen.getByText(/No farmer sent a report/)).toBeVisible();
  expect(screen.queryByRole("link", { name: "Start checking" })).toBeNull();
});

test.each(["", "reports", "figures", "rules"])("a fault of the server is shown on the tab '%s'", async (tab) => {
  open(tab, { "/v1/review": down });
  expect(await screen.findByRole("alert")).toHaveTextContent("This feature is not available right now.");
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
});

test.each(["farmer", "admin"])("the role %s sees no content and nothing is asked", async (role) => {
  const { asked } = open("reports", {}, role);
  expect(await screen.findByRole("heading", { name: "This panel is not for your account" })).toBeVisible();
  expect(screen.queryByText("Farmer reports")).toBeNull();
  expect([...asked("/review"), ...asked("/farmer-reports")]).toEqual([]);
});

test("a report is shown as plain text with its photo, and confirming needs a pest of the same crop", async () => {
  let list = reports(REPORT, { ...REPORT, id: "r2", symptoms: "Second one", hasPhoto: false });
  const { sent, asked } = open("reports", {
    "/v1/farmer-reports": () => Response.json(list),
    "/v1/pest/reports/r1/photo": photo,
    "/v1/farmer-reports/r1/review": () => {
      list = reports({ ...REPORT, id: "r2", symptoms: "Second one", hasPhoto: false }, { ...REPORT, status: "confirmed", confirmedPest: "yellow_rust", note: "Good photo" });
      return Response.json({});
    },
  });
  expect(await screen.findByRole("heading", { name: "Wheat, day 49, Quetta" })).toBeVisible();
  expect(screen.getAllByText("<b>Yellow</b> stripes")).toHaveLength(2);
  expect(await screen.findByAltText("Photo sent by the farmer")).toHaveAttribute("src", "blob:photo");
  expect(new Headers(asked("/pest/reports/r1/photo")[0][1]?.headers).get("Authorization")).toBe("Bearer token");
  expect(screen.queryByRole("option", { name: "Whitefly" })).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Choose what it shows first.");
  expect(sent()).toEqual([]);

  await userEvent.selectOptions(screen.getByLabelText("What does it show?"), "yellow_rust");
  await userEvent.type(screen.getByLabelText("Note for the farmer (optional)"), "Good photo");
  await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
  expect(await screen.findByText(/Saved as confirmed/)).toBeVisible();
  expect(sent()).toEqual([
    { url: "/api/v1/farmer-reports/r1/review", method: "POST", body: { decision: "confirmed", pest: "yellow_rust", note: "Good photo" } },
  ]);
  // The next waiting report opens; the decided one can still be read, but not decided.
  expect(screen.getByRole("region", { name: "The open report" })).toHaveTextContent("Second one");
  await userEvent.click(screen.getByRole("button", { name: /Yellow.*Confirmed/ }));
  expect(screen.getByText("It shows: Yellow rust")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
});

test.each([
  ["Not confirmed", "not_confirmed", /Saved as not confirmed/],
  ["Ask for a better photo", "better_photo", /asked for a better photo/],
])("'%s' sends its decision", async (button, decision, answer) => {
  const { sent } = open("reports", { "/v1/farmer-reports": reports({ ...REPORT, hasPhoto: false }), "/v1/farmer-reports/r1/review": {} });
  expect(await screen.findByText("No photo was sent.")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: button }));
  expect(await screen.findByText(answer)).toBeVisible();
  expect(sent()[0].body).toEqual({ decision });
});

test.each([
  ["unsafe_note", 422, "The note names a pesticide or an amount. Please remove it."],
  ["not_found", 404, "This report is already decided, or the farmer deleted it."],
])("the refusal %s of a report is explained, and the note stays", async (code, status, text) => {
  open("reports", { "/v1/farmer-reports": reports({ ...REPORT, hasPhoto: false }), "/v1/farmer-reports/r1/review": refuse(code, status) });
  await userEvent.type(await screen.findByLabelText("Note for the farmer (optional)"), "Use it");
  await userEvent.click(screen.getByRole("button", { name: "Not confirmed" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(text);
  expect(screen.getByLabelText("Note for the farmer (optional)")).toHaveValue("Use it");
});

test("unknown crops and states, a missing age and a lost photo do not break a report", async () => {
  open("reports", { "/v1/farmer-reports": reports({ ...REPORT, crop: "mustard", cropDay: null, status: "sleeping" }), "/v1/pest/reports/r1/photo": down });
  expect(await screen.findByRole("heading", { name: "mustard, Quetta" })).toBeVisible();
  expect(screen.getAllByText("sleeping")).toHaveLength(2);
  expect(await screen.findByRole("alert")).toHaveTextContent("The photo could not be loaded.");
});

test("a report whose photo was replaced says so and keeps the note", async () => {
  open("reports", {
    "/v1/farmer-reports": reports({ ...REPORT, note: "Closer please", reviewedAt: "2026-12-27T06:00:00Z" }),
    "/v1/pest/reports/r1/photo": photo,
  });
  expect(await screen.findByText("The farmer sent a new photo.")).toBeVisible();
  expect(screen.getByText("Closer please")).toBeVisible();
  expect(screen.getByText("New photo, waiting")).toBeVisible();
  expect(screen.getByRole("button", { name: "Confirm" })).toBeVisible();
});

test("a photo is asked for again each time its report is opened", async () => {
  const { asked } = open("reports", {
    "/v1/farmer-reports": reports(REPORT, { ...REPORT, id: "r2", symptoms: "Second one", hasPhoto: false }),
    "/v1/pest/reports/r1/photo": photo,
  });
  await screen.findByAltText("Photo sent by the farmer");
  await userEvent.click(screen.getByRole("button", { name: /Second one/ }));
  await userEvent.click(screen.getByRole("button", { name: /Yellow/ }));
  await waitFor(() => expect(asked("/pest/reports/r1/photo")).toHaveLength(2));
});

test("the filter and the pages ask the server again; an empty list says so", async () => {
  const { asked } = open("reports", {
    "/v1/farmer-reports?status=all&page=": { ...reports({ ...REPORT, hasPhoto: false }), total: 30 },
    "/v1/farmer-reports?status=waiting": reports(),
  });
  await userEvent.click(await screen.findByRole("button", { name: "Next" }));
  await waitFor(() => expect(asked("/farmer-reports?status=all&page=2")).toHaveLength(1));
  await userEvent.click(screen.getByRole("button", { name: "Only waiting" }));
  expect(await screen.findByRole("heading", { name: "No report is waiting" })).toBeVisible();
  expect(asked("/farmer-reports?status=waiting&page=1")).toHaveLength(1);
});

test("weekly rows show missing and unknown measures, and are approved one by one", async () => {
  let week = WEEK;
  const { sent } = open("figures", {
    "/v1/weekly-figures": () => Response.json({ reports: [week] }),
    "/v1/weekly-figures/11/review": () => {
      week = { ...WEEK, rows: WEEK.rows.map((item) => (item.id === 11 ? { ...item, status: "approved" } : item)) };
      return Response.json({});
    },
  });
  const lahore = await row(/Lahore/);
  expect(lahore).toHaveTextContent("120");
  expect(lahore).toHaveTextContent("2%");
  expect(within(lahore).getByText("Could not be read")).toBeVisible(); // aphids
  expect(screen.getByRole("columnheader", { name: "new_measure" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Open the original report" })).toHaveAttribute("href", WEEK.sourceUrl);
  await userEvent.click(within(lahore).getByRole("button", { name: "Approve" }));
  expect(await within(await row(/Lahore/)).findByText("Approved")).toBeVisible();
  expect(sent()).toEqual([{ url: "/api/v1/weekly-figures/11/review", method: "POST", body: { decision: "approved" } }]);
});

test("a row with an unknown district needs one from the list before it is approved", async () => {
  const { sent } = open("figures", { "/v1/weekly-figures": { reports: [{ ...WEEK, sourceUrl: "file" }] }, "/v1/weekly-figures/12/review": refuse("not_found", 404) });
  const atock = await row(/Atock/);
  expect(screen.queryByRole("link", { name: "Open the original report" })).toBeNull();
  await userEvent.click(within(atock).getByRole("button", { name: "Approve" }));
  expect(within(atock).getByRole("alert")).toHaveTextContent("Choose the district of this row first.");
  expect(sent()).toEqual([]);
  await userEvent.selectOptions(within(atock).getByRole("combobox"), "attock");
  await userEvent.click(within(atock).getByRole("button", { name: "Approve" }));
  expect(await within(atock).findByRole("alert")).toHaveTextContent("This row is already decided.");
  expect(sent()[0].body).toEqual({ decision: "approved", districtId: "attock" });
});

test("no weekly report is said honestly", async () => {
  open("figures", { "/v1/weekly-figures": { reports: [] } });
  expect(await screen.findByRole("heading", { name: "No weekly report yet" })).toBeVisible();
});

test("rule values show their source or that there is none, and are confirmed with their version", async () => {
  const { sent } = open("rules", { "/v1/rules": { rules: [rule({}), COTTON] }, "/v1/rules/fusion.bias/review": {} });
  expect(await screen.findByRole("link", { name: "FAO" })).toHaveAttribute("href", "https://example.org/fao");
  expect(screen.getByRole("heading", { name: "Cotton: Pink bollworm" })).toBeVisible();
  const cotton = await row(/Base temperature/);
  expect(cotton).toHaveTextContent("No source");
  expect(cotton).toHaveTextContent("One value");
  await userEvent.click(within(await row(/Start/)).getByRole("button", { name: "Confirm" }));
  await waitFor(() => expect(sent()).toHaveLength(1));
  expect(sent()[0]).toMatchObject({ url: "/api/v1/rules/fusion.bias/review", body: { decision: "confirmed", version: "3" } });
});

test("asking for a change needs a comment; cancelling sends nothing; a changed rule is explained", async () => {
  const { sent } = open("rules", { "/v1/rules": { rules: [COTTON] }, "/v1/rules/pink_bollworm.base_temperature/review": refuse("rule_changed") });
  await userEvent.click(await screen.findByRole("button", { name: "Needs change" }));
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("textbox")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Needs change" }));
  await userEvent.type(screen.getByRole("textbox"), "   ");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(sent()).toEqual([]);
  await userEvent.type(screen.getByRole("textbox"), "Use 12.8");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("This rule has a new version.");
  expect(sent()[0].body).toEqual({ decision: "needs_change", version: "guide-1", comment: "Use 12.8" });
});

test("a decided value shows who decided, and can be decided again", async () => {
  open("rules", { "/v1/rules": { rules: [rule({ status: "needs_change", review: { comment: "Too low", at: "2026-12-20T05:00:00Z", byYou: false } })] } });
  expect(await screen.findByText("Too low")).toBeVisible();
  expect(screen.getByText(/^By another expert/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Decide again" }));
  expect(screen.getByRole("button", { name: "Confirm" })).toBeVisible();
});

test("without a partner the visits tab says that visits are not possible", async () => {
  open("visits");
  expect(await screen.findByRole("heading", { name: "Field visits are not possible yet" })).toBeVisible();
});

test("the tabs are in Urdu", async () => {
  await setLanguage("ur");
  open("rules", { "/v1/rules": { rules: [COTTON] } });
  expect(await screen.findByText("بنیادی درجہ حرارت")).toBeVisible();
  expect(screen.getByText("ماخذ نہیں")).toBeVisible();
  expect(screen.getByRole("link", { name: /کسانوں کی رپورٹیں/ })).toBeVisible();
});
