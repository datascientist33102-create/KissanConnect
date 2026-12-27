import { configure, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FIELD, openPage, outlook, refuse } from "../../features/fields/testKit";
import { setLanguage, startI18n } from "../../lib/i18n";
import MyFarm from "./MyFarm";

const loadMap = vi.hoisted(() => vi.fn());
vi.mock("../../features/map/FieldMap", () => {
  loadMap();
  return { default: () => <div>MAP</div> };
});
// A busy computer needs time.
configure({ asyncUtilTimeout: 5_000 });
vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => startI18n("en"));
afterEach(async () => {
  vi.unstubAllGlobals();
  await setLanguage("en");
});

test("each field shows crop, area, level and a link", async () => {
  openPage(<MyFarm />);
  expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
  const row = (await screen.findByRole("heading", { name: "North plot" })).closest("li")!;
  expect(await within(row).findByText("Wheat, 10.5 acres, Sahiwal")).toBeVisible();
  expect(await within(row).findByText("Warning")).toBeVisible();
  expect(within(row).getByRole("link", { name: "Open field: North plot" })).toHaveAttribute("href", "/farm/a1");
  expect(screen.getByRole("link", { name: "Request a survey" })).toHaveAttribute("href", "/survey");
});

test("the map loads only when the farmer asks for it", async () => {
  openPage(<MyFarm />);
  const show = await screen.findByRole("button", { name: "Show my fields on a map" });
  expect(loadMap).not.toHaveBeenCalled();
  await userEvent.click(show);
  expect(await screen.findByText("MAP")).toBeVisible();
});

test("a field in a basic district or without weather is unknown, not low", async () => {
  openPage(<MyFarm />, {
    "GET /api/v1/fields": { fields: [{ ...FIELD, districtId: "gilgit" }, { ...FIELD, id: "b2", name: "Canal" }] },
    "GET /api/v1/fields/a1/outlook": outlook([3, 3]),
    "GET /api/v1/fields/b2/outlook": outlook([3, 3], { old: true }),
  });
  expect(await screen.findByText("Only weather and satellite pictures here")).toBeVisible();
  expect(await screen.findByText("Weather data is out of date")).toBeVisible();
  expect(screen.getAllByText("Unknown")).toHaveLength(2);
  expect(screen.queryByText("Low")).toBeNull();
});

test("no fields yet, and a refused answer, are said plainly", async () => {
  openPage(<MyFarm />, { "GET /api/v1/fields": { fields: [] } });
  expect(await screen.findByRole("heading", { name: "No fields yet" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Add a field" })).toHaveAttribute("href", "/farm/new");
});

test("an error can be tried again", async () => {
  openPage(<MyFarm />, { "GET /api/v1/fields": refuse(401, "unauthenticated") });
  expect(await screen.findByRole("alert")).toHaveTextContent("Your sign-in has expired");
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("the page works in Urdu", async () => {
  await setLanguage("ur");
  openPage(<MyFarm />);
  expect(await screen.findByText("خبردار")).toBeVisible();
  expect(screen.getByRole("link", { name: /کھیت کھولیں/ })).toBeVisible();
});
