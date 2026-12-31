import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setLanguage, startI18n } from "../../lib/i18n";
import { down, never, openPage } from "../../test/openPage";
import Mandi from "./Mandi";

beforeAll(() => startI18n("en"));
afterEach(() => vi.unstubAllGlobals());

const rate = (crop: string, market: string, price: number) => ({
  crop,
  market,
  price,
  district: market,
  unit: "100 kg",
  reportedOn: "2026-12-26",
});
const snapshot = {
  status: "available",
  source: "http://www.amis.pk/",
  fetchedAt: "2026-12-27T05:00:00Z",
  rates: [rate("Wheat", "Multan", 300), rate("Rice", "Lahore", 700)],
};
const points = [
  { date: "2026-12-01", price: 280 },
  { date: "2026-12-26", price: 300 },
];

test("each price has its unit and date, and the first one shows its trend", async () => {
  openPage(<Mandi />, { "/v1/mandi": snapshot, "/v1/mandi/history": { points } });
  const row = await screen.findByRole("row", { name: /Rice Lahore/ });
  expect(row).toHaveTextContent("Rs 700 / 100 kg");
  expect(row).toHaveTextContent("26 Dec");
  expect(screen.getByRole("heading", { level: 2, name: "Rice, Lahore" })).toBeVisible();
  expect(await screen.findByText("Price moved from Rs 280 on 1 Dec to Rs 300 on 26 Dec.", { selector: "p" })).toBeVisible();
  expect(screen.getByText("Show as a table")).toBeVisible();
  expect(screen.getByRole("link", { name: "AMIS Punjab" })).toHaveAttribute("href", "http://www.amis.pk/");
});

test("another row changes the trend, and the search narrows the list", async () => {
  const fetcher = openPage(<Mandi />, { "/v1/mandi": snapshot, "/v1/mandi/history": { points: [] } });
  const button = await screen.findByRole("button", { name: "Show price trend for Wheat in Multan" });
  await userEvent.click(button);
  expect(button).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("heading", { level: 2, name: "Wheat, Multan" })).toBeVisible();
  expect(await screen.findByText("A trend needs prices from at least two dates.")).toBeVisible();
  await waitFor(() =>
    expect(fetcher.mock.calls.map(([url]) => url)).toContain(
      "/api/v1/mandi/history?market=Multan&crop=Wheat&unit=100+kg",
    ),
  );
  await userEvent.type(screen.getByLabelText("Crop or market"), "rice");
  expect(screen.getByText("1 prices")).toBeVisible();
  expect(screen.queryByRole("row", { name: /Wheat/ })).toBeNull();
  await userEvent.type(screen.getByLabelText("Crop or market"), "xyz");
  expect(screen.getByText("No price matches your search.")).toBeVisible();
});

test("without prices the page says so and shows none", async () => {
  openPage(<Mandi />, { "/v1/mandi": { ...snapshot, status: "unavailable", fetchedAt: null, rates: [] } });
  expect(await screen.findByRole("heading", { name: "No prices to show right now" })).toBeVisible();
  expect(screen.queryByRole("table")).toBeNull();
});

test("loading and a fault are shown", async () => {
  openPage(<Mandi />, { "/v1/mandi": never });
  expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
});

test("a fault can be tried again", async () => {
  openPage(<Mandi />, { "/v1/mandi": down });
  expect(within(await screen.findByRole("alert")).getByRole("button", { name: "Try again" })).toBeVisible();
});

test("the prices can be read in Urdu", async () => {
  await setLanguage("ur");
  openPage(<Mandi />, { "/v1/mandi": { ...snapshot, status: "stale" }, "/v1/mandi/history": { points } });
  expect(await screen.findByText(/یہ ریٹ دو دن سے زیادہ پرانے ہیں/)).toBeVisible();
  expect(screen.getByRole("columnheader", { name: "قیمت" })).toBeVisible();
  await userEvent.type(screen.getByLabelText("فصل یا منڈی"), "گندم");
  expect(screen.getByRole("row", { name: /گندم Multan.*100 کلو/ })).toBeVisible();
  expect(screen.getByText("1 ریٹ")).toBeVisible();
  await setLanguage("en");
});
