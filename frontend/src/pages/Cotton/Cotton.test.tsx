import { configure, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FIELD, openPage as openSignedIn, refuse } from "../../features/fields/testKit";
import { loadWords, setLanguage, startI18n } from "../../lib/i18n";
import { DISTRICTS, down, never, openPage } from "../../test/openPage";
import Cotton from "./Cotton";

// A busy computer needs time.
configure({ asyncUtilTimeout: 5_000 });
vi.setConfig({ testTimeout: 30_000 });
beforeAll(async () => {
  HTMLDialogElement.prototype.showModal = function open() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
  await startI18n("en");
  await loadWords("cotton");
});
beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-20T08:00:00+05:00") });
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await setLanguage("en");
});

type Part = "past" | "forecast" | "average";
const LIMIT = [278, 824.3, 1370.7, 1917, 2463.3, 3009.7, 3556];
const VALUES = [
  {
    id: "base_temperature", label: { en: "Base temperature", ur: "بنیادی درجہ حرارت" },
    guide: { en: "12.8 to 13 °C", ur: "12.8 تا 13 °C" }, used: { en: "12.8 °C", ur: "12.8 °C" },
    why: { en: "The lower end.", ur: "نچلی حد۔" }, toSettle: { en: "One value", ur: "ایک قدر" }, confirmed: false,
  },
  {
    id: "warning_limits", label: { en: "Warning limits", ur: "خبردار کرنے کی حد" },
    guide: { en: "8 or 10%", ur: "8 یا 10%" }, used: { en: "8 moths per trap, or 10% damaged flowers or bolls", ur: "فی پھندا 8 پروانے" },
    why: { en: "The only ones.", ur: "یہی ہیں۔" }, toSettle: { en: "Right for Pakistan?", ur: "کیا درست ہیں؟" }, confirmed: true,
  },
];
const dayAfter = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** A curve with 20 degree days each day, as the server would send it on `today`. */
function heat({ sowing = "2026-05-01", today = "2026-06-20", count = 214, more = {} as object } = {}) {
  const days = Array.from({ length: count }, (_, index) => {
    const date = dayAfter(sowing, index);
    const part: Part = date < today ? "past" : date < dayAfter(today, 7) ? "forecast" : "average";
    return { date, heat: 20, total: 20 * (index + 1), part };
  });
  const generations = LIMIT.map((heatLimit, index) => {
    const hit = days.find((day) => day.total >= heatLimit);
    const state = !hit ? "not_reached" : hit.date < today ? "reached" : "expected";
    return {
      number: index + 1, heatLimit, state, date: hit?.date ?? null, part: hit?.part ?? null,
      cropAge: hit ? days.indexOf(hit) : null,
    };
  });
  const measured = days.filter((day) => day.date < today);
  const last = measured[measured.length - 1];
  const generation = generations.filter((item) => item.state === "reached").length;
  const next = generations[generation];
  return {
    preview: true, status: "unconfirmed", ruleVersion: "2",
    source: { name: "Open-Meteo.com", url: "https://open-meteo.com/" },
    updatedAt: "2026-06-20T01:00:00+00:00", old: false, countedFrom: "sowing", values: VALUES,
    now: last ? { date: last.date, total: last.total, generation, next: next?.date ? { number: next.number, date: next.date } : null, seasonOver: today > days[days.length - 1].date } : null,
    generations, days, sowingDate: sowing, reason: null as string | null,
    weather: { averageYears: [2023, 2024, 2025], filledDays: [] as string[], stoppedOn: null as string | null },
    sowingBounds: { from: "2025-01-01", to: "2027-06-20" },
    usualSowing: { date: "2026-05-01", source: { name: "FAO", url: "https://fao.org/" }, status: "unchecked" },
    limits: { mothsPerTrap: 8, damagePercent: 10, confirmed: false },
    ...more,
  };
}
const EMPTY = { now: null, generations: [], days: [], weather: null };
const HEAT = "/v1/cotton/heat";
const open = (answer: unknown = heat(), more = {}) =>
  openPage(<Cotton />, { "/v1/districts": DISTRICTS, [HEAT]: answer, ...more });
