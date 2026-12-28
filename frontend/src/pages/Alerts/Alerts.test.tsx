import { configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FIELD, openPage as open, outlook, refuse, RUST } from "../../features/fields/testKit";
import { setLanguage, startI18n } from "../../lib/i18n";
import Alerts from "./Alerts";

// A busy computer needs time.
configure({ asyncUtilTimeout: 5_000 });
vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => startI18n("en"));
afterEach(async () => {
  vi.unstubAllGlobals();
  await setLanguage("en");
});

const LEVELS = { ...outlook([34, 41, 30]), crop: "wheat", sowing: null };
const mapOf = (districts: object[]) => ({
  preview: true, source: LEVELS.source, updatedAt: LEVELS.updatedAt, old: false, pest: RUST, day: "2026-12-28", days: ["2026-12-28"], districts,
});
const SATELLITE = {
  credit: "Contains modified Copernicus Sentinel data",
  landSource: { name: "ESA WorldCover 2021", url: "https://esa-worldcover.org/en" },
  checkedAt: null,
};
const PUBLIC = {
  "GET /api/v1/satellite/districts": { ...SATELLITE, newestDay: null, seen: 0, watched: 122 },
  "GET /api/v1/satellite/districts/sahiwal": { ...SATELLITE, state: "waiting", squares: 3, now: null, passes: [], picture: null },
  "GET /api/v1/pest/catalog": { preview: true, pests: [RUST] },
  "GET /api/v1/outlook": LEVELS,
  "GET /api/v1/outlook/map": mapOf([
    { id: "sahiwal", score: 34, level: "watch", reason: null },
    { id: "gilgit", score: null, level: null, reason: "no_calendar" },
  ]),
  "GET /api/v1/official-alerts": { updatedAt: null, alerts: [] },
  "GET /api/v1/push/key": { publicKey: null },
};
/** The page also asks for the public part, so every test has answers for it. */
const openPage = (...[page, answers, options]: Parameters<typeof open>) => open(page, { ...PUBLIC, ...answers }, options);

const ALERT = {
  id: "x1", field: { id: "a1", name: "North plot" }, category: "disease_forecast", subject: "yellow_rust",
  level: "warning", createdAt: "2026-12-27T03:00:00+00:00", read: false, feedback: null,
  text: { title: "Yellow rust is possible", body: "Look at the leaves.", steps: ["Walk"], confidence: "", disclaimer: "", byModel: false },
};
const report = (more: object) => ({
  id: "r1", fieldId: "a1", symptoms: "Yellow stripes", hasPhoto: true, createdAt: "2026-12-27T03:00:00+00:00",
  status: "pending", confirmedPest: null, reviewNote: null, ...more,
});

test("an alert is shown, marked as read and answered", async () => {
  const sent = openPage(<Alerts />, { "GET /api/v1/alerts": { alerts: [ALERT] } });
  const card = await screen.findByRole("article");
  expect(within(card).getByText("Warning")).toBeVisible();
  expect(within(card).getByRole("link", { name: "North plot" })).toHaveAttribute("href", "/farm/a1");
  await userEvent.click(within(card).getByRole("button", { name: "I found it" }));
  await waitFor(() => expect(sent.map(({ path }) => path)).toEqual(["/api/v1/alerts/read", "/api/v1/alerts/x1/feedback"]));
  expect(sent[1].body).toEqual({ answer: "found_pest" });
});

