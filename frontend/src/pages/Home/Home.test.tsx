import { screen, within } from "@testing-library/react";
import { setLanguage, startI18n } from "../../lib/i18n";
import { openPage } from "../../test/openPage";
import Home from "./Home";

beforeAll(() => startI18n("en"));
afterEach(() => vi.unstubAllGlobals());

test("the home page leads to the field, the forecast and the main pages without asking the server", () => {
  const fetcher = openPage(<Home />);
  expect(screen.getByRole("heading", { level: 1, name: "Know what your field needs this week." })).toBeVisible();
  expect(screen.getByRole("link", { name: "Add my field" })).toHaveAttribute("href", "/farm/new");
  expect(screen.getByRole("link", { name: "See the forecast" })).toHaveAttribute("href", "/forecast");
  const doors = within(screen.getByRole("list")).getAllByRole("link");
  expect(doors.map((door) => door.getAttribute("href"))).toEqual([
    "/farm",
    "/cotton",
    "/survey",
    "/weather",
    "/mandi",
    "/calculator",
    "/alerts",
  ]);
  expect(fetcher).not.toHaveBeenCalled();
});

test("the satellite pictures name their place, their dates and their source", () => {
  openPage(<Home />);
  expect(screen.getByRole("slider", { name: "Compare 31 Oct with 15 Dec" })).toBeInTheDocument();
  expect(
    screen.getByText(/^Near Sahiwal, 31 Oct and 15 Dec 2026\. Less than 2% cloud on both days\. Contains modified Copernicus Sentinel data 2026\.$/),
  ).toBeVisible();
});

test("the home page speaks Urdu", async () => {
  await setLanguage("ur");
  openPage(<Home />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("جانیں اس ہفتے آپ کے کھیت کو کیا چاہیے۔");
  expect(screen.getByRole("link", { name: "میرا کھیت شامل کریں" })).toBeVisible();
  await setLanguage("en");
});
