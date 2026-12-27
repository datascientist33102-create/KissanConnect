import { screen } from "@testing-library/react";
import { setLanguage, startI18n } from "../../lib/i18n";
import { down, never, openPage } from "../../test/openPage";
import Schemes from "./Schemes";

beforeAll(() => startI18n("en"));
afterEach(() => vi.unstubAllGlobals());

const scheme = (id: string, url: string) => ({
  id,
  title: { en: `Loan ${id}`, ur: `قرض ${id}` },
  summary: { en: "Help with seed", ur: "بیج کے لیے مدد" },
  source: { name: "Official", url },
  lastVerifiedAt: new Date().toISOString(),
  closesOn: "2030-01-31",
});

test("a scheme has its closing date, its check date and the official page", async () => {
  openPage(<Schemes />, { "/v1/schemes": { schemes: [scheme("one", "https://example.gov/one"), scheme("two", "")] } });
  expect(await screen.findByRole("heading", { level: 2, name: "Loan one" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Official page: Loan one" })).toHaveAttribute("href", "https://example.gov/one");
  expect(screen.getByText(/^Closes on 31.Jan.2030$/)).toBeVisible();
  expect(screen.getByText(/^We checked this against the official page on/)).toBeVisible();
  // Without a source it is not shown.
  expect(screen.queryByText("Loan two")).toBeNull();
});

test.each([
  ["loading", never, () => screen.findByRole("status", { name: "Loading" })],
  ["a fault", down, () => screen.findByRole("alert")],
  ["an empty list", { schemes: [] }, () => screen.findByRole("heading", { name: "No schemes to show" })],
])("%s is shown honestly", async (_, answer, find) => {
  openPage(<Schemes />, { "/v1/schemes": answer });
  expect(await find()).toBeInTheDocument();
});

test("schemes have their Urdu words", async () => {
  await setLanguage("ur");
  openPage(<Schemes />, { "/v1/schemes": { schemes: [scheme("one", "https://example.gov/one")] } });
  expect(await screen.findByText("بیج کے لیے مدد")).toBeVisible();
  await setLanguage("en");
});
