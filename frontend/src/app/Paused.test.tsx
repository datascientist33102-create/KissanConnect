import { configure, screen, render, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { addDialogs } from "../features/adminpanel/testKit";
import { setLanguage, startI18n } from "../lib/i18n";
import App from "./App";

const { user, leave, confirmPassword } = vi.hoisted(() => ({
  user: { uid: "u1", email: "a@example.com", emailVerified: true, getIdToken: async () => "token" },
  leave: vi.fn(),
  confirmPassword: vi.fn(async (_user: unknown, password: string) => {
    if (password !== "right") throw { code: "auth/wrong-password" };
    return "fresh";
  }),
}));
vi.mock("../lib/firebaseConfig", () => ({ firebaseConfig: {}, firebaseReady: true }));
vi.mock("../lib/firebase", () => ({
  watchUser: (tell: (next: unknown) => void) => {
    leave.mockImplementation(async () => tell(null));
    tell(user);
    return () => undefined;
  },
  leave,
  confirmPassword,
}));

configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });
const TITLE = { level: 1, name: "Your account is paused" };
let paused: boolean;
let role: string;
let calls: { url: string; method: string; token: string | null }[];

beforeAll(async () => {
  addDialogs();
  localStorage.setItem("kc-had-account", "yes");
  window.scrollTo = () => undefined;
  URL.createObjectURL = () => "blob:data";
  URL.revokeObjectURL = () => undefined;
  HTMLAnchorElement.prototype.click = () => undefined;
  await startI18n("en");
});
beforeEach(() => {
  [paused, role, calls] = [true, "farmer", []];
  user.uid += "x"; // the app remembers the answers for one person
  vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit = {}) => {
    const method = options.method ?? "GET";
    calls.push({ url, method, token: new Headers(options.headers).get("Authorization") });
    if (url === "/api/v1/me/export") return Response.json({ fields: [] });
    if (url === "/api/v1/me" && method === "DELETE") return new Response(null, { status: 204 });
    if (paused && new Headers(options.headers).has("Authorization")) return Response.json({ code: "account_paused" }, { status: 403 });
    if (url === "/api/v1/me") return Response.json({ role, email: user.email, profile: { fullName: "Bilal" } });
    return Response.json({ code: "database_unavailable" }, { status: 503 });
  }));
});
afterEach(async () => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  await setLanguage("en");
});

function Address() {
  return <output>{useLocation().pathname}</output>;
}
const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Address />
    </MemoryRouter>,
  );

test.each(["/farm", "/panel/farmer", "/alerts", "/account"])("a paused account sees one clear page at %s", async (path) => {
  open(path);
  expect(await screen.findByRole("heading", TITLE)).toBeVisible();
  expect(document.title).toBe("Your account is paused | Kissan Connect");
  expect(screen.getByRole("button", { name: "Download my data" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Delete my account" })).toBeVisible();
  expect(within(screen.getByRole("main")).queryByRole("alert")).toBeNull();
});

test("pages for everybody stay open", async () => {
  open("/contact");
  expect(await screen.findByRole("heading", { level: 1 })).not.toHaveTextContent("paused");
});

test("the data is downloaded after the password, and a wrong one is explained", async () => {
  open("/farm");
  await userEvent.click(await screen.findByRole("button", { name: "Download my data" }));
  const dialog = within(screen.getByRole("dialog"));
  await userEvent.type(dialog.getByLabelText("Password"), "wrong");
  await userEvent.click(dialog.getByRole("button", { name: "Download my data" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("The email or password is not correct.");
  expect(calls.some(({ url }) => url.endsWith("/export"))).toBe(false);
  await userEvent.clear(dialog.getByLabelText("Password"));
  await userEvent.type(dialog.getByLabelText("Password"), "right");
  await userEvent.click(dialog.getByRole("button", { name: "Download my data" }));
  await waitFor(() => expect(calls).toContainEqual({ url: "/api/v1/me/export", method: "POST", token: "Bearer fresh" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("deleting can be cancelled, and otherwise deletes and signs out", async () => {
  open("/farm");
  await userEvent.click(await screen.findByRole("button", { name: "Delete my account" }));
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
  expect(calls.some(({ method }) => method === "DELETE")).toBe(false);
  await userEvent.click(screen.getByRole("button", { name: "Delete my account" }));
  const dialog = within(screen.getByRole("dialog"));
  await userEvent.type(dialog.getByLabelText("Password"), "right");
  await userEvent.click(dialog.getByRole("button", { name: "Delete my account" }));
  await waitFor(() => expect(leave).toHaveBeenCalled());
  expect(calls).toContainEqual({ url: "/api/v1/me", method: "DELETE", token: "Bearer fresh" });
  await waitFor(() => expect(screen.getByText("/")).toBeInTheDocument());
});

test("the page opens again once the account is allowed, in Urdu too", async () => {
  await setLanguage("ur");
  open("/account");
  expect(await screen.findByRole("heading", { level: 1, name: "آپ کا اکاؤنٹ رکا ہوا ہے" })).toBeVisible();
  paused = false;
  await userEvent.click(screen.getByRole("button", { name: "دوبارہ دیکھیں" }));
  expect(await screen.findByRole("heading", { level: 1, name: "میرا اکاؤنٹ" })).toBeVisible();
});

test("the old review address leads to the reports of the expert panel", async () => {
  [paused, role] = [false, "reviewer"];
  open("/review");
  expect(await screen.findByRole("heading", { level: 1, name: "Farmer reports" })).toBeVisible();
  expect(screen.getByText("/panel/expert/reports")).toBeInTheDocument();
});

test("an account that is paused while a page is open gets the page at the next answer", async () => {
  [paused, role] = [false, "admin"];
  open("/panel/admin");
  await userEvent.click(await screen.findByRole("link", { name: "Activity log" }));
  paused = true;
  await userEvent.click(screen.getByRole("link", { name: "Schemes" }));
  expect(await screen.findByRole("heading", TITLE)).toBeVisible();
});