test("a report is sent for the chosen field", async () => {
  const sent = openPage(<Alerts />, {
    "GET /api/v1/fields": { fields: [FIELD, { ...FIELD, id: "b2", name: "Canal side" }] },
  });
  expect(await screen.findByText("No alerts for your fields")).toBeVisible();
  expect(await screen.findByRole("link", { name: "See the map and every day" })).toHaveAttribute("href", "/forecast");
  await userEvent.selectOptions(await screen.findByLabelText("Field"), "Canal side");
  await userEvent.type(screen.getByLabelText("What do you see?"), "Yellow stripes");
  const file = new File(["x"], "leaf.jpg", { type: "image/jpeg" });
  await userEvent.upload(screen.getByLabelText("Photo (optional)"), file);
  expect(screen.getByText("leaf.jpg")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Send report" }));
  expect(await screen.findByText(/Report sent/)).toBeVisible();
  const form = sent[0].body as FormData;
  expect([form.get("fieldId"), form.get("symptoms")]).toEqual(["b2", "Yellow stripes"]);
  expect(form.get("photo")).toBeInstanceOf(Blob);
  expect(screen.getByLabelText("What do you see?")).toHaveValue("");
  expect(screen.queryByText("leaf.jpg")).toBeNull();
});

async function sendNewPhoto() {
  await userEvent.upload(await screen.findByLabelText("A better photo"), new File(["x"], "new.jpg", { type: "image/jpeg" }));
  await userEvent.click(screen.getByRole("button", { name: "Send the photo" }));
}

test("a better photo replaces the old one, and the expert's note stays as plain text", async () => {
  let status = "needs_photo";
  const sent = openPage(<Alerts />, {
    "GET /api/v1/pest/reports": () => Response.json({ reports: [report({ status, reviewNote: "<b>Closer</b>, please" })] }),
    "PUT /api/v1/pest/reports/r1/photo": () => {
      status = "pending";
      return Response.json(report({ status }));
    },
  });
  expect(await screen.findByText("A better photo is needed")).toBeVisible();
  await sendNewPhoto();
  expect(await screen.findByText("Waiting for review")).toBeVisible();
  expect(screen.getByText(/The new photo is sent/)).toBeVisible();
  expect(screen.getByText("<b>Closer</b>, please")).toBeVisible();
  expect(screen.queryByLabelText("A better photo")).toBeNull();
  expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual(["PUT /api/v1/pest/reports/r1/photo"]);
  const form = sent[0].body as FormData;
  expect([...form.keys()]).toEqual(["photo"]);
  expect(form.get("photo")).toBeInstanceOf(Blob);
});

test.each([
  [422, "bad_photo", "Please choose a JPEG, PNG or WebP photo"],
  [429, "rate_limited", "You have sent many photos today"],
])("a photo refused with %s %s keeps the form", async (status, code, text) => {
  openPage(<Alerts />, {
    "GET /api/v1/pest/reports": { reports: [report({ status: "needs_photo" })] },
    "PUT /api/v1/pest/reports/r1/photo": refuse(status, code),
  });
  await sendNewPhoto();
  expect(await screen.findByRole("alert")).toHaveTextContent(text);
  expect(screen.getByLabelText("A better photo")).toBeInTheDocument();
});

test("if no photo is needed any more, the reason stays beside the present state", async () => {
  let status = "needs_photo";
  openPage(<Alerts />, {
    "GET /api/v1/pest/reports": () => Response.json({ reports: [report({ status })] }),
    "PUT /api/v1/pest/reports/r1/photo": () => {
      status = "approved";
      return refuse(409, "photo_not_requested")();
    },
  });
  await sendNewPhoto();
  expect(await screen.findByText("Confirmed")).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent("No new photo is needed");
});

test("the own photo is loaded when it is opened, and again after it was replaced", async () => {
  let status = "needs_photo";
  const load = vi.fn(() => new Response("x"));
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:photo", revokeObjectURL: () => undefined }));
  openPage(<Alerts />, {
    "GET /api/v1/pest/reports": () => Response.json({ reports: [report({ status })] }),
    "GET /api/v1/pest/reports/r1/photo": load,
    "PUT /api/v1/pest/reports/r1/photo": () => {
      status = "pending";
      return Response.json(report({ status }));
    },
  });
  const summary = await screen.findByText("Show my photo");
  expect(load).not.toHaveBeenCalled();
  await userEvent.click(summary);
  expect(await screen.findByRole("img", { name: "The photo you sent" })).toHaveAttribute("src", "blob:photo");
  const before = load.mock.calls.length;
  await sendNewPhoto();
  await screen.findByText("Waiting for review");
  await waitFor(() => expect(load.mock.calls.length).toBeGreaterThan(before));
});

test("without a field the report asks for one first", async () => {
  openPage(<Alerts />, { "GET /api/v1/fields": { fields: [] } });
  expect(await screen.findByText(/Add a field first/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Send report" })).toBeNull();
});

test("an error can be tried again", async () => {
  openPage(<Alerts />, { "GET /api/v1/alerts": refuse(503, "database_unavailable") });
  expect((await screen.findAllByRole("alert"))[0]).toHaveTextContent("not available right now");
});

const visitor = { user: null };
beforeEach(() => localStorage.setItem("kc-district", "sahiwal"));

test("a visitor without an account sees the level of the district, why, and what to look for", async () => {
  openPage(<Alerts />, {}, visitor);
  expect(await screen.findByRole("heading", { name: "Pest risk this week: Sahiwal" })).toBeVisible();
  expect(await screen.findByRole("heading", { name: "Wheat in Sahiwal: look at the crop on your next visit to the field." })).toBeVisible();
  const card = screen.getByRole("article");
  expect(within(card).getByRole("heading", { name: /Yellow rust/ })).toBeVisible();
  expect(card).toHaveTextContent("41 of 100");
  expect(card).toHaveTextContent("Tuesday, 29 Dec");
  expect(card).toHaveTextContent("The weather suits it on 5 of the 8 days up to then. 1 report from the area is included.");
  expect(card).toHaveTextContent("What to look forYellow stripes on the leaves.");
  expect(screen.getAllByText("Preview").length).toBeGreaterThan(0);
  expect(screen.getAllByRole("link", { name: "Open-Meteo.com" }).length).toBeGreaterThan(0);
  expect(await screen.findByText(/1 of 1 districts are above Low/)).toBeVisible();
  expect(screen.getByText(/No official alert for Punjab is stored here/)).toBeVisible();
});

test("the offer names what an account adds, and no notification that cannot be sent", async () => {
  openPage(<Alerts />, {}, visitor);
  const button = await screen.findByRole("link", { name: "Create a free account" });
  expect(button).toHaveAttribute("href", "/sign-in?mode=register&next=/alerts");
  expect(screen.getByRole("link", { name: "Add my field" })).toHaveAttribute("href", "/farm/new");
  expect(screen.queryByText(/notification on your phone/)).toBeNull();
});

test("a quiet week is called low, not an alert", async () => {
  openPage(
    <Alerts />,
    {
      "GET /api/v1/outlook": { ...LEVELS, pests: outlook([3, 4, 2]).pests },
      "GET /api/v1/outlook/map": mapOf([{ id: "sahiwal", score: 3, level: "low", reason: null }]),
      "GET /api/v1/push/key": { publicKey: "key" },
    },
    visitor,
  );
  expect(await screen.findByRole("heading", { name: "Wheat in Sahiwal: the risk is low on all coming days." })).toBeVisible();
  expect(await screen.findByText(/the risk is low in all 1 districts that have a value/)).toBeVisible();
  expect(await screen.findByText(/notification on your phone/)).toBeVisible();
});

test("old values are not told as the present risk", async () => {
  openPage(<Alerts />, { "GET /api/v1/outlook": { ...LEVELS, old: true } }, visitor);
  expect(await screen.findByRole("heading", { name: "Wheat in Sahiwal: the risk is not known." })).toBeVisible();
  expect(screen.getByText(/This data is old/)).toBeVisible();
});

test("the location chooses the nearest district, and says that it may be the wrong one", async () => {
  vi.stubGlobal(
    "navigator",
    Object.assign(Object.create(navigator), {
      geolocation: { getCurrentPosition: (done: (at: unknown) => void) => done({ coords: { latitude: 35.8, longitude: 74.4, accuracy: 900 } }) },
    }),
  );
  openPage(<Alerts />, {}, visitor);
  await screen.findByRole("option", { name: "Gilgit" });
  await userEvent.click(screen.getByRole("button", { name: "Use my location" }));
  expect(await screen.findByText(/Gilgit has the district centre nearest to you. If you live in another district/)).toBeVisible();
  expect(screen.getByLabelText("District")).toHaveValue("gilgit");
  expect(localStorage.getItem("kc-district")).toBe("gilgit");
});

test("signed in, the own alerts come before the public part, and nothing is offered", async () => {
  openPage(<Alerts />, { "GET /api/v1/alerts": { alerts: [ALERT] } });
  const near = await screen.findByRole("heading", { name: "Pest risk this week: Sahiwal" });
  const mine = screen.getByRole("heading", { name: "Your alerts" });
  expect(mine.compareDocumentPosition(near) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Create a free account" })).toBeNull();
});

test("a visitor reads the page in Urdu and finds the way to sign in", async () => {
  await setLanguage("ur");
  openPage(<Alerts />, {}, visitor);
  expect(await screen.findByRole("link", { name: "سائن ان کریں" })).toHaveAttribute("href", "/sign-in?next=/alerts");
  expect(await screen.findByRole("heading", { name: "ساہیوال میں گندم: کھیت کے اگلے چکر میں فصل دیکھیں۔" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "رپورٹ بھیجیں" })).toBeNull();
});
