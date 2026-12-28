import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { User } from "firebase/auth";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { AuthContext } from "../../app/auth";
import type { Outlook, OutlookDay, RiskLevel } from "../pests/useOutlook";
import type { Radar } from "./useRadar";

/** Only for tests: a signed-in farmer, answers for the API, and records of what was sent. */
const farmer = { uid: "f1", getIdToken: async () => "token" } as unknown as User;

export const FIELD = {
  id: "a1",
  name: "North plot",
  notes: null,
  boundary: {
    type: "Polygon",
    coordinates: [[[73.1, 30.66], [73.102, 30.66], [73.102, 30.662], [73.1, 30.662], [73.1, 30.66]]],
  },
  acres: 10.5,
  districtId: "sahiwal",
  seasons: [{ id: 1, crop: "wheat", sowingDate: "2026-11-08", endedOn: null, estimate: null }],
};

export const RUST = {
  id: "yellow_rust",
  crop: "wheat",
  kind: "disease",
  name: { en: "Yellow rust", ur: "زرد کنگی" },
  signs: { en: "Yellow stripes on the leaves.", ur: "پتوں پر زرد دھاریاں۔" },
} as const;

const levelOf = (score: number): RiskLevel =>
  score < 25 ? "low" : score < 50 ? "watch" : score < 75 ? "warning" : "alert";

/** Days from Monday 28 December 2026. null is a day without weather data. */
export function outlook(scores: (number | null)[], more: Partial<Outlook> = {}): Outlook {
  const days = scores.map((score, index): OutlookDay => ({
    date: new Date(Date.UTC(2026, 11, 28 + index)).toISOString().slice(0, 10),
    score,
    level: score === null ? null : levelOf(score),
    missing: score === null ? "no_weather" : null,
    components: score === null ? null : { favourableDays: 5, weatherDays: 8, nearbyReports: 1, stage: 0.8 },
  }));
  return {
    reason: null,
    preview: true,
    source: { name: "Open-Meteo.com", url: "https://open-meteo.com/" },
    updatedAt: "2026-12-28T01:00:00+00:00",
    old: false,
    levels: { watch: 25, warning: 50, alert: 75 },
    pests: days.length ? [{ pest: RUST, days }] : [],
    ...more,
  };
}

export const RADAR: Radar = {
  state: "not_enough_passes", reason: "too_few_passes", comparedFrom: null, comparedTo: null, lastRadarDate: null,
  lastClearDate: null, noClearImage: false, orbits: [],
  source: { name: "Microsoft Planetary Computer, Sentinel-1 RTC", url: "https://planetarycomputer.microsoft.com/dataset/sentinel-1-rtc" },
  credit: "Contains modified Copernicus Sentinel data",
};

type Answer = unknown | ((init: RequestInit) => Response);
export type Sent = { method: string; path: string; body: unknown };

/** What every page asks for. A test replaces the parts it is about. */
const usual: Record<string, Answer> = {
  "GET /api/v1/fields": { fields: [FIELD] },
  "GET /api/v1/fields/a1/outlook": outlook([34, 41, 52, 63, 66, 48, 37]),
  "GET /api/v1/fields/a1/health": {
    badge: "unknown", reasons: [], checkedUntil: null, lastClearDate: null, change10d: null, zHistory: null,
    zPeers: null, percentVsNormal: null, observations: [], curve: [], normalBand: [], credit: "",
  },
  "GET /api/v1/fields/a1/radar": RADAR,
  "GET /api/v1/districts": {
    districts: [
      { id: "sahiwal", name: { en: "Sahiwal", ur: "ساہیوال" }, province: "punjab", supportLevel: "preview", lat: 30.66, lon: 73.1 },
      { id: "gilgit", name: { en: "Gilgit", ur: "گلگت" }, province: "gilgit-baltistan", supportLevel: "basic", lat: 35.9, lon: 74.3 },
      { id: "lahore", name: { en: "Lahore", ur: "لاہور" }, province: "punjab", supportLevel: "preview", lat: 31.5, lon: 74.3 },
    ],
  },
  "GET /api/v1/alerts": { alerts: [] },
  "GET /api/v1/pest/reports": { reports: [] },
  "GET /api/v1/pest/catalog": { preview: true, pests: [] },
  "GET /api/v1/push/key": { publicKey: null },
  "GET /api/v1/me": { id: "f1", language: "en", role: "farmer", profile: { district: "sahiwal" } },
};

export const refuse = (status: number, code: string) => () =>
  Response.json({ error: "Refused.", code }, { status });

function Address() {
  const { pathname } = useLocation();
  return <output data-testid="address">{pathname}</output>;
}

export function openPage(
  page: ReactNode,
  answers: Record<string, Answer> = {},
  { path = "/", at = "/", user = farmer as User | null } = {},
) {
  const sent: Sent[] = [];
  const all = { ...usual, ...answers };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const address = url.split("?")[0];
    const method = init.method ?? "GET";
    if (method !== "GET") {
      const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
      sent.push({ method, path: address, body });
    }
    const key = `${method} ${address}`;
    if (!(key in all)) return method === "GET" ? refuse(404, "not_found")() : new Response(null, { status: 204 });
    const answer = all[key];
    return typeof answer === "function" ? (answer(init) as Response) : Response.json(answer);
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={{ status: "ready", user }}>
        <MemoryRouter initialEntries={[at]}>
          <Routes>
            <Route path={path} element={page} />
            <Route path="*" element={null} />
          </Routes>
          <Address />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  return sent;
}
