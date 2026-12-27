import { screen } from "@testing-library/react";
import { setLanguage, startI18n } from "../../lib/i18n";
import { DISTRICTS, down, never, openPage } from "../../test/openPage";
import About from "./About";

beforeAll(() => startI18n("en"));
afterEach(() => vi.unstubAllGlobals());

test("the support levels are counted from the server's list", async () => {
  openPage(<About />, { "/v1/districts": DISTRICTS });
  expect(await screen.findByText(/^We cover 4 districts/)).toBeVisible();
  expect(screen.getByText(/^Preview, 3 districts:.*no expert has approved yet/)).toBeVisible();
  expect(screen.getByText(/^Basic, 1 districts:.*No pest risk/)).toBeVisible();
  expect(screen.queryByText(/^Full,/)).toBeNull();
  expect(screen.getByRole("link", { name: "How often are we right?" })).toHaveAttribute("href", "/accuracy");
});

test("every source is credited", () => {
  openPage(<About />, { "/v1/districts": never });
  expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
  for (const words of [
    /Open-Meteo \(CC BY 4\.0\)/,
    /contains modified Copernicus Sentinel data/,
    /UN OCHA \(CC BY 3\.0 IGO\)/,
    /GeoNames \(CC BY 4\.0\)/,
    /Crop calendars: FAO/,
    /rawpixel \(CC0\)/,
  ])
    expect(screen.getByText(words)).toBeVisible();
});

test("without the list there are no made-up numbers", async () => {
  openPage(<About />, { "/v1/districts": down });
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByText(/We cover/)).toBeNull();
});

test("the page speaks Urdu", async () => {
  await setLanguage("ur");
  openPage(<About />, { "/v1/districts": DISTRICTS });
  expect(await screen.findByText(/^بنیادی، 1 ضلعے/)).toBeVisible();
  await setLanguage("en");
});
