import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { User } from "firebase/auth";
import { setLanguage, startI18n } from "../../lib/i18n";
import { down, openPage } from "../../test/openPage";
import Calculator from "./Calculator";

beforeAll(() => startI18n("en"));
afterEach(() => vi.unstubAllGlobals());

const session = { status: "ready" as const, user: { uid: "farmer", getIdToken: async () => "token" } as unknown as User };
const estimate = { acres: 2, unit: "kg", yieldPerAcre: 10, pricePerUnit: 50, costsPerAcre: { seed: 100 } };
const field = (saved: object | null) => ({
  id: "f1",
  name: "Canal field",
  acres: 3.5,
  seasons: [{ id: 1, crop: "cotton", sowingDate: null, endedOn: null, estimate: saved }],
});

test("it waits for numbers, then shows income, cost and profit", async () => {
  openPage(<Calculator />);
  expect(screen.getByText("Enter land, yield and price to see the result.")).toBeVisible();
  expect(screen.queryByText(/^Rs/)).toBeNull();
  await userEvent.type(screen.getByLabelText(/^Yield per acre/), "40");
  await userEvent.type(screen.getByLabelText(/^Price per unit/), "100");
  await userEvent.type(screen.getByLabelText("Seed"), "1000");
  expect(screen.getByText("Estimated profit: Rs 3,000")).toBeInTheDocument();
  expect(screen.getByText("Price needed to cover costs").nextSibling).toHaveTextContent("Rs 25");
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=/calculator");
});

test("a saved estimate opens again and can be saved", async () => {
  const fetcher = openPage(
    <Calculator />,
    { "/v1/fields": { fields: [field(estimate)] }, "/v1/fields/f1/estimate": {} },
    { at: "/calculator?field=f1", session },
  );
  expect(await screen.findByText("Estimated profit: Rs 800")).toBeInTheDocument();
  expect(screen.getByLabelText("Your crop")).toHaveValue("cotton");
  expect(screen.getByLabelText("Unit you sell in")).toHaveValue("kg");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Saved to this field's current season.")).toBeVisible();
  const [url, options] = fetcher.mock.calls.find(([, call]) => call?.method === "PUT")!;
  expect(url).toBe("/api/v1/fields/f1/estimate");
  expect(JSON.parse(String(options?.body))).toMatchObject({ acres: 2, unit: "kg", pricePerUnit: 50 });
});

test("a field without an estimate gives its size, and a fault while saving is shown", async () => {
  openPage(
    <Calculator />,
    { "/v1/fields": { fields: [field(null)] }, "/v1/fields/f1/estimate": down },
    { at: "/calculator?field=f1", session },
  );
  expect(await screen.findByDisplayValue("3.5")).toBe(screen.getByLabelText("Land (acres)"));
  await userEvent.type(screen.getByLabelText(/^Yield per acre/), "1");
  await userEvent.type(screen.getByLabelText(/^Price per unit/), "1");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("alert")).toBeVisible();
});

test("the calculator speaks Urdu", async () => {
  await setLanguage("ur");
  openPage(<Calculator />);
  expect(screen.getByLabelText("آپ کی فصل")).toHaveDisplayValue("گندم");
  await setLanguage("en");
});