const chart = () => screen.findByRole("img", { name: /Heat added up/ });
const type = async (values: Record<string, string>) => {
  for (const [label, value] of Object.entries(values)) await userEvent.type(screen.getByLabelText(label), value);
};
const check = () => userEvent.click(screen.getByRole("button", { name: "Check my count" }));

test("the curve shows three kinds of weather and the generations it reaches", async () => {
  open();
  const drawing = await chart();
  expect(drawing).toHaveAccessibleName(
    "Heat added up from 01-May-2026: Lahore. Up to 19-Jun-2026, 1,000 degree days were added up. By heat alone, generation 2 of 7 can have started. The next one is expected around 08-Jul-2026.",
  );
  for (const part of ["past", "forecast", "average"]) expect(drawing.querySelectorAll(`.heat-${part}`)).toHaveLength(1);
  expect(drawing.querySelectorAll(".is-reached")).toHaveLength(2);
  expect(drawing.querySelectorAll(".is-expected")).toHaveLength(5);
  expect(within(drawing).getByText("Degree days")).toBeInTheDocument();
  expect(within(drawing).getByText("Today")).toBeInTheDocument();
  expect(screen.getByText("Past weather")).toBeVisible();
  expect(screen.getByText("7-day forecast")).toBeVisible();
  expect(screen.getByText("Average of the same days in 2023, 2024, 2025: only a rough guide")).toBeVisible();
  expect(screen.getByRole("link", { name: "Open-Meteo.com" })).toBeVisible();
  expect(screen.getByText(/Weather updated/)).toBeVisible();
  expect(screen.queryByText("Low")).toBeNull();
});

test("a day is chosen with the keys or by touch and has exact values; the table has all days", async () => {
  open();
  const drawing = await chart();
  expect(screen.getByText("This day added 20, from past weather.")).toBeVisible();
  fireEvent.keyDown(drawing, { key: "ArrowRight" });
  expect(screen.getByRole("heading", { name: "20-Jun-2026" })).toBeVisible();
  expect(screen.getByText("1,020 degree days")).toBeVisible();
  expect(screen.getByText(/from the 7-day forecast/)).toBeVisible();
  fireEvent.keyDown(drawing, { key: "PageUp" });
  expect(screen.getByRole("heading", { name: "20-Jul-2026" })).toBeVisible();
  expect(screen.getByText(/The real weather is not known/)).toBeVisible();
  fireEvent.keyDown(drawing, { key: "Home" });
  expect(screen.getByText("Before the first generation")).toBeVisible();
  drawing.getBoundingClientRect = () => ({ left: 0, width: 600 }) as DOMRect;
  fireEvent.pointerDown(drawing, { clientX: 599 });
  expect(screen.getByRole("heading", { name: "30-Nov-2026" })).toBeVisible();
  const details = screen.getByText("Show every day as a table").closest("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  expect(within(await screen.findByRole("table")).getAllByRole("row")).toHaveLength(215);
});

test("unconfirmed values are said first, with what is open and what was used", async () => {
  open();
  expect(await screen.findByText("A cotton expert has not confirmed these values yet.")).toBeVisible();
  expect(screen.getByText(/we send no alerts/)).toBeVisible();
  expect(screen.getByText(/Heat alone never proves that the pest is there/)).toBeVisible();
  await userEvent.click(screen.getByText(/What is still open.*1 of 2 values open/));
  expect(screen.getByText("12.8 to 13 °C")).toBeVisible();
  expect(screen.getByText("Still to settle: One value")).toBeVisible();
  expect(screen.getByText("Confirmed")).toBeVisible();
});

test("confirmed values lose the mark, but heat is still no proof", async () => {
  open(heat({ more: { preview: false } }));
  await chart();
  expect(screen.queryByText(/has not confirmed these values/)).toBeNull();
  expect(screen.queryByText("Preview")).toBeNull();
  expect(screen.getByText(/Heat alone never proves/)).toBeVisible();
});

test("out of season the page says so and leads to the next season", async () => {
  const fetcher = open(heat({ today: "2026-12-28" }));
  expect(await screen.findByText(/Cotton is not in the field now. This chart looks back.*30-Nov-2026/)).toBeVisible();
  expect(await chart()).toHaveAccessibleName(/By heat alone, 7 of 7 generations were possible/);
  expect(within(await chart()).queryByText("Today")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Show the next season" }));
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url.endsWith("sowing=2027-05-01"))).toBe(true));
  expect(screen.getByLabelText("Sowing date")).toHaveValue("2027-05-01");
});

