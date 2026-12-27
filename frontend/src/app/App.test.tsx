import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { startI18n } from "../lib/i18n";
import { safeNext } from "../pages/SignIn/SignIn";
import App from "./App";

vi.mock("../lib/firebaseConfig", () => ({ firebaseConfig: {}, firebaseReady: false }));

beforeAll(async () => {
  window.scrollTo = () => undefined;
  await startI18n("en");
});
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: "database_unavailable" }, { status: 503 })));
});
afterEach(() => vi.unstubAllGlobals());

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

test("switching language changes the text, the direction and the title", async () => {
  open("/calculator");
  expect(await screen.findByRole("heading", { level: 1, name: "Profit calculator" })).toBeVisible();
  expect(document.title).toBe("Profit calculator | Kissan Connect");
  await userEvent.click(screen.getByRole("button", { name: "اردو" }));
  expect(await screen.findByRole("heading", { level: 1, name: "منافع کا حساب" })).toBeVisible();
  expect(document.documentElement).toHaveAttribute("dir", "rtl");
  expect(document.documentElement).toHaveAttribute("lang", "ur");
  expect(document.title).toContain("کسان کنیکٹ");
  await userEvent.click(screen.getByRole("button", { name: "English" }));
  await waitFor(() => expect(document.documentElement).toHaveAttribute("dir", "ltr"));
});

test("a signed-out visitor is sent to sign in", async () => {
  open("/account");
  expect(await screen.findByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
});

test("an unknown address shows the friendly page with a router link", async () => {
  open("/nothing-here");
  expect(await screen.findByText("There is nothing planted here")).toBeVisible();
  await act(() => userEvent.click(screen.getByRole("link", { name: "Go to the home page" })));
  expect(await screen.findByRole("heading", { level: 1, name: /Know your farm/ })).toBeVisible();
});

test("the calculator shows a loss as a loss", async () => {
  open("/calculator");
  await userEvent.type(await screen.findByLabelText(/Yield per acre/), "10");
  await userEvent.type(screen.getByLabelText(/Price per unit/), "100");
  await userEvent.type(screen.getByLabelText("Seed"), "1500");
  expect(screen.getByText("Estimated loss: Rs 500")).toBeInTheDocument();
});

test.each([
  ["/advisor", "/advisor"],
  ["//evil.example", "/account"],
  ["/\\evil.example", "/account"],
  ["https://evil.example", "/account"],
  [null, "/account"],
])("after sign-in %s leads to %s", (next, expected) => expect(safeNext(next)).toBe(expected));
