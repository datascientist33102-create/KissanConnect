import { configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { User } from "firebase/auth";
import { addDialogs } from "../../features/adminpanel/testKit";
import { openPage, refuse } from "../../features/fields/testKit";
import { setLanguage, startI18n } from "../../lib/i18n";
import Account from "./Account";

const { leave, confirmWith } = vi.hoisted(() => ({ leave: vi.fn(async () => undefined), confirmWith: vi.fn() }));
vi.mock("../../lib/firebase", () => ({ confirmPassword: async () => "fresh", confirmWith, leave, verifyEmail: async () => undefined }));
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

test("saving without the list of districts keeps the district", async () => {
  const sent = openPage(<Account />, { "GET /api/v1/me": ME, "GET /api/v1/districts": refuse(503, "database_unavailable"), "PATCH /api/v1/me": ME });
  expect(await screen.findByLabelText("District")).toHaveValue("sahiwal");
  await userEvent.click(screen.getByRole("button", { name: "Save details" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].body).toMatchObject({ district: "sahiwal" });
});

test("the place of the farm is shown, changed and removed", async () => {
  const farmLocation = { lat: 30.66, lon: 73.1 };
  const me = { ...ME, profile: { ...ME.profile, primaryCrop: "Mustard", farmLocation } };
  const sent = openPage(<Account />, { "GET /api/v1/me": me, "PATCH /api/v1/me": me });
  const lat = await screen.findByLabelText("Latitude (north)");
  expect(lat).toHaveValue(30.66);
  expect(screen.getByLabelText("Main crop")).toHaveValue("Mustard");
  await userEvent.clear(lat);
  await userEvent.click(screen.getByRole("button", { name: "Save details" }));
  expect(lat).toBeInvalid(); // one number alone is no place
  await userEvent.type(lat, "30.7");
  await userEvent.click(screen.getByRole("button", { name: "Save details" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].body).toMatchObject({ primaryCrop: "Mustard", farmLocation: { lat: 30.7, lon: 73.1 } });
  await userEvent.clear(lat);
  await userEvent.clear(screen.getByLabelText("Longitude (east)"));
  await userEvent.click(await screen.findByRole("button", { name: "Save details" }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1].body).toMatchObject({ farmLocation: null });
});

test("somebody without a password confirms in the window of the service", async () => {
  const user = { uid: "f1", displayName: "Bilal", providerData: [{ providerId: "google.com" }], getIdToken: async () => "token" } as unknown as User;
  const sent = openPage(<Account />, { "GET /api/v1/me": ME }, { user });
  expect(screen.getByText("Signed in as Bilal")).toBeVisible();
  expect(screen.queryByText(/not confirmed yet/)).toBeNull();
  await userEvent.click(await screen.findByRole("button", { name: "Delete my account" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.queryByLabelText("Password")).toBeNull();
  expect(dialog.getByText(/a small Google window opens/)).toBeVisible();
  const confirm = dialog.getByRole("button", { name: "Delete my account" });

  confirmWith.mockRejectedValueOnce({ code: "auth/popup-closed-by-user" });
  await userEvent.click(confirm);
  await waitFor(() => expect(confirm).toBeEnabled());
  expect(dialog.queryByRole("alert")).toBeNull();
  confirmWith.mockRejectedValueOnce({ code: "auth/user-mismatch" });
  await userEvent.click(confirm);
  expect(await dialog.findByRole("alert")).toHaveTextContent("That is another account.");
  expect(sent).toEqual([]);

  confirmWith.mockResolvedValueOnce("fresh");
  await userEvent.click(confirm);
  await waitFor(() => expect(leave).toHaveBeenCalledOnce());
  expect(confirmWith).toHaveBeenLastCalledWith(user, "google");
  expect(sent).toMatchObject([{ method: "DELETE", path: "/api/v1/me" }]);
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
