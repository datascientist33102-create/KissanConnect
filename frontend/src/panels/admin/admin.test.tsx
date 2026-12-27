import { readFileSync } from "node:fs";
import { configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { addDialogs, openPanel, refuse } from "../../features/adminpanel/testKit";
import { loadWords, setLanguage, startI18n } from "../../lib/i18n";
import { down } from "../../test/openPage";
import AdminPanel from "./index";

configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });
beforeAll(async () => {
  addDialogs();
  await startI18n("en");
  await loadWords("admin");
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await setLanguage("en");
});

const words = (en: string, ur: string) => ({ en, ur });
const job = (name: string, more: object = {}) => ({
  name, state: "working", late: false, failedTwice: false, running: false, lastSuccessAt: "2026-12-27T16:00:00Z",
  lastFailureAt: null, lastFailure: null, dueAt: "2026-12-28T16:00:00Z", requestedAt: null, ...more,
});
const LATE = job("ingest_mandi", { state: "late", late: true, lastFailureAt: "2026-12-27T13:00:00Z", lastFailure: "MarketSourceError" });
const OVERVIEW = {
  farmers: 1500, fields: 7, alertsThisWeek: 5,
  alertsByProvince: [{ province: "punjab", alerts: 4 }, { province: "moon", alerts: 1 }],
  alertsByDistrict: [{ districtId: "lahore", name: words("Lahore", "لاہور"), alerts: 4 }],
  waiting: { farmerReports: 3, weeklyRows: 2 },
  rules: { total: 60, confirmed: 10, needsChange: 1, waiting: 49 },
  alertsPause: { paused: false, changedAt: null },
  jobs: [job("refresh_weather"), LATE], attention: ["ingest_mandi"],
};
const person = (id: string, more: object = {}) => ({
  id, name: `Person ${id}`, phone: "0300 ••• ••12", district: words("Lahore", "لاہور"), role: "farmer", paused: false,
  pausedAt: null, createdAt: "2026-12-01T05:00:00Z", isYou: false, ...more,
});
const people = (...users: object[]) => ({ users, page: 1, pageSize: 25, total: users.length });
const ALERTS = {
  days: 7, pause: { paused: false, changedAt: null },
  groups: [
    { category: "disease_forecast", subject: "yellow_rust", name: words("Yellow rust", "زرد کنگی"), level: "warning", alerts: 20, notified: 6, fields: 18, districts: 4, lastSentAt: "2026-12-27T05:00:00Z", answers: { helpful: 9, notAccurate: 2, foundPest: 0 } },
    { category: "locusts", subject: "x", name: null, level: "watch", alerts: 1, notified: 0, fields: 1, districts: 1, lastSentAt: "2026-12-27T05:00:00Z", answers: { helpful: 0, notAccurate: 0, foundPest: 0 } },
  ],
};
const scheme = (id: string, more: object = {}) => ({
  id, title: words(`Loan ${id}`, `قرض ${id}`), source: { name: "Official", url: `https://example.gov/${id}` },
  lastVerifiedAt: "2026-12-20T05:00:00Z", closesOn: null, closed: false, shown: true, ...more,
});

const open = (tab: string, answers: Record<string, unknown> = {}, role = "admin") =>
  openPanel(AdminPanel, `/panel/admin${tab && `/${tab}`}`, role, { "/v1/admin/overview": OVERVIEW, ...answers });
const row = (name: RegExp) => screen.findByRole("row", { name });
const dialog = () => within(screen.getByRole("dialog"));

test("the overview names the late job and shows the real numbers", async () => {
  open("");
  expect(await screen.findByRole("heading", { level: 1, name: "Needs attention: Mandi prices." })).toBeVisible();
  expect(screen.getByText("1,500")).toBeVisible();
  expect(screen.getByText("moon")).toBeVisible(); // an unknown province
  expect(screen.getByText(/10 of 60 values are confirmed/)).toBeVisible();
  expect(screen.getByRole("link", { name: /Data and jobs/ })).toHaveTextContent("1");
});

test("the overview says when all is well, when jobs never ran and when alerts are paused", async () => {
  open("", {
    "/v1/admin/overview": { ...OVERVIEW, alertsByProvince: [], attention: [], jobs: [job("run_outlook", { state: "never_run", lastSuccessAt: null })], alertsPause: { paused: true, changedAt: null } },
  });
  expect(await screen.findByRole("heading", { level: 1, name: /some jobs have not run yet/ })).toBeVisible();
  expect(screen.getByText("Risk of the coming days")).toBeVisible();
  expect(screen.getByText("Never")).toBeVisible();
  expect(screen.getByText(/All alerts are paused/)).toBeVisible();
  expect(screen.getByText("No alert was sent in the last 7 days.")).toBeVisible();
});

