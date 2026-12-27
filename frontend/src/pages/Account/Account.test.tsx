import { configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { addDialogs } from "../../features/adminpanel/testKit";
import { openPage, refuse } from "../../features/fields/testKit";
import { setLanguage, startI18n } from "../../lib/i18n";
import Account from "./Account";

const leave = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../../lib/firebase", () => ({ confirmPassword: async () => "fresh", leave, verifyEmail: async () => undefined }));
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });
beforeAll(async () => {
  await startI18n("en");
  addDialogs();
});
beforeEach(() => leave.mockClear());
afterEach(async () => {
  vi.unstubAllGlobals();
  await setLanguage("en");
});

const ME = { id: "f1", email: "a@example.com", phone: "0300 1234567", language: "en", role: "farmer", profile: { fullName: "Tester", district: "sahiwal", village: null, primaryCrop: null, landAcres: null } };

async function deleteAccount() {
  await userEvent.click(await screen.findByRole("button", { name: "Delete my account" }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.type(within(dialog).getByLabelText("Password"), "secret-password");
  await userEvent.click(within(dialog).getByRole("button", { name: "Delete my account" }));
}

test("the details are saved", async () => {
  const sent = openPage(<Account />, { "GET /api/v1/me": ME, "PATCH /api/v1/me": ME });
  const name = await screen.findByLabelText("Name");
  await userEvent.clear(name);
  await userEvent.type(name, "New name");
  await userEvent.click(screen.getByRole("button", { name: "Save details" }));
  expect(await screen.findByText("Details saved.")).toBeVisible();
  expect(sent[0]).toMatchObject({ method: "PATCH", body: { fullName: "New name", phone: "0300 1234567", landAcres: null, language: "en" } });
  expect(screen.queryByRole("link", { name: "Open my panel" })).toBeNull();
});

test("the last administrator is told why the account stays", async () => {
  openPage(<Account />, { "GET /api/v1/me": { ...ME, role: "admin" }, "DELETE /api/v1/me": refuse(409, "last_admin") });
  await deleteAccount();
  expect(await screen.findByRole("alert")).toHaveTextContent("This is the last administrator. Choose another administrator first.");
  expect(leave).not.toHaveBeenCalled();
});

test("a deleted account is signed out and leaves nothing behind", async () => {
  sessionStorage.setItem("kc-todo", "[]");
  openPage(<Account />, { "GET /api/v1/me": ME });
  await deleteAccount();
  await waitFor(() => expect(leave).toHaveBeenCalledOnce());
  await waitFor(() => expect(sessionStorage.length).toBe(0));
});

test.each([
  ["reviewer", "/panel/expert"],
  ["admin", "/panel/admin"],
])("a %s finds the way to the panel, not to the old review page", async (role, panel) => {
  openPage(<Account />, { "GET /api/v1/me": { ...ME, role } });
  expect(await screen.findByRole("link", { name: "Open my panel" })).toHaveAttribute("href", panel);
  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).not.toContain("/review");
});

test("without the profile, signing out still works, in Urdu", async () => {
  await setLanguage("ur");
  openPage(<Account />, { "GET /api/v1/me": refuse(503, "database_unavailable") });
  expect(await screen.findByRole("alert")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "سائن آؤٹ" }));
  await waitFor(() => expect(leave).toHaveBeenCalledOnce());
});
