import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { User } from "firebase/auth";
import { Bell, House } from "lucide-react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthContext } from "../../app/auth";
import type { Me } from "../../app/useMe";
import { startI18n } from "../../lib/i18n";
import PanelHome from "./PanelHome";
import PanelShell from "./PanelShell";

let role: Me["role"];

beforeAll(() => startI18n("en"));
beforeEach(() => {
  role = "farmer";
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ role, email: "a@example.com", profile: { fullName: null } })));
});
afterEach(() => vi.unstubAllGlobals());

const tabs = [
  { id: "today", label: "Today", Icon: House, Component: () => <h1>Today page</h1> },
  { id: "alerts", label: "Alerts", Icon: Bell, count: 2, Component: () => <h1>Alerts page</h1> },
];
const user = { uid: "u1", getIdToken: async () => "token" } as User;

const open = (path: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={{ status: "ready", user }}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="panel" element={<PanelHome />} />
            <Route path="panel/farmer/:tab?" element={<PanelShell panel="farmer" tabs={tabs} />} />
            <Route path="panel/admin/:tab?" element={<PanelShell panel="admin" tabs={tabs} />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );

test("the tabs change the content, the address mark and the title", async () => {
  open("/panel/farmer");
  expect(await screen.findByRole("heading", { name: "Today page" })).toBeVisible();
  expect(document.title).toBe("Today | Kissan Connect");
  await userEvent.click(screen.getByRole("link", { name: /Alerts/ }));
  expect(screen.getByRole("heading", { name: "Alerts page" })).toBeVisible();
  expect(screen.getByRole("link", { name: /Alerts/ })).toHaveAttribute("aria-current", "page");
  expect(document.title).toBe("Alerts | Kissan Connect");
});

test("an unknown tab leads to the first one", async () => {
  open("/panel/farmer/nothing");
  expect(await screen.findByRole("heading", { name: "Today page" })).toBeVisible();
});

test("the wrong role sees a refusal and the way to its own panel, never the content", async () => {
  open("/panel/admin");
  expect(await screen.findByRole("heading", { name: "This panel is not for your account" })).toBeVisible();
  expect(screen.queryByText("Today page")).toBeNull();
  expect(screen.getByRole("link", { name: "Open my panel" })).toHaveAttribute("href", "/panel/farmer");
});

test("if the role cannot be read, nothing of the panel is shown", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: "database_unavailable" }, { status: 503 })));
  open("/panel/farmer");
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByText("Today page")).toBeNull();
});

test("/panel leads to the panel of the role", async () => {
  role = "admin";
  open("/panel");
  expect(await screen.findByText("Administrator")).toBeVisible();
});
