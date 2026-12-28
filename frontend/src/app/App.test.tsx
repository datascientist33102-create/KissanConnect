import { act, configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { startI18n } from "../lib/i18n";
import { safeNext } from "../pages/SignIn/SignIn";
import App from "./App";
import { hasAskBox } from "./Layout";

vi.mock("../lib/firebaseConfig", () => ({ firebaseConfig: {}, firebaseReady: false }));

// The first visit to a page also loads its code, which takes a while on a busy computer.
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });

beforeAll(async () => {
  // As in current browsers: a promise. An effect that returns it breaks the next page change.
  window.scrollTo = (() => Promise.resolve()) as unknown as typeof window.scrollTo;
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

test("the language switch keeps the page and marks the language in use", async () => {
  open("/forecast");
  await waitFor(() => expect(document.title).toBe("Risk forecast | Kissan Connect"));
  expect(screen.getByRole("button", { name: "English" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "اردو" })).toHaveAttribute("aria-pressed", "false");
});

const menu = () => screen.getByRole("navigation", { name: "All pages" });

test("the list of all pages opens, closes with Escape and gives the focus back", async () => {
  open("/calculator");
  const button = screen.getByRole("button", { name: "All pages" });
  expect(screen.queryByRole("navigation", { name: "All pages" })).toBeNull();
  await userEvent.click(button);
  expect(button).toHaveAttribute("aria-expanded", "true");
  for (const name of ["My farm", "What is coming", "Decide", "Kissan Connect"])
    expect(within(menu()).getByRole("heading", { name })).toBeVisible();
  await userEvent.tab();
  expect(within(menu()).getByRole("link", { name: "My farm" })).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("navigation", { name: "All pages" })).toBeNull();
  expect(button).toHaveFocus();
});

test("the list closes when somebody uses the rest of the page or opens a page", async () => {
  open("/calculator");
  const button = screen.getByRole("button", { name: "All pages" });
  await userEvent.click(button);
  await userEvent.click(await screen.findByLabelText("Seed"));
  expect(button).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(button);
  await userEvent.click(within(menu()).getByRole("link", { name: "Pink bollworm on cotton" }));
  expect(await screen.findByRole("heading", { level: 1, name: /^Pink bollworm on cotton/ })).toBeVisible();
  expect(button).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByRole("main")).toHaveFocus();
});

function Address() {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
}

test.each([
  ["/my-farm", "/farm"],
  ["/my-farm/new", "/farm/new"],
  ["/my-farm/abc-1/edit?from=alert", "/farm/abc-1/edit?from=alert"],
])("the old address %s leads to %s", async (old, now) => {
  render(
    <MemoryRouter initialEntries={[old]}>
      <App />
      <Address />
    </MemoryRouter>,
  );
  // Signed out, so the sign-in page remembers the new address.
  await waitFor(() =>
    expect(screen.getByText(/^\/sign-in/)).toHaveTextContent(`/sign-in?next=${encodeURIComponent(now)}`),
  );
});

test.each([
  ["/", true],
  ["/farm/abc", true],
  ["/panel/farmer", true],
  ["/panel/farmer/advisor", false],
  ["/panel/expert", false],
  ["/panel/admin/people", false],
  ["/panel", false],
  ["/advisor", false],
  ["/sign-in", false],
])("%s has an ask box: %s", (path, expected) => expect(hasAskBox(path)).toBe(expected));

test("a signed-out visitor is sent to sign in", async () => {
  open("/account");
  expect(await screen.findByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
});

test("an unknown address shows the friendly page with a router link", async () => {
  open("/nothing-here");
  expect(await screen.findByText("There is nothing planted here")).toBeVisible();
  await act(() => userEvent.click(screen.getByRole("link", { name: "Go to the home page" })));
  expect(await screen.findByRole("heading", { level: 1, name: /Know what your field/ })).toBeVisible();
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
