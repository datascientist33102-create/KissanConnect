import { locate, nearest } from "./location";

type Answer = { lat: number; lon: number } | { code: number } | "silent";
const DENIED = { code: 1 };
const UNAVAILABLE = { code: 2 };
const TIMEOUT = { code: 3 };
const SAHIWAL = { lat: 30.66, lon: 73.1 };

/** A browser that gives these answers, one for each try. It returns the options of each try. */
function browser(answers: Answer[], permission?: PermissionState) {
  const tries: PositionOptions[] = [];
  const getCurrentPosition: Geolocation["getCurrentPosition"] = (done, fail, options) => {
    const answer = answers[tries.length];
    tries.push(options!);
    if (answer === "silent") return;
    if ("code" in answer) fail!(answer as GeolocationPositionError);
    else done({ coords: { latitude: answer.lat, longitude: answer.lon, accuracy: 40 } } as GeolocationPosition);
  };
  vi.stubGlobal("navigator", {
    geolocation: { getCurrentPosition },
    ...(permission && { permissions: { query: async () => ({ state: permission }) } }),
  });
  return tries;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("a position comes from the first try", async () => {
  const tries = browser([SAHIWAL]);
  await expect(locate()).resolves.toEqual({ ...SAHIWAL, accuracyM: 40 });
  expect(tries).toHaveLength(1);
});

test.each([
  [false, TIMEOUT],
  [true, UNAVAILABLE],
])("the second try asks in the other way (precise: %s)", async (precise, problem) => {
  const tries = browser([problem, SAHIWAL]);
  await expect(locate({ precise })).resolves.toMatchObject(SAHIWAL);
  expect(tries.map((options) => options.enableHighAccuracy)).toEqual([precise, !precise]);
  expect(tries[1].timeout).toBeGreaterThan(tries[0].timeout!);
});

test.each<[string, Answer[], PermissionState | undefined]>([
  ["blocked", [DENIED], "denied"],
  ["blocked", [DENIED], undefined], // a browser that cannot tell
  ["unanswered", [DENIED], "prompt"],
  ["device", [DENIED], "granted"],
  ["unavailable", [UNAVAILABLE, UNAVAILABLE], "granted"],
  ["timeout", [TIMEOUT, TIMEOUT], "granted"],
  ["outside", [{ lat: 51.5, lon: -0.1 }], "granted"],
])("the cause is %s", async (cause, answers, permission) => {
  const tries = browser(answers, permission);
  await expect(locate()).rejects.toMatchObject({ cause });
  expect(tries).toHaveLength(answers.length); // a refusal is not asked again
});

test("a question that nobody answers does not wait for ever", async () => {
  vi.useFakeTimers();
  browser(["silent"], "prompt");
  const result = expect(locate()).rejects.toMatchObject({ cause: "unanswered" });
  await vi.advanceTimersByTimeAsync(90_000);
  await result;
});

test("a browser without a position says so", async () => {
  vi.stubGlobal("navigator", {});
  await expect(locate()).rejects.toMatchObject({ cause: "unsupported" });
});

test("the nearest place, also from an empty list", () => {
  const lahore = { id: "lahore", lat: 31.55, lon: 74.34 };
  const sahiwal = { id: "sahiwal", lat: 30.67, lon: 73.1 };
  expect(nearest([lahore, sahiwal], 30.7, 73.2)).toBe(sahiwal);
  expect(nearest([], 30.7, 73.2)).toBeUndefined();
});
