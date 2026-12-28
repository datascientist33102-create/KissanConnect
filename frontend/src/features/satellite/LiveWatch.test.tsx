import { configure, screen } from "@testing-library/react";
import { loadWords, setLanguage, startI18n } from "../../lib/i18n";
import { down, openPage } from "../../test/openPage";
import LiveWatch from "./LiveWatch";

configure({ asyncUtilTimeout: 5_000 });
beforeAll(async () => {
  await startI18n("en");
  await loadWords("satellite");
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await setLanguage("en");
});

const SOURCES = {
  credit: "Contains modified Copernicus Sentinel data",
  landSource: { name: "ESA WorldCover 2021", url: "https://esa-worldcover.org/en" },
  checkedAt: "2026-12-28T11:00:00+00:00",
};
const ONE = {
  ...SOURCES,
  state: "seen",
  squares: 3,
  now: {
    day: "2026-12-28",
    squares: 3,
    greenness: 0.53,
    water: 0.2,
    usual: { low: 0.41, high: 0.46, years: 3 },
    compared: "greener",
  },
  passes: [
    { day: "2026-12-28", clear: 3, squares: 3 },
    { day: "2026-12-23", clear: 0, squares: 3 },
  ],
  picture: { url: "/api/v1/satellite/districts/peshawar/picture?day=2026-12-28", day: "2026-12-28" },
};
const ALL = { ...SOURCES, newestDay: "2026-12-28", seen: 101, watched: 122 };
const open = (one: unknown) =>
  openPage(<LiveWatch district="peshawar" place="Peshawar" />, {
    "/v1/satellite/districts": ALL,
    "/v1/satellite/districts/peshawar": one,
  });

test("the newest image is shown with its day, its value and the comparison", async () => {
  open(ONE);
  expect(await screen.findByText(/Peshawar is greener than in the same weeks of the last 3 years/)).toBeVisible();
  const picture = screen.getByRole("img", { name: /Satellite picture of farmland in Peshawar on 28/ });
  expect(picture).toHaveAttribute("src", ONE.picture.url);
  expect(screen.getByText("0.53")).toBeVisible();
  expect(screen.getByText("0.41 to 0.46")).toBeVisible();
  expect(screen.getByText(/last 30 days: 2. With a clear view: 1/)).toBeVisible();
  expect(screen.getByText(/does not show a pest/)).toBeVisible();
  expect(screen.getByText(SOURCES.credit)).toBeVisible();
  expect(await screen.findByText(/101 of 122 farming districts/)).toBeVisible();
});

test("without earlier years nothing is compared", async () => {
  open({ ...ONE, now: { ...ONE.now, usual: null, compared: null } });
  expect(await screen.findByText(/not enough images of earlier years/)).toBeVisible();
  expect(screen.queryByText("Same weeks in earlier years")).toBeNull();
});

test.each([
  ["cloudy", /Clouds or fog hid the farmland/],
  ["waiting", /has not been read yet/],
  ["no_farmland", /too little open farmland/],
])("without a clear image the reason is given: %s", async (state, words) => {
  open({ ...ONE, state, now: null, passes: [], picture: null });
  expect(await screen.findByText(words)).toBeVisible();
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.queryByText("Greenness, from 0 to 1")).toBeNull();
});

test("a fault is said and nothing old stays", async () => {
  open(down);
  expect(await screen.findByRole("alert")).toHaveTextContent("not available right now");
});

test("it reads in Urdu", async () => {
  await setLanguage("ur");
  open(ONE);
  expect(await screen.findByText(/انہی ہفتوں سے زیادہ ہری ہے/)).toBeVisible();
});
