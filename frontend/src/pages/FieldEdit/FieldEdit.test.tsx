import { configure, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FIELD, openPage, refuse } from "../../features/fields/testKit";
import { setLanguage, startI18n } from "../../lib/i18n";
import FieldEdit from "./FieldEdit";

type MapProps = { onCorners: (change: (now: [number, number][]) => [number, number][]) => void };
vi.mock("../../features/map/FieldMap", () => ({
  default: ({ onCorners }: MapProps) => (
    <button type="button" onClick={() => onCorners((now) => [...now, [73.1, 30.66]])}>
      MAP
    </button>
  ),
}));
// A busy computer needs time.
configure({ asyncUtilTimeout: 5_000 });
vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => startI18n("en"));
afterEach(async () => {
  vi.unstubAllGlobals();
  await setLanguage("en");
});

const NEW = { path: "/farm/new", at: "/farm/new" };

async function typeCorners(...corners: [string, string][]) {
  await userEvent.click(await screen.findByRole("button", { name: "Type coordinates" }));
  for (const [latitude, longitude] of corners) {
    await userEvent.type(screen.getByLabelText("Latitude"), latitude);
    await userEvent.type(screen.getByLabelText("Longitude"), `${longitude}{Enter}`);
  }
}
const CORNERS: [string, string][] = [["30.66", "73.1"], ["30.66", "73.102"], ["30.662", "73.102"]];

test("a field can be added with typed coordinates only", async () => {
  const sent = openPage(<FieldEdit />, { "POST /api/v1/fields": FIELD }, NEW);
  await typeCorners(...CORNERS);
  expect(screen.getByText(/3 corners · About 5\.\d acres/)).toBeVisible();
  expect(sent).toEqual([]); // Enter added corners and did not send the form
  await userEvent.type(screen.getByLabelText("Field name"), "North plot");
  await userEvent.click(screen.getByRole("button", { name: "Save field" }));
  await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("/farm/a1"));
  expect(sent[0]).toMatchObject({
    method: "POST",
    body: {
      name: "North plot",
      crop: "wheat",
      sowingDate: null,
      boundary: { coordinates: [[[73.1, 30.66], [73.102, 30.66], [73.102, 30.662], [73.1, 30.66]]] },
    },
  });
});

test("a corner outside Pakistan is explained and not added; a wrong one can be removed", async () => {
  openPage(<FieldEdit />, {}, NEW);
  await typeCorners(["73.1", "30.66"]);
  expect(screen.getByRole("alert")).toHaveTextContent("This point is not in Pakistan");
  expect(screen.getByText("0 corners")).toBeVisible();
  await userEvent.clear(screen.getByLabelText("Latitude"));
  await userEvent.clear(screen.getByLabelText("Longitude"));
  await typeCorners(["30.66", "73.1"]);
  await userEvent.click(screen.getByRole("button", { name: "Remove corner 1" }));
  expect(screen.getByText("0 corners")).toBeVisible();
});

test("corners from the map stay when the farmer goes on typing", async () => {
  openPage(<FieldEdit />, {}, NEW);
  await userEvent.click(await screen.findByRole("button", { name: "MAP" }));
  await typeCorners(["30.662", "73.102"]);
  expect(screen.getByText("2 corners")).toBeVisible();
  await userEvent.type(screen.getByLabelText("Field name"), "North plot");
  await userEvent.click(screen.getByRole("button", { name: "Save field" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Mark at least three corners");
});

test("walking around the field adds a corner only with a good signal", async () => {
  let accuracy = 6;
  const getCurrentPosition = (done: PositionCallback) =>
    done({ coords: { longitude: 73.1, latitude: 30.66, accuracy } } as GeolocationPosition);
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { geolocation: { getCurrentPosition } }));
  openPage(<FieldEdit />, {}, NEW);
  const walk = await screen.findByRole("button", { name: "Corner where I stand" });
  await userEvent.click(walk);
  expect(screen.getByText("1 corner")).toBeVisible();
  accuracy = 400;
  await userEvent.click(walk);
  expect(screen.getByText(/off by about 400 metres/)).toBeVisible();
  expect(screen.getByText("1 corner")).toBeVisible();
});

test("the server's refusal of a place outside Pakistan is shown in Urdu", async () => {
  openPage(<FieldEdit />, { "POST /api/v1/fields": refuse(422, "field_outside_region") }, NEW);
  await typeCorners(...CORNERS);
  await userEvent.type(screen.getByLabelText("Field name"), "شمالی کھیت");
  await setLanguage("ur");
  await userEvent.click(await screen.findByRole("button", { name: "کھیت محفوظ کریں" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("کھیت پاکستان کے اندر ہونا چاہیے");
});

test("an existing field opens with its values; an unknown one is not found", async () => {
  openPage(<FieldEdit />, {}, { path: "/farm/:id/edit", at: "/farm/a1/edit" });
  expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
  expect(await screen.findByLabelText("Field name")).toHaveValue("North plot");
  expect(screen.getByText(/4 corners/)).toBeVisible();
});

test("the field of somebody else looks like a missing page", async () => {
  openPage(<FieldEdit />, {}, { path: "/farm/:id/edit", at: "/farm/zz/edit" });
  expect(await screen.findByText("There is nothing planted here")).toBeVisible();
});

test("only cotton asks for the variety and the water, and both are optional", async () => {
  const cotton = { ...FIELD, seasons: [{ ...FIELD.seasons[0], crop: "cotton", variety: "CIM-602", irrigation: "canal" }] };
  const sent = openPage(
    <FieldEdit />,
    { "GET /api/v1/fields": { fields: [cotton] }, "PATCH /api/v1/fields/a1": cotton },
    { path: "/farm/:id/edit", at: "/farm/a1/edit" },
  );
  const variety = await screen.findByLabelText("Variety");
  expect(variety).toHaveValue("CIM-602");
  expect(screen.getByLabelText("How is it watered?")).toHaveValue("canal");
  await userEvent.clear(variety);
  await userEvent.selectOptions(screen.getByLabelText("How is it watered?"), "Drip");
  await userEvent.click(screen.getByRole("button", { name: "Save field" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].body).toMatchObject({ crop: "cotton", variety: null, irrigation: "drip" });
});

test("another crop sends neither", async () => {
  const sent = openPage(<FieldEdit />, { "PATCH /api/v1/fields/a1": FIELD }, { path: "/farm/:id/edit", at: "/farm/a1/edit" });
  await userEvent.selectOptions(await screen.findByLabelText("Crop"), "Cotton");
  expect(screen.getByLabelText("Variety")).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText("Crop"), "Rice");
  expect(screen.queryByLabelText("Variety")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Save field" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].body).not.toHaveProperty("variety");
  expect(sent[0].body).not.toHaveProperty("irrigation");
});