test.each(["", "people", "alerts", "schemes", "jobs", "log"])("a fault of the server is shown on the tab '%s'", async (tab) => {
  open(tab, { "/v1/admin/overview": down });
  expect(await screen.findByRole("alert")).toHaveTextContent("This feature is not available right now.");
});

test.each(["farmer", "reviewer"])("the role %s sees no content and nothing is asked", async (role) => {
  const { asked } = open("people", {}, role);
  expect(await screen.findByRole("heading", { name: "This panel is not for your account" })).toBeVisible();
  expect(screen.queryByText("People and roles")).toBeNull();
  expect(asked("/admin")).toEqual([]);
});

test.each([
  ["people", { "/v1/admin/users": people() }, "Nobody matches"],
  ["alerts", { "/v1/admin/alerts": { ...ALERTS, groups: [] } }, "No alert was sent in this period"],
  ["schemes", { "/v1/admin/schemes": { schemes: [] } }, "No schemes are saved"],
  ["log", { "/v1/admin/log": { entries: [], page: 1, pageSize: 50, total: 0 } }, "Nothing has been written down yet"],
])("the empty tab %s says so", async (tab, answers, title) => {
  open(tab, answers);
  expect(await screen.findByRole("heading", { name: title })).toBeVisible();
});

test("a role changes only after the question, and cancelling sends nothing", async () => {
  let role = "farmer";
  const { sent } = open("people", {
    "/v1/admin/users": () => Response.json(people(person("a", { role }))),
    "/v1/admin/users/a": () => {
      role = "reviewer";
      return Response.json({});
    },
  });
  const select = await screen.findByRole("combobox", { name: "Role: Person a" });
  await userEvent.selectOptions(select, "reviewer");
  expect(dialog().getByRole("heading")).toHaveTextContent("Change the role of Person a to Crop expert?");
  expect(dialog().getByText(/read farmers’ reports without names/)).toBeVisible();
  await userEvent.click(dialog().getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(select).toHaveValue("farmer");
  expect(sent()).toEqual([]);

  await userEvent.selectOptions(select, "reviewer");
  await userEvent.click(dialog().getByRole("button", { name: "Change the role" }));
  expect(await screen.findByText("Saved and written to the activity log.")).toBeVisible();
  expect(sent()).toEqual([{ url: "/api/v1/admin/users/a", method: "PATCH", body: { role: "reviewer" } }]);
  expect(select).toHaveValue("reviewer");
});

test("pausing a person asks first; allowing does not", async () => {
  const { sent } = open("people", { "/v1/admin/users": people(person("a"), person("b", { paused: true })), "/v1/admin/users/a": {}, "/v1/admin/users/b": {} });
  await userEvent.click(await screen.findByRole("button", { name: "Pause Person a" }));
  expect(sent()).toEqual([]);
  await userEvent.click(dialog().getByRole("button", { name: "Pause" }));
  await waitFor(() => expect(sent()).toHaveLength(1));
  await userEvent.click(screen.getByRole("button", { name: "Allow Person b" }));
  await waitFor(() => expect(sent()).toHaveLength(2));
  expect(sent().map(({ body }) => body)).toEqual([{ paused: true }, { paused: false }]);
});

test.each([
  ["own_account", 403, "You cannot change your own role or pause yourself."],
  ["last_admin", 409, "This is the last administrator. Choose another administrator first."],
  ["not_found", 404, /The account no longer exists/],
])("the refusal %s of a person is explained", async (code, status, text) => {
  open("people", { "/v1/admin/users": people(person("a", { paused: true })), "/v1/admin/users/a": refuse(code, status) });
  await userEvent.click(await screen.findByRole("button", { name: "Allow Person a" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(text);
});

test("your own row has no controls, and an unknown role or missing detail is shown", async () => {
  open("people", { "/v1/admin/users": people(person("me", { role: "admin", isYou: true }), person("b", { role: "surveyor", name: null, phone: null, district: null })) });
  const mine = await row(/Person me/);
  expect(within(mine).queryByRole("combobox")).toBeNull();
  expect(within(mine).queryByRole("button")).toBeNull();
  expect(mine).toHaveTextContent("Administrator");
  expect(screen.getByRole("combobox", { name: "Role: this person" })).toHaveDisplayValue("surveyor");
  expect(await row(/No name given/)).toHaveTextContent("Not given");
});

test("the search asks once after the typing, from the first page", async () => {
  const { asked } = open("people", { "/v1/admin/users": { ...people(person("a")), total: 60 } });
  await userEvent.click(await screen.findByRole("button", { name: "Next" }));
  await waitFor(() => expect(asked("/admin/users?q=&page=2")).toHaveLength(1));
  await userEvent.type(screen.getByRole("searchbox", { name: "Search by name or district" }), "لاہور");
  await waitFor(() => expect(asked(`/admin/users?${new URLSearchParams({ q: "لاہور", page: "1" })}`)).toHaveLength(1));
  expect(asked("/admin/users")).toHaveLength(3);
});

test("alerts show answers and unknown kinds, and another period asks again", async () => {
  const { asked } = open("alerts", { "/v1/admin/alerts": ALERTS });
  const rust = await row(/Yellow rust/);
  expect(rust).toHaveTextContent("Fields: 18, districts: 4");
  expect(rust).toHaveTextContent("Helpful: 9");
  expect(rust).not.toHaveTextContent("Found it");
  expect(await row(/locusts/)).toHaveTextContent("No answers yet");
  await userEvent.selectOptions(screen.getByLabelText("Period"), "30");
  await waitFor(() => expect(asked("/admin/alerts?days=30")).toHaveLength(1));
});

test("pausing all alerts asks first, and the new state is shown", async () => {
  let paused = false;
  const { sent } = open("alerts", {
    "/v1/admin/alerts": () => Response.json({ ...ALERTS, pause: { paused, changedAt: null } }),
    "/v1/admin/alerts/pause": () => {
      paused = !paused;
      return Response.json({ paused, changedAt: null });
    },
  });
  await userEvent.click(await screen.findByRole("button", { name: "Pause all alerts" }));
  expect(dialog().getByText(/No farmer in Pakistan gets a new alert/)).toBeVisible();
  await userEvent.click(dialog().getByRole("button", { name: "Cancel" }));
  expect(sent()).toEqual([]);
  await userEvent.click(screen.getByRole("button", { name: "Pause all alerts" }));
  await userEvent.click(dialog().getByRole("button", { name: "Pause all alerts" }));
  await userEvent.click(await screen.findByRole("button", { name: "Start alerts again" }));
  expect(await screen.findByRole("heading", { name: "Alerts are being sent." })).toBeVisible();
  expect(sent()).toEqual([true, false].map((value) => ({ url: "/api/v1/admin/alerts/pause", method: "PUT", body: { paused: value } })));
});

test("hiding a scheme asks first, showing one does not, and a closed one is explained", async () => {
  const { sent } = open("schemes", {
    "/v1/admin/schemes": { schemes: [scheme("one"), scheme("two", { shown: false }), scheme("three", { closed: true, closesOn: "2026-12-01" })] },
    "/v1/admin/schemes/one": refuse("not_found", 404),
    "/v1/admin/schemes/two": {},
  });
  expect(await screen.findByRole("link", { name: "Open official page: Loan one" })).toHaveAttribute("href", "https://example.gov/one");
  expect(screen.getByText("Not shown, because it is closed")).toBeVisible();
  const one = screen.getByRole("checkbox", { name: "Show to farmers: Loan one" });
  await userEvent.click(one);
  await userEvent.click(dialog().getByRole("button", { name: "Cancel" }));
  expect(sent()).toEqual([]);
  expect(one).toBeChecked();
  await userEvent.click(screen.getByRole("checkbox", { name: "Show to farmers: Loan two" }));
  await waitFor(() => expect(sent()).toEqual([{ url: "/api/v1/admin/schemes/two", method: "PATCH", body: { shown: true } }]));
  await userEvent.click(one);
  await userEvent.click(dialog().getByRole("button", { name: "Hide the scheme" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("This scheme no longer exists.");
});

test("jobs that need help are on top, unknown names stay, and a request is shown", async () => {
  let requestedAt: string | null = null;
  const { sent } = open("jobs", {
    "/v1/admin/jobs": () =>
      Response.json({ jobs: [job("make_surveys"), job("moon_job", { state: "sleeping", lastFailureAt: "2026-12-27T13:00:00Z", lastFailure: "KeyError" }), { ...LATE, requestedAt }] }),
    "/v1/admin/jobs/ingest_mandi/run": () => {
      requestedAt = "2026-12-28T05:00:00Z";
      return Response.json({}, { status: 202 });
    },
  });
  const [, first] = await screen.findAllByRole("row");
  expect(first).toHaveTextContent("Mandi prices");
  expect(first).toHaveTextContent("The price source did not answer correctly");
  expect(screen.getByText("Survey reports")).toBeVisible();
  const moon = await row(/moon_job/);
  expect(moon).toHaveTextContent("sleeping");
  expect(moon).toHaveTextContent("KeyError");
  await userEvent.click(screen.getByRole("button", { name: "Run now: Mandi prices" }));
  expect(await screen.findByText("Asked for, starts soon")).toBeVisible();
  expect(screen.getByRole("button", { name: "Run now: Mandi prices" })).toBeDisabled();
  expect(sent()).toEqual([{ url: "/api/v1/admin/jobs/ingest_mandi/run", method: "POST", body: undefined }]);
});

test.each([
  ["job_running", "This job is running now. Wait for its result."],
  ["job_requested", "This job has already been asked for. It starts soon."],
])("the refusal %s of a job is explained", async (code, text) => {
  open("jobs", { "/v1/admin/jobs": { jobs: [job("run_risk")] }, "/v1/admin/jobs/run_risk/run": refuse(code) });
  await userEvent.click(await screen.findByRole("button", { name: /^Run now/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent(text);
});

test("the log says what happened in words and keeps unknown codes", async () => {
  const entry = (id: number, action: string, detail: object = {}, more: object = {}) => ({ id, at: "2026-12-27T05:00:00Z", action, role: "admin", personName: null, detail, ...more });
  open("log", {
    "/v1/admin/schemes": { schemes: [scheme("one")] },
    "/v1/pest/catalog": { preview: true, pests: [{ id: "yellow_rust", crop: "wheat", kind: "disease", name: words("Yellow rust", "زرد کنگی"), signs: words("", "") }] },
    "/v1/admin/log": {
      page: 1, pageSize: 50, total: 120,
      entries: [
        entry(6, "role.changed", { from: "farmer", to: "reviewer" }, { personName: "Bilal" }),
        entry(5, "report.approved", { crop: "wheat", pest: "yellow_rust", district: "lahore" }, { role: "reviewer" }),
        entry(4, "scheme.hidden", { scheme: "one" }),
        entry(3, "job.requested", { job: "run_outlook" }),
        entry(2, "role.reviewer", {}, { role: null }),
        entry(1, "moon.landed", { crater: "big" }),
        entry(0, "role"),
      ],
    },
  });
  const line = async (text: string) => (await screen.findByText(text)).closest("li")!;
  expect(await line("Role changed")).toHaveTextContent(/Bilal.*Before: Farmer.*Now: Crop expert/);
  expect(await line("Report confirmed")).toHaveTextContent(/by: Crop expert/);
  expect(await screen.findByText("Pest or disease: Yellow rust")).toBeVisible();
  expect(await screen.findByText("District: Lahore")).toBeVisible();
  expect(await screen.findByText("Scheme: Loan one")).toBeVisible();
  expect(screen.getByText("Job: Risk of the coming days")).toBeVisible();
  expect(await line("Role set to crop expert")).toHaveTextContent("role not recorded");
  expect(await line("moon.landed")).toHaveTextContent("crater: big");
  expect(screen.getByText("role")).toBeVisible();
  expect(screen.getByText("Page 1 of 3")).toBeVisible();
});

test("the tabs are in Urdu", async () => {
  await setLanguage("ur");
  open("jobs", { "/v1/admin/jobs": { jobs: [job("run_outlook"), job("make_surveys")] } });
  expect(await screen.findByText("آنے والے دنوں کا خطرہ")).toBeVisible();
  expect(screen.getByText("سروے کی رپورٹیں")).toBeVisible();
  expect(screen.getByRole("link", { name: /لوگ اور کردار/ })).toBeVisible();
});

test("every job of the server has a name and a time in both languages", async () => {
  const schedule = readFileSync("../backend/app/jobs/schedule.py", "utf8"); // tests run in frontend/
  const [en, ur] = await Promise.all([
    import("../../locales/en/later/admin.json"),
    import("../../locales/ur/later/admin.json"),
  ]);
  const names = [...schedule.matchAll(/^ {4}"(\w+)":/gm)].map(([, name]) => name).sort();
  expect(names).toContain("run_outlook");
  for (const { jobs } of [en.default, ur.default]) {
    expect(Object.keys(jobs.names).sort()).toEqual(names);
    expect(Object.keys(jobs.when).sort()).toEqual(names);
  }
});
