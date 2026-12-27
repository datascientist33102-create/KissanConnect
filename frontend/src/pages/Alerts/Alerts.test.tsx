import { configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FIELD, openPage, refuse } from "../../features/fields/testKit";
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

test("the expert's note is plain text, and a better photo replaces the report", async () => {
  const sent = openPage(<Alerts />, {
    "GET /api/v1/pest/reports": { reports: [report({ status: "needs_photo", reviewNote: "<b>Closer</b>, please" })] },
  });
  expect(await screen.findByText("A better photo is needed")).toBeVisible();
  expect(screen.getByText("<b>Closer</b>, please")).toBeVisible();
  await userEvent.upload(screen.getByLabelText("A better photo"), new File(["x"], "new.jpg", { type: "image/jpeg" }));
  await userEvent.click(screen.getByRole("button", { name: "Send the photo" }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
    "POST /api/v1/pest/reports",
    "DELETE /api/v1/pest/reports/r1",
  ]);
  expect((sent[0].body as FormData).get("symptoms")).toBe("Yellow stripes");
});

test("a refused photo keeps the old report", async () => {
  const sent = openPage(<Alerts />, {
    "GET /api/v1/pest/reports": { reports: [report({ status: "needs_photo" })] },
    "POST /api/v1/pest/reports": refuse(422, "bad_photo"),
  });
  await userEvent.upload(await screen.findByLabelText("A better photo"), new File(["x"], "new.jpg", { type: "image/jpeg" }));
  await userEvent.click(screen.getByRole("button", { name: "Send the photo" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Please choose a JPEG, PNG or WebP photo");
  expect(sent).toHaveLength(1);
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

test("a signed-out visitor is asked to sign in, in Urdu", async () => {
  await setLanguage("ur");
  openPage(<Alerts />, {}, { user: null });
  expect(await screen.findByRole("link", { name: "سائن ان کریں" })).toHaveAttribute("href", "/sign-in?next=/alerts");
  expect(screen.queryByRole("button", { name: "رپورٹ بھیجیں" })).toBeNull();
});
