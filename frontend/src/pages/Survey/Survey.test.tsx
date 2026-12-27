import { configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FIELD, openPage, outlook, refuse } from "../../features/fields/testKit";
import { loadWords, setLanguage, startI18n } from "../../lib/i18n";
import Survey from "./Survey";

// A busy computer needs time.
configure({ asyncUtilTimeout: 5_000 });
vi.setConfig({ testTimeout: 30_000 });
beforeAll(async () => {
  await startI18n("en");
  await loadWords("survey");
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "share");
  await setLanguage("en");
});

const survey = (more: object = {}) => ({
  id: "s1", fieldId: "a1", fieldName: "North plot", kind: "space", status: "received", reason: null, worry: null,
  contactConsent: false, createdAt: "2026-12-27T03:00:00+00:00", updatedAt: "2026-12-27T03:00:00+00:00", ...more,
});
const facts = (more: object = {}) => ({
  madeAt: "2026-12-27T03:05:00+00:00",
  version: 1,
  madeOn: "2026-12-27",
  field: { name: "North plot", acres: 10.5, districtId: "sahiwal", crop: "wheat", sowingDate: "2026-11-08", cropAge: 49 },
  image: { date: "2026-12-25", ageDays: 2, sceneCloudPercent: 12, clearPercent: 97, pictures: ["rgb", "ndvi"], credit: "Copernicus Sentinel data" },
  growth: {
    badge: "watch", reasons: ["below_normal"], ndvi: 0.62, change10d: -0.08, trend: "falling", percentVsNormal: -12,
    observations: [{ date: "2026-12-15", ndvi: 0.7 }, { date: "2026-12-25", ndvi: 0.62 }],
  },
  weakAreas: { available: false, reason: "no_pixel_map", spread: { p10: 0.41, p90: 0.78 } },
  pestRisk: { ...outlook([34, 66, 48]), madeOn: "2026-12-27" },
  nextSteps: [{ code: "check_pest", pest: "yellow_rust", date: "2026-12-29", level: "warning" }, { code: "walk_field" }],
  ...more,
});
const openReport = (report: object | null = facts(), more: object = {}, answers: object = {}) => {
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:picture", revokeObjectURL: () => undefined }));
  return openPage(
    <Survey />,
    {
      "GET /api/v1/surveys/s1": { ...survey({ status: "done", ...more }), report },
      "GET /api/v1/surveys/s1/pictures/rgb": () => new Response("x"),
      "GET /api/v1/surveys/s1/pictures/ndvi": () => new Response("x"),
      ...answers,
    },
    { path: "/survey", at: "/survey?report=s1" },
  );
};