test("an earlier season is not mistaken for the present one", async () => {
  open(heat({ sowing: "2025-05-01" }));
  expect(await screen.findByText(/looks back at an earlier season/)).toBeVisible();
  expect(screen.queryByText(/Cotton is not in the field now/)).toBeNull();
});

test("a sowing date ahead is only a rough guide", async () => {
  open(heat({ sowing: "2027-05-01" }));
  expect(await screen.findByText(/sowing date is today or still ahead/)).toBeVisible();
  expect(await chart()).toHaveAccessibleName(/first generation can be expected around 14-May-2027/);
  expect(screen.getAllByText("Rough guide, from average heat")).toHaveLength(7);
});

test("a short season has generations that are not reached; missing weather makes them unknown", async () => {
  open(heat({ sowing: "2026-05-01", count: 60 }));
  await chart();
  expect(screen.getAllByText("Not reached this season")).toHaveLength(5);
});

test("weather gaps and old weather are told", async () => {
  const base = heat({ count: 60 });
  open({
    ...base, old: true,
    generations: base.generations.map((item) => (item.date ? item : { ...item, state: "unknown" })),
    now: { ...base.now, next: null },
    weather: { ...base.weather, filledDays: ["2026-05-03"], stoppedOn: "2026-06-30" },
  });
  expect(await chart()).toHaveAccessibleName(/When the next one comes is not known/);
  expect(screen.getAllByText("Not known: weather is missing")).toHaveLength(5);
  expect(screen.getByText(/Past days without measured weather: 1/)).toBeVisible();
  expect(screen.getByText(/Nothing is known about the weather from 30-Jun-2026/)).toBeVisible();
  expect(screen.getByText(/The weather is out of date/)).toBeVisible();
});

test("the district, the sowing date and the start change the question", async () => {
  const fetcher = open();
  await chart();
  const asked = (part: string) => waitFor(() => expect(fetcher.mock.calls.some(([url]) => url.includes(part))).toBe(true));
  await userEvent.selectOptions(screen.getByLabelText("District"), "Hunza");
  await asked("district=hunza");
  fireEvent.change(await screen.findByLabelText("Sowing date"), { target: { value: "2026-04-15" } });
  await asked("sowing=2026-04-15");
  await userEvent.click(screen.getByRole("button", { name: "Count from 1 January" }));
  await asked("start=january");
  expect(screen.getByText(/The guide names both starts/)).toBeVisible();
  const before = fetcher.mock.calls.length;
  fireEvent.change(screen.getByLabelText("Sowing date"), { target: { value: "2020-04-15" } });
  expect(screen.getByText("Choose a day from 01-Jan-2025 to 20-Jun-2027.")).toBeVisible();
  expect(fetcher.mock.calls).toHaveLength(before);
});

test.each([
  ["no_calendar", /no source gives a sowing time for cotton here/],
  ["not_ready", /past weather of this district is not loaded yet/],
  [null, /weather for these days is not known/],
])("no curve for a district, %s: the reason is given and nothing looks like 0", async (reason, text) => {
  open(heat({ more: { ...EMPTY, reason } }));
  expect(await screen.findByText(text)).toBeVisible();
  expect(screen.queryByRole("img", { name: /Heat/ })).toBeNull();
  expect(screen.queryByText(/degree days/)).toBeNull();
  expect(screen.getByRole("button", { name: "Check my count" })).toBeEnabled();
});

