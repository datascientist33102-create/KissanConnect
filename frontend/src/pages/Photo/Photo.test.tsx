import { configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FIELD, openPage, refuse } from "../../features/fields/testKit";
import { loadWords, setLanguage, startI18n } from "../../lib/i18n";
import Photo from "./Photo";

configure({ asyncUtilTimeout: 5_000 });
vi.setConfig({ testTimeout: 30_000 });
beforeAll(async () => {
  await startI18n("en");
  await loadWords("photo");
});
beforeEach(() => {
  URL.createObjectURL = () => "blob:photo";
  URL.revokeObjectURL = () => undefined;
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await setLanguage("en");
});

const CHECK = {
  id: "p1", fieldId: "a1", crop: "wheat", words: "Stripes near the canal", language: "en",
  createdAt: "2026-12-28T09:00:00+00:00", usable: true, visible: "A leaf with yellow stripes.",
  causes: [
    { id: "wheat_yellow_rust", likelihood: "medium", name: { en: "Yellow rust", ur: "زرد کنگی" } },
    { id: "nutrient_or_water_stress", likelihood: "low", name: null },
  ],
  nextChecks: ["Look at ten leaves."], betterPhoto: [],
};
const checks = (more: object = {}) => ({ available: true, dailyLimit: 5, usedToday: 1, checks: [], ...more });
// The Blob of Node, which a real Response gives here, does not fit into the FormData of jsdom.
const picture = () => ({ ok: true, blob: async () => new Blob(["x"], { type: "image/jpeg" }) }) as Response;
const LIST = "GET /api/v1/photo-checks";
const usual = { [LIST]: checks(), "GET /api/v1/photo-checks/p1/photo": picture };
const leaf = () => new File(["x"], "leaf.jpg", { type: "image/jpeg" });
const LIMITS = /a photo cannot prove a disease.*extension officer decides/;

test("a photo is sent and the answer is shown with its limits", async () => {
  const sent = openPage(<Photo />, { ...usual, "POST /api/v1/photo-checks": CHECK }, { at: "/?field=a1" });
  const send = await screen.findByRole("button", { name: "Check the photo" });
  expect(send).toBeDisabled();
  expect(screen.getByText(/are sent to an AI service of another company/)).toBeVisible();
  expect(screen.getByText("You can check 4 more photos today.")).toBeVisible();
  expect(screen.getByLabelText("Take a photo")).toHaveAttribute("capture", "environment");
  expect(screen.getByLabelText("Choose a photo")).not.toHaveAttribute("capture");
  await userEvent.upload(screen.getByLabelText("Take a photo"), leaf());
  expect(screen.getByRole("img", { name: "The photo you chose" })).toBeVisible();
  await userEvent.type(screen.getByLabelText(/What did you notice/), "Stripes near the canal");
  await userEvent.click(send);

  expect(await screen.findByRole("heading", { name: "What the AI sees" })).toHaveFocus();
  const form = sent[0].body as FormData;
  expect(["crop", "fieldId", "words", "language"].map((name) => form.get(name))).toEqual([
    "wheat", "a1", "Stripes near the canal", "en",
  ]);
  expect(form.get("photo")).toBeInstanceOf(Blob);
  expect(screen.getByText("A leaf with yellow stripes.")).toBeVisible();
  expect(screen.getByText("Yellow rust").closest("li")).toHaveTextContent("Yellow rust (possible)");
  expect(screen.getByText("Lack of nutrients or water").closest("li")).toHaveTextContent("(less likely)");
  expect(screen.getByText("Look at ten leaves.")).toBeVisible();
  expect(screen.getByText(LIMITS)).toBeVisible();
});

test("the same photo goes to an expert as a report", async () => {
  const sent = openPage(<Photo />, { ...usual, [LIST]: checks({ checks: [CHECK] }) });
  await userEvent.click(await screen.findByText("Show the photo and the answer"));
  const ask = await screen.findByRole("button", { name: "Ask an expert to check it" });
  await waitFor(() => expect(ask).toBeEnabled());
  await userEvent.click(ask);
  expect(screen.getByLabelText("What do you see?")).toHaveValue("Stripes near the canal");
  await userEvent.click(screen.getByRole("button", { name: "Send report" }));
  expect(await screen.findByText(/The photo is sent/)).toBeVisible();
  expect(sent[0].path).toBe("/api/v1/pest/reports");
  const form = sent[0].body as FormData;
  expect([form.get("fieldId"), form.get("symptoms")]).toEqual([FIELD.id, "Stripes near the canal"]);
  expect(form.get("photo")).toBeInstanceOf(Blob);
});

test("an earlier check can be deleted", async () => {
  const sent = openPage(<Photo />, { ...usual, [LIST]: checks({ checks: [CHECK] }) });
  const list = await screen.findByText("Could be: Yellow rust, Lack of nutrients or water");
  await userEvent.click(within(list.closest("li")!).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(sent).toEqual([{ method: "DELETE", path: "/api/v1/photo-checks/p1", body: undefined }]));
});

test("a photo that shows too little gets advice instead of causes", async () => {
  const unclear = { ...CHECK, usable: false, visible: null, causes: [], nextChecks: [], betterPhoto: ["closer"] };
  openPage(<Photo />, { ...usual, [LIST]: checks({ checks: [unclear] }) });
  await userEvent.click(await screen.findByText("Show the photo and the answer"));
  expect(await screen.findByText("Go closer to the leaf.")).toBeVisible();
  expect(screen.getByText(/did not pass our safety check/)).toBeVisible();
  expect(screen.queryByText("What it could be")).toBeNull();
  expect(screen.queryByRole("button", { name: /Ask an expert/ })).toBeNull();
});

test("a fault is said and the photo stays", async () => {
  openPage(<Photo />, { ...usual, "POST /api/v1/photo-checks": refuse(502, "photo_check_failed") });
  await userEvent.upload(await screen.findByLabelText("Choose a photo"), leaf());
  await userEvent.click(screen.getByRole("button", { name: "Check the photo" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("It was not counted");
  expect(screen.getByText("leaf.jpg")).toBeVisible();
  expect(screen.getByRole("button", { name: "Check the photo" })).toBeEnabled();
});

test("no more photos today, or no AI at all", async () => {
  openPage(<Photo />, { ...usual, [LIST]: checks({ usedToday: 5 }) });
  await userEvent.upload(await screen.findByLabelText("Choose a photo"), leaf());
  expect(screen.getByText("You can check 0 more photos today.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Check the photo" })).toBeDisabled();
});

test("without a model the page says so", async () => {
  openPage(<Photo />, { ...usual, [LIST]: checks({ available: false }) });
  expect(await screen.findByText(/Checking photos is not available right now/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Check the photo" })).toBeNull();
});

test("a visitor reads how it works, in Urdu too", async () => {
  await setLanguage("ur");
  openPage(<Photo />, {}, { user: null });
  expect(screen.getByRole("heading", { level: 1, name: "تصویر کی جانچ" })).toBeVisible();
  expect(screen.getByRole("link", { name: /سائن اِن/ })).toHaveAttribute("href", "/sign-in?next=/photo");
  expect(screen.getByText(/پاکستان سے باہر/)).toBeVisible();
});