test("a visitor reads what a survey is and is asked to sign in", async () => {
  openPage(<Survey />, {}, { path: "/survey", at: "/survey?field=a1", user: null });
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Fsurvey%3Ffield%3Da1");
  expect(screen.getByText(/Nobody visits fields for us today/)).toBeVisible();
  expect(screen.getByRole("heading", { name: "What is in the report" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Request the survey" })).toBeNull();
});

test("a survey is asked for the chosen field, with the farmer's words", async () => {
  const sent = openPage(
    <Survey />,
    { "GET /api/v1/fields": { fields: [FIELD, { ...FIELD, id: "b2", name: "Canal side" }] }, "GET /api/v1/surveys": { surveys: [] } },
    { path: "/survey", at: "/survey?field=b2" },
  );
  expect(await screen.findByLabelText("Field")).toHaveValue("b2");
  expect(screen.getByRole("radio", { name: "Visit by a person" })).toBeDisabled();
  expect(await screen.findByText("You have not asked for a survey yet.")).toBeVisible();
  await userEvent.type(screen.getByLabelText("What worries you?"), " Thin near the canal ");
  await userEvent.click(screen.getByRole("button", { name: "Request the survey" }));
  expect(await screen.findByText(/We have your request. You can follow it below/)).toBeVisible();
  expect(sent).toEqual([{ method: "POST", path: "/api/v1/fields/b2/surveys", body: { kind: "space", worry: "Thin near the canal" } }]);
  expect(screen.getByLabelText("What worries you?")).toHaveValue("");
});

test("a refused request keeps the words and gives the reason", async () => {
  openPage(<Survey />, {
    "GET /api/v1/surveys": { surveys: [] },
    "POST /api/v1/fields/a1/surveys": refuse(409, "survey_open"),
  });
  await userEvent.type(await screen.findByLabelText("What worries you?"), "Thin");
  await userEvent.click(screen.getByRole("button", { name: "Request the survey" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("already on its way");
  expect(screen.getByLabelText("What worries you?")).toHaveValue("Thin");
});

test("without a field the farmer adds one first", async () => {
  openPage(<Survey />, { "GET /api/v1/fields": { fields: [] }, "GET /api/v1/surveys": { surveys: [] } });
  expect(await screen.findByRole("link", { name: "Add a field" })).toHaveAttribute("href", "/farm/new");
});

test("the list shows progress and reasons, and words of the farmer stay plain text", async () => {
  openPage(<Survey />, {
    "GET /api/v1/surveys": {
      surveys: [
        survey({ status: "planned", reason: "waiting_clear_image", worry: "<b>thin</b>" }),
        survey({ id: "s2", fieldName: "Canal side", status: "not_possible", reason: "no_clear_image" }),
        survey({ id: "s3", fieldName: "Road plot", status: "done" }),
      ],
    },
  });
  const planned = await screen.findByRole("article", { name: "North plot" });
  expect(within(planned).getByText("Planned")).toHaveAttribute("aria-current", "step");
  expect(within(planned).getByText(/Clouds or fog hide the field/)).toBeVisible();
  expect(within(planned).getByText("<b>thin</b>")).toBeVisible();
  const failed = screen.getByRole("article", { name: "Canal side" });
  expect(within(failed).getByText("Not possible")).toHaveAttribute("aria-current", "step");
  expect(within(failed).getByText(/no clear picture within 30 days/)).toBeVisible();
  expect(within(failed).queryByRole("button")).toBeNull();
  const done = screen.getByRole("article", { name: "Road plot" });
  expect(within(done).getByRole("link", { name: "Read the report" })).toHaveAttribute("href", "/survey?report=s3");
  expect(within(done).queryByRole("button", { name: "Cancel the request" })).toBeNull();
});

test("a request is cancelled only after a second question", async () => {
  let gone = false;
  const sent = openPage(<Survey />, {
    "GET /api/v1/surveys": () => Response.json({ surveys: gone ? [] : [survey()] }),
    "DELETE /api/v1/surveys/s1": () => {
      gone = true;
      return new Response(null, { status: 204 });
    },
  });
  await userEvent.click(await screen.findByRole("button", { name: "Cancel the request" }));
  await userEvent.click(screen.getByRole("button", { name: "Keep it" }));
  expect(sent).toEqual([]);
  await userEvent.click(screen.getByRole("button", { name: "Cancel the request" }));
  await userEvent.click(screen.getByRole("button", { name: "Yes, cancel it" }));
  expect(await screen.findByText("You have not asked for a survey yet.")).toBeVisible();
  expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual(["DELETE /api/v1/surveys/s1"]);
});

test("a survey that finished meanwhile cannot be cancelled", async () => {
  openPage(<Survey />, {
    "GET /api/v1/surveys": { surveys: [survey()] },
    "DELETE /api/v1/surveys/s1": refuse(409, "survey_finished"),
  });
  await userEvent.click(await screen.findByRole("button", { name: "Cancel the request" }));
  await userEvent.click(screen.getByRole("button", { name: "Yes, cancel it" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("already finished");
});

test("the list can be tried again after an error", async () => {
  openPage(<Survey />, { "GET /api/v1/surveys": refuse(503, "database_unavailable") });
  expect(await screen.findByRole("alert")).toHaveTextContent("not available right now");
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("a report gives picture, growth, spread, risk and next steps", async () => {
  openReport(facts(), { worry: "<i>thin</i>" });
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/Survey report: .*North plot/);
  expect(screen.getByText(/Taken on 25-Dec-2026. Cloud in the whole scene: 12%/)).toBeVisible();
  expect(await screen.findByRole("img", { name: /natural colour on 25-Dec-2026/ })).toHaveAttribute("src", "blob:picture");
  expect(screen.getByText("Greenness was 0.62 on 25-Dec-2026.")).toBeVisible();
  expect(screen.getByText("It fell by 0.08 in ten days.")).toBeVisible();
  expect(screen.getByText(/cannot show where a weak corner lies/)).toBeVisible();
  expect(screen.getByText(/greenness of 0.41 or less. The best tenth has 0.78 or more/)).toBeVisible();
  expect(screen.getByText("Highest on Tuesday, 29 Dec: 66 of 100 (Warning).")).toBeVisible();
  expect(screen.getByText(/^Yellow rust is possible. Check your field in five places/)).toBeVisible();
  expect(screen.getByText(/^Preview:/)).toBeVisible();
  expect(screen.getByText("<i>thin</i>")).toBeVisible();
});

test("missing values and old risk are said, not guessed", async () => {
  const base = facts();
  openReport({
    ...base,
    image: { ...base.image, pictures: [] },
    growth: { ...base.growth, badge: "unknown", reasons: ["no_comparison"], change10d: null, trend: "unknown", percentVsNormal: null, observations: [] },
    weakAreas: { available: false, reason: "no_pixel_map", spread: { p10: null, p90: null } },
    pestRisk: { ...outlook([5, null, 9], { old: true }), madeOn: "2026-12-26" },
    nextSteps: [{ code: "keep_watching" }],
  });
  expect(await screen.findByText(/The picture itself is no longer stored/)).toBeVisible();
  expect(screen.getByText("The change over ten days is not known.")).toBeVisible();
  expect(screen.getByText(/How much the greenness differs inside the field is not known/)).toBeVisible();
  expect(screen.getByText(/were already old when this report was made/)).toBeVisible();
  // A gap could hide the day that matters, so the level is not "Low".
  expect(screen.getByText("Unknown")).toBeVisible();
  expect(screen.getByText(/So the risk of the whole week is not known/)).toBeVisible();
});

test("weak parts are named by their place, never by a cause", async () => {
  openReport(facts({
    weakAreas: { available: true, reason: null, spread: { p10: 0.41, p90: 0.78 }, middle: 0.64, areas: [{ direction: "north_east", sharePercent: 14, ndvi: 0.4, belowMiddle: 0.24 }] },
  }));
  expect(await screen.findByText(/^North-east: about 14% of the visible field/)).toBeVisible();
  expect(screen.getByText(/does not show the cause/)).toBeVisible();
  expect(screen.queryByText(/cannot show where/)).toBeNull();
});

test("a picture that fails says so and the rest stays", async () => {
  openReport(facts(), {}, { "GET /api/v1/surveys/s1/pictures/ndvi": refuse(404, "not_found") });
  expect(await screen.findByText("This picture could not load.")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Next steps" })).toBeVisible();
});

test("sharing sends words only: no name, place or link", async () => {
  const share = vi.fn<(data: ShareData) => Promise<void>>(async () => undefined);
  Object.defineProperty(navigator, "share", { value: share, configurable: true });
  openReport(facts(), { worry: "my secret" });
  await userEvent.click(await screen.findByRole("button", { name: "Share as text" }));
  const data = share.mock.calls[0][0];
  expect(Object.keys(data).sort()).toEqual(["text", "title"]);
  expect(data.text).toContain("Yellow rust: Highest on Tuesday");
  expect(data.text).not.toMatch(/North plot|sahiwal|my secret|http|73\.1/i);
});

test("without a share button of the phone the text is copied, or shown to copy by hand", async () => {
  const user = userEvent.setup();
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValueOnce().mockRejectedValueOnce(new Error("no"));
  openReport();
  const button = await screen.findByRole("button", { name: "Share as text" });
  await user.click(button);
  expect(await screen.findByText(/The text is copied/)).toBeVisible();
  await user.click(button);
  expect(await screen.findByLabelText("Copy this text yourself")).toHaveValue(write.mock.calls[0][0]);
});

test("the report can be printed", async () => {
  const print = vi.fn();
  vi.stubGlobal("print", print);
  openReport();
  await userEvent.click(await screen.findByRole("button", { name: "Print" }));
  expect(print).toHaveBeenCalledOnce();
});

test("a report that is not there or not ready is told", async () => {
  openReport(null, { status: "planned", reason: "images_not_loaded" });
  expect(await screen.findByText(/first satellite pictures of this field are being fetched/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Print" })).toBeNull();
});

test("the report of somebody else is not found", async () => {
  openReport(null, {}, { "GET /api/v1/surveys/s1": refuse(404, "not_found") });
  expect(await screen.findByRole("alert")).toHaveTextContent("This was not found");
  await waitFor(() => expect(screen.getByRole("link", { name: "All surveys" })).toHaveAttribute("href", "/survey"));
});

test("the report speaks Urdu", async () => {
  await setLanguage("ur");
  openReport();
  expect(await screen.findByRole("heading", { name: "اگلے قدم" })).toBeVisible();
  expect(screen.getByText(/^زرد کنگی ممکن ہے۔/)).toBeVisible();
  expect(screen.getByRole("button", { name: "پرنٹ کریں" })).toBeVisible();
});
