import { useEffect, useRef, useState } from "react";

/** Why there is no position. Each has its own sentence in the "weather" texts, under `location`. */
export type LocationCause =
  | "unsupported" // no location in this browser, or the page is not on https
  | "blocked" // the browser remembers "Block" for this site
  | "unanswered" // the question of the browser was closed or never answered
  | "device" // the browser may, but Windows or the phone refuses
  | "unavailable"
  | "timeout"
  | "outside"; // not in Pakistan
export type Position = { lat: number; lon: number; accuracyM: number };

export class LocationError extends Error {
  constructor(readonly cause: LocationCause) {
    super(`No position: ${cause}`);
  }
}

const BLOCKED = 1;
const TIMEOUT = 3;
// The first fix of a desktop computer can take longer than ten seconds.
const FIRST_MS = 15_000;
const SECOND_MS = 25_000;
// The browser does not count the time in which its question waits for an answer.
const ANSWER_MS = 90_000;

export const inPakistan = (lat: number, lon: number) => lat >= 23.5 && lat <= 37.2 && lon >= 60.8 && lon <= 77.9;

const ask = (options: PositionOptions) =>
  new Promise<GeolocationPosition>((done, fail) => navigator.geolocation.getCurrentPosition(done, fail, options));

async function permission(): Promise<PermissionState | undefined> {
  try {
    return (await navigator.permissions.query({ name: "geolocation" })).state;
  } catch {
    return undefined; // an older browser cannot tell
  }
}

async function whyNot(code: number): Promise<LocationCause> {
  if (code === TIMEOUT) return "timeout";
  if (code !== BLOCKED) return "unavailable";
  const state = await permission();
  if (state === "prompt") return "unanswered";
  return state === "granted" ? "device" : "blocked";
}

/** Two tries: Wi-Fi and satellites fail in different places, so the second asks in the other way. */
async function twoTries(precise: boolean): Promise<GeolocationPosition> {
  const age = precise ? 0 : 600_000;
  try {
    return await ask({ enableHighAccuracy: precise, timeout: FIRST_MS, maximumAge: age });
  } catch (error) {
    if ((error as GeolocationPositionError).code === BLOCKED) throw error;
    return ask({ enableHighAccuracy: !precise, timeout: SECOND_MS, maximumAge: age });
  }
}

/**
 * Where the reader is, or a LocationError with its cause. Call it from a click.
 * `precise` is for the corner of a field; a district or the weather needs only the area.
 * Nothing is sent or stored here: round the position before it leaves the phone.
 */
export async function locate({ precise = false } = {}): Promise<Position> {
  if (!navigator.geolocation || window.isSecureContext === false) throw new LocationError("unsupported");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const silence = new Promise<never>((_, fail) => {
    timer = setTimeout(
      () => void permission().then((state) => fail(new LocationError(state === "prompt" ? "unanswered" : "timeout"))),
      ANSWER_MS,
    );
  });
  try {
    const { coords } = await Promise.race([twoTries(precise), silence]);
    const { latitude: lat, longitude: lon, accuracy: accuracyM } = coords;
    if (!inPakistan(lat, lon)) throw new LocationError("outside");
    return { lat, lon, accuracyM };
  } catch (error) {
    if (error instanceof LocationError) throw error;
    throw new LocationError(await whyNot((error as GeolocationPositionError).code));
  } finally {
    clearTimeout(timer);
  }
}

export const causeOf = (error: unknown): LocationCause => (error instanceof LocationError ? error.cause : "unavailable");

/** The nearest of some places. Over such distances a flat map is exact enough. */
export function nearest<Place extends { lat: number; lon: number }>(places: Place[], lat: number, lon: number): Place | undefined {
  const squeeze = Math.cos((lat * Math.PI) / 180);
  const far = (place: Place) => (place.lat - lat) ** 2 + ((place.lon - lon) * squeeze) ** 2;
  return places.reduce<Place | undefined>((best, place) => (!best || far(place) < far(best) ? place : best), undefined);
}

/** For a location button: `find` gives the position, or nothing after a problem or a newer choice. */
export function useLocate() {
  const turn = useRef(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<LocationCause>();
  useEffect(
    () => () => {
      turn.current += 1; // the page is gone
    },
    [],
  );

  async function find(options?: { precise?: boolean }): Promise<Position | undefined> {
    turn.current += 1;
    const mine = turn.current;
    const current = () => mine === turn.current;
    setProblem(undefined);
    setBusy(true);
    try {
      const position = await locate(options);
      return current() ? position : undefined;
    } catch (error) {
      if (current()) setProblem(causeOf(error));
      return undefined;
    } finally {
      if (current()) setBusy(false);
    }
  }

  /** Somebody chose a place in another way: a late answer must not replace it. */
  function cancel() {
    turn.current += 1;
    setBusy(false);
    setProblem(undefined);
  }
  return { busy, problem, find, cancel };
}
