import { screen, waitFor } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import PanelHome from "../../components/panel/PanelHome";
import { openPage } from "../../features/fields/testKit";
import { setLanguage, startI18n } from "../../lib/i18n";
import SignIn, { afterSignIn, safeNext } from "./SignIn";

beforeAll(() => startI18n("en"));
afterEach(() => vi.unstubAllGlobals());

const open = (at: string, role: string) =>
  openPage(
    <Routes>
      <Route path="sign-in" element={<SignIn />} />
      <Route path="panel" element={<PanelHome />} />
      <Route path="*" element={null} />
    </Routes>,
    { "GET /api/v1/me": { role, email: null, profile: {} } },
    { path: "/*", at },
  );
const leadsTo = (address: string) => waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent(new RegExp(`^${address}$`)));

test.each([
  ["farmer", "/panel/farmer"],
  ["reviewer", "/panel/expert"],
  ["admin", "/panel/admin"],
])("after sign-in a %s comes to %s", async (role, panel) => {
  open("/sign-in", role);
  await leadsTo(panel);
});

test("the page that was asked for wins over the panel", async () => {
  open("/sign-in?next=%2Fsurvey%3Freport%3Ds1", "admin");
  await leadsTo("/survey");
});

test("only addresses inside this site are followed", () => {
  for (const bad of ["//evil.example", "/\\evil.example", "/\t/evil.example", "/a\\b", "https://evil.example", "javascript:x"])
    expect(safeNext(bad)).toBe("/account");
  expect(afterSignIn("/farm/a1?x=1#report")).toBe("/farm/a1?x=1#report");
  expect(afterSignIn("//evil.example")).toBe("/account");
  expect(afterSignIn(null)).toBe("/panel");
});

test("somebody without an account sees the form, also in Urdu", async () => {
  await setLanguage("ur");
  openPage(<SignIn />, {}, { user: null });
  expect(screen.getByRole("heading", { level: 1, name: "سائن اِن" })).toBeVisible();
  await setLanguage("en");
});