test("loading and an error; the rest of the page stays", async () => {
  open(never);
  expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "What to look for" })).toBeVisible();
});

test("a failed curve can be asked for again", async () => {
  let works = false;
  open(() => (works ? Response.json(heat()) : down()));
  const alert = await screen.findByRole("alert");
  works = true;
  await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
  expect(await chart()).toBeVisible();
});

test("anybody checks a count below, at and above the limit without saving", async () => {
  const fetcher = open();
  await screen.findByText(/Limits of the guide: 8 moths per trap, or 10% damaged/);
  await type({ "Traps checked": "25", "Moths in all traps": "199" });
  await check();
  expect(screen.getByText("7.96 moths per trap")).toBeVisible();
  expect(screen.getByText(/below the guide’s limit. This does not prove/)).toBeVisible();
  expect(screen.getByText(/nothing is known about the damage/)).toBeVisible();
  expect(screen.queryByText("Low")).toBeNull();

  await userEvent.clear(screen.getByLabelText("Moths in all traps"));
  expect(screen.queryByText("7.96 moths per trap")).toBeNull(); // no old answer below new numbers
  await type({ "Moths in all traps": "200" });
  await check();
  expect(screen.getByText("8 moths per trap")).toBeVisible();
  expect(screen.getByText("High risk")).toBeVisible();
  expect(screen.getByText(/at or above the guide’s limit.*repeat the count, and call your extension officer/)).toBeVisible();
  expect(screen.getByText(/has not confirmed these limits yet/)).toBeVisible();

  await type({ "Flowers or bolls checked": "50", "How many were damaged": "9" });
  await check();
  expect(screen.getByText("18% of the bolls damaged")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Save this count" })).toBeNull();
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=/cotton");
  expect(fetcher.mock.calls.every(([, options]) => (options?.method ?? "GET") === "GET")).toBe(true);
});

test("the limits come from the answer, not from the page", async () => {
  open(heat({ more: { limits: { mothsPerTrap: 5, damagePercent: 4, confirmed: true } } }));
  expect(await screen.findByText(/5 moths per trap, or 4% damaged/)).toBeVisible();
  await type({ "Traps checked": "2", "Moths in all traps": "10" });
  await check();
  expect(screen.getByText("High risk")).toBeVisible();
  expect(screen.queryByText(/has not confirmed these limits/)).toBeNull();
});

test("without the numbers of the limits no result is claimed", async () => {
  open(heat({ more: { limits: undefined } }));
  await chart();
  await type({ "Traps checked": "2", "Moths in all traps": "40" });
  await check();
  expect(screen.getByText(/The guide’s limit is 8 moths per trap, or 10% damaged flowers or bolls. If your count/)).toBeVisible();
  expect(screen.queryByText("High risk")).toBeNull();
});

test("wrong and missing numbers are explained at their place", async () => {
  open();
  await check();
  expect(screen.getByText(/Enter how many traps, or how many/)).toBeVisible();
  await type({ "Traps checked": "0", "Flowers or bolls checked": "10", "How many were damaged": "11" });
  await check();
  expect(screen.getByLabelText("Traps checked")).toHaveAccessibleDescription("Enter a whole number from 1 to 100.");
  expect(screen.getByLabelText("Moths in all traps")).toBeInvalid();
  expect(screen.getByText("This cannot be more than the number you checked.")).toBeVisible();
});

const COTTON = { ...FIELD, id: "c1", name: "Canal plot", seasons: [{ ...FIELD.seasons[0], crop: "cotton", sowingDate: "2026-05-01" }] };
const COUNT = {
  id: 7, date: "2026-06-18", traps: 5, moths: 45, nights: 3, part: null, checked: null, damaged: null,
  mothsPerTrap: 9, damagePercent: null, limitsReached: ["moths"], createdAt: "2026-06-18T05:00:00+00:00",
};
const COUNTS = "/api/v1/fields/c1/trap-counts";
const counts = (list: object[], level: string | null = null, basedOn = list) => ({
  reason: null, limits: { mothsPerTrap: 8, damagePercent: 10, confirmed: false }, risk: { level, basedOn }, counts: list,
});
const signedIn = (answers = {}, at = "/cotton") =>
  openSignedIn(
    <Cotton />,
    {
      "GET /api/v1/fields": { fields: [FIELD, COTTON] },
      "GET /api/v1/fields/c1/generations": heat(),
      "GET /api/v1/cotton/heat": heat(),
      [`GET ${COUNTS}`]: counts([COUNT], "alert"),
      ...answers,
    },
    { path: "/cotton", at },
  );

test("the own cotton field comes first, and a district can still be chosen", async () => {
  signedIn();
  expect(await screen.findByRole("img", { name: /Canal plot/ })).toBeVisible();
  const choice = screen.getByLabelText("Show the heat for");
  expect(within(choice).queryByRole("option", { name: "North plot" })).toBeNull(); // wheat
  expect(screen.getByRole("link", { name: "Change the sowing date" })).toHaveAttribute("href", "/farm/c1/edit");
  await userEvent.selectOptions(choice, "A district");
  expect(await screen.findByLabelText("Sowing date")).toBeVisible();
  expect(screen.getByLabelText("Show the heat for")).toHaveValue("district");
});

test("the address chooses the field", async () => {
  const second = { ...COTTON, id: "c2", name: "Road plot" };
  signedIn(
    { "GET /api/v1/fields": { fields: [COTTON, second] }, "GET /api/v1/fields/c2/generations": heat(), "GET /api/v1/fields/c2/trap-counts": counts([]) },
    "/cotton?field=c2",
  );
  expect(await screen.findByRole("img", { name: /Road plot/ })).toBeVisible();
  expect(screen.getByLabelText("Save in field")).toHaveValue("c2");
  expect(await screen.findByText("No count is saved for this season.")).toBeVisible();
  expect(screen.getByText(/no count for the present time yet/)).toBeVisible();
});

test.each([
  ["no_sowing_date", /sowing date of this field is missing/, "/farm/c1/edit"],
  ["season_over", /sown before last year/, "/farm/c1"],
  ["not_ready", /usually takes about 15 minutes/, null],
  ["crop_not_covered", /only for cotton/, null],
])("no curve for a field, %s", async (reason, text, address) => {
  signedIn({ "GET /api/v1/fields/c1/generations": heat({ more: { ...EMPTY, reason, sowingDate: null } }) });
  const why = await screen.findByText(text);
  expect(why).toBeVisible();
  if (address) expect(within(why).getByRole("link")).toHaveAttribute("href", address);
  expect(screen.queryByText(/degree days/)).toBeNull();
});

test("a count is saved with its day and nights, and the lists load again", async () => {
  let saved = false;
  const later = { ...COUNT, id: 8, date: "2026-06-20", moths: 10, limitsReached: [] };
  const sent = signedIn({
    [`GET ${COUNTS}`]: () => Response.json(counts(saved ? [later, COUNT] : [COUNT], "alert")),
    [`POST ${COUNTS}`]: () => {
      saved = true;
      return Response.json({ count: later }, { status: 201 });
    },
  });
  await screen.findByText("9 per trap (45 in 5 traps, 3 nights)");
  await type({ "Traps checked": "5", "Moths in all traps": "10" });
  const save = screen.getByRole("button", { name: "Save this count" });
  await userEvent.click(save);
  expect(screen.getByText("Please fill this in too.")).toBeVisible();
  expect(sent).toEqual([]);
  await type({ "Nights the traps hung": "3" });
  await userEvent.click(save);
  expect(await screen.findByText("Your count is saved.")).toBeVisible();
  expect(sent).toEqual([
    { method: "POST", path: COUNTS, body: { traps: 5, moths: 10, nights: 3, date: "2026-06-20" } },
  ]);
  expect(await screen.findByText("2 per trap (10 in 5 traps, 3 nights)")).toBeVisible();
  expect(screen.getByLabelText("Traps checked")).toHaveValue("");
});

test.each([
  [422, "count_date", /from the sowing date up to today/],
  [409, "too_many_counts", /most counts that one season can hold/],
  [409, "not_cotton", /another crop now/],
  [429, "rate_limited", /try again tomorrow/],
  [404, "not_found", /was not found/],
  [503, "database_unavailable", /not available right now/],
])("a refused save, %i %s, is explained and keeps the numbers", async (status, code, text) => {
  signedIn({ [`POST ${COUNTS}`]: refuse(status, code) });
  await screen.findByText(/45 in 5 traps/);
  await type({ "Flowers or bolls checked": "50", "How many were damaged": "2" });
  await userEvent.click(screen.getByRole("button", { name: "Save this count" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(text);
  expect(screen.getByLabelText("Flowers or bolls checked")).toHaveValue("50");
  expect(screen.queryByText("Your count is saved.")).toBeNull();
});

test("a count is deleted only after a question", async () => {
  const sent = signedIn();
  await userEvent.click(await screen.findByRole("button", { name: "Delete count: 18-Jun-2026" }));
  const question = screen.getByRole("dialog");
  expect(question).toHaveTextContent("Delete the count of 18-Jun-2026? This cannot be undone.");
  await userEvent.click(within(question).getByRole("button", { name: "Keep it" }));
  expect(sent).toEqual([]);
  await userEvent.click(screen.getByRole("button", { name: "Delete count: 18-Jun-2026" }));
  await userEvent.click(within(question).getByRole("button", { name: "Delete count" }));
  await waitFor(() => expect(sent).toEqual([{ method: "DELETE", path: `${COUNTS}/7`, body: undefined }]));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("a refused delete keeps the question open", async () => {
  signedIn({ [`DELETE ${COUNTS}/7`]: refuse(503, "database_unavailable") });
  await userEvent.click(await screen.findByRole("button", { name: /Delete count/ }));
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete count" }));
  expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent("not available right now");
});

test("a newest count below the limit is never called low", async () => {
  signedIn({ [`GET ${COUNTS}`]: counts([{ ...COUNT, moths: 5, limitsReached: [] }]) });
  expect(await screen.findByText(/newest count is below the guide’s limit. This does not prove/)).toBeVisible();
  expect(screen.queryByText("Low")).toBeNull();
});

test("signed in without a cotton field, the way to one is shown", async () => {
  signedIn({ "GET /api/v1/fields": { fields: [FIELD] } });
  expect(await chart()).toBeVisible();
  expect(screen.getByRole("link", { name: "Add a cotton field" })).toHaveAttribute("href", "/farm/new");
  expect(screen.queryByRole("button", { name: "Save this count" })).toBeNull();
  expect(screen.queryByLabelText("Show the heat for")).toBeNull();
});

test("the page speaks Urdu", async () => {
  await setLanguage("ur");
  open();
  expect(await screen.findByRole("heading", { level: 1, name: "کپاس کی گلابی سنڈی: ہر نسل کب متوقع ہے؟" })).toBeVisible();
  expect(await screen.findByRole("img", { name: /لاہور.*1,000 ڈگری دن/ })).toBeVisible();
  expect(screen.getByText("کپاس کے ماہر نے ابھی ان اعداد کی تصدیق نہیں کی۔")).toBeVisible();
  await userEvent.type(screen.getByLabelText("کتنے پھندے دیکھے"), "۲");
  await userEvent.type(screen.getByLabelText("تمام پھندوں میں پروانے"), "۱۶");
  await userEvent.click(screen.getByRole("button", { name: "میری گنتی دیکھیں" }));
  expect(screen.getByText("زیادہ خطرہ")).toBeVisible();
});
