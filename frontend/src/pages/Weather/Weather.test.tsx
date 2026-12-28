import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setLanguage, startI18n } from "../../lib/i18n";
import { DISTRICTS, down, never, openPage } from "../../test/openPage";
import Weather from "./Weather";

beforeAll(() => startI18n("en"));
beforeEach(() => localStorage.removeItem("kc-district"));
afterEach(() => vi.unstubAllGlobals());

const dayFrom = (days: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(Date.now() + days * 86_400_000);
const forecast = {
  days: [0, 1, 2, 3, 4, 5, 6].map((index) => ({
    date: dayFrom(index),
    minC: 5.2,
    maxC: 17.4,
    rainMm: 0,
    rainChance: 10,
    windKmh: 6.3,
    code: 45,
  })),
  fetchedAt: "2026-12-27T05:00:00Z",
  stale: false,
  source: { name: "Open-Meteo", url: "https://open-meteo.com/" },
};

test("seven days, what they mean and their source", async () => {
  openPage(<Weather />, { "/v1/weather": forecast, "/v1/districts": DISTRICTS });
  const week = await screen.findAllByRole("listitem");
  expect(week).toHaveLength(8); // seven days and one hint
  expect(within(week[0]).getByText("Today")).toBeVisible();
  expect(week[0]).toHaveTextContent("High 17°");
  expect(week[0]).toHaveTextContent("Low 5°");
  expect(week[0]).toHaveTextContent("Fog");
  expect(week[7]).toHaveTextContent("No meaningful rain is forecast this week.");
  expect(screen.getByRole("link", { name: "Open-Meteo" })).toBeVisible();
});

test("districts stand under their province, and the choice is remembered", async () => {
  const fetcher = openPage(<Weather />, { "/v1/weather": forecast, "/v1/districts": DISTRICTS });
  const select = screen.getByLabelText("District");
  const punjab = await within(select).findByRole("group", { name: "Punjab" });
  expect(within(punjab).getAllByRole("option").map((option) => option.textContent)).toEqual(["Attock", "Lahore"]);
  expect(within(select).getAllByRole("group").map((group) => group.getAttribute("label"))).toEqual([
    "Punjab",
    "Balochistan",
    "Gilgit-Baltistan",
  ]);
  expect(select).toHaveValue("lahore");
  await userEvent.selectOptions(select, "Hunza");
  await waitFor(() => expect(fetcher.mock.calls.map(([url]) => url)).toContain("/api/v1/weather?district=hunza"));
  expect(localStorage.getItem("kc-district")).toBe("hunza");
});

test("an old forecast never calls a past day today", async () => {
  const old = { ...forecast, stale: true, days: forecast.days.map((day, index) => ({ ...day, date: dayFrom(index - 8) })) };
  openPage(<Weather />, { "/v1/weather": old, "/v1/districts": DISTRICTS });
  expect(await screen.findByText(/This is the last forecast we received/)).toBeVisible();
  expect(screen.queryByText("Today")).toBeNull();
});

test("loading, no answer and no days are said plainly", async () => {
  openPage(<Weather />, { "/v1/weather": never, "/v1/districts": DISTRICTS });
  expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
});

test("a failed forecast can be asked for again", async () => {
  const fetcher = openPage(<Weather />, { "/v1/weather": down, "/v1/districts": DISTRICTS });
  const alert = await screen.findByRole("alert");
  const before = fetcher.mock.calls.length;
  await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(fetcher.mock.calls.length).toBeGreaterThan(before));
});

test("a forecast without days is not shown as a calm week", async () => {
  openPage(<Weather />, { "/v1/weather": { ...forecast, days: [] }, "/v1/districts": DISTRICTS });
  expect(await screen.findByText("No forecast has arrived for this place yet.")).toBeVisible();
  expect(screen.queryByText("What this means for field work")).toBeNull();
});

test("the position is rounded before it is sent", async () => {
  vi.stubGlobal("navigator", {
    ...navigator,
    geolocation: {
      getCurrentPosition: (done: (position: unknown) => void) =>
        done({ coords: { latitude: 30.66789, longitude: 73.10654 } }),
    },
  });
  const fetcher = openPage(<Weather />, { "/v1/weather": forecast, "/v1/districts": DISTRICTS });
  await userEvent.click(screen.getByRole("button", { name: "Use my location" }));
  await waitFor(() => expect(fetcher.mock.calls.map(([url]) => url)).toContain("/api/v1/weather?lat=30.7&lon=73.1"));
  expect(screen.getByLabelText("District")).toHaveDisplayValue("Your location, near Attock");
  expect(await screen.findByRole("heading", { name: "The next seven days near Attock" })).toBeVisible();
});

const refuse = (code: number, state = "granted") =>
  vi.stubGlobal("navigator", {
    ...navigator,
    permissions: { query: async () => ({ state }) },
    geolocation: { getCurrentPosition: (_: unknown, fail: (error: unknown) => void) => fail({ code }) },
  });

test("a blocked location says how to allow it, and typed coordinates work instead", async () => {
  refuse(1, "denied");
  const fetcher = openPage(<Weather />, { "/v1/weather": forecast, "/v1/districts": DISTRICTS });
  await userEvent.click(screen.getByRole("button", { name: "Use my location" }));
  expect(await screen.findByText(/Press the icon left of the web address/)).toBeVisible();
  await userEvent.type(screen.getByLabelText("Latitude"), "51.5, 0.1{Enter}");
  expect(screen.getByRole("alert")).toHaveTextContent("not in Pakistan");
  await userEvent.clear(screen.getByLabelText("Latitude"));
  await userEvent.type(screen.getByLabelText("Latitude"), "30.6666, 73.1044{Enter}");
  await waitFor(() => expect(fetcher.mock.calls.map(([url]) => url)).toContain("/api/v1/weather?lat=30.7&lon=73.1"));
  expect(screen.getByLabelText("District")).toHaveDisplayValue("Coordinates near Attock");
  expect(screen.queryByText(/Press the icon left/)).toBeNull();
});

test("while the position is looked for, the page says so, and a district ends the wait", async () => {
  let answer: (position: unknown) => void = () => undefined;
  vi.stubGlobal("navigator", {
    ...navigator,
    geolocation: { getCurrentPosition: (done: typeof answer) => (answer = done) },
  });
  const fetcher = openPage(<Weather />, { "/v1/weather": forecast, "/v1/districts": DISTRICTS });
  await screen.findByRole("option", { name: "Hunza" });
  await userEvent.click(screen.getByRole("button", { name: "Use my location" }));
  expect(screen.getByRole("button", { name: "Finding you" })).toBeDisabled();
  expect(screen.getByText(/If the browser asks, choose/)).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText("District"), "Hunza");
  expect(screen.queryByText(/If the browser asks, choose/)).toBeNull();
  answer({ coords: { latitude: 30.7, longitude: 73.1, accuracy: 9 } });
  await new Promise((done) => setTimeout(done, 20));
  expect(screen.getByLabelText("District")).toHaveValue("hunza");
  expect(fetcher.mock.calls.some(([url]) => url.includes("lat="))).toBe(false);
});

test("in Urdu the provinces and districts have Urdu names", async () => {
  await setLanguage("ur");
  openPage(<Weather />, { "/v1/weather": forecast, "/v1/districts": DISTRICTS });
  const punjab = await screen.findByRole("group", { name: "پنجاب" });
  expect(within(punjab).getByRole("option", { name: "لاہور" })).toBeInTheDocument();
  expect(await screen.findByText("آج")).toBeVisible();
  await setLanguage("en");
});
