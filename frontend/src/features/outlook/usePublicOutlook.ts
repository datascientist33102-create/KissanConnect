import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import type { Outlook, RiskLevel } from "../pests/useOutlook";
import type { Pest, Text } from "../pests/usePests";
import type { Shape } from "./outline";

/** Where the values come from, how old they are and whether the rules are only a preview. */
export type About = Pick<Outlook, "preview" | "source" | "updatedAt" | "old">;
export type NoValue = "no_calendar" | "not_ready" | "no_weather" | "not_sown";
export type DistrictValue = { id: string; score: number | null; level: RiskLevel | null; reason: NoValue | null };
export type RiskByDistrict = About & { pest: Pest; day: string; days: string[]; districts: DistrictValue[] };
export type DistrictOutlook = Omit<Outlook, "reason"> & {
  crop: string;
  reason: "no_calendar" | "crop_not_covered" | "not_ready" | null;
  sowing: { date: string; source: { name: string; url: string }; status: "unchecked" | "checked" } | null;
};
export type WeatherDay = {
  date: string;
  forecast: boolean;
  minC: number | null;
  maxC: number | null;
  humidity: number | null;
  nightHumidity: number | null;
  rainMm: number | null;
};
export type NightPlace = {
  id: string;
  name: Text;
  province: string;
  main: boolean;
  nightC: number | null;
  nightHumidity: number | null;
};
export type OfficialAlert = {
  id: number | string;
  province: string | null;
  issuedOn: string;
  summary: Text;
  source: { name: string; url: string };
};
type Outlines = { source: { name: string; url: string; licence: string }; features: Shape[] };

/** The server keeps these answers for ten minutes, so the page does too. */
const FRESH = 600_000;
const query = (values: Record<string, string>) => new URLSearchParams(values).toString();

export function useOutlines() {
  return useQuery({
    queryKey: ["outlook", "outlines"],
    staleTime: Infinity,
    queryFn: () => api<Outlines>("/v1/districts/outlines"),
  });
}

/** All districts on one day, or on the first day there is. The last map stays while a day loads. */
export function useRiskByDistrict(pest: string | undefined, day?: string) {
  return useQuery({
    queryKey: ["outlook", "map", pest, day ?? "first"],
    enabled: Boolean(pest),
    staleTime: FRESH,
    placeholderData: (last: RiskByDistrict | undefined) => (last?.pest.id === pest ? last : undefined),
    queryFn: () => api<RiskByDistrict>(`/v1/outlook/map?${query({ pest: pest!, ...(day && { day }) })}`),
  });
}

export function useDistrictOutlook(district: string, crop: string) {
  return useQuery({
    queryKey: ["outlook", "district", district, crop],
    staleTime: FRESH,
    queryFn: () => api<DistrictOutlook>(`/v1/outlook?${query({ district, crop })}`),
  });
}

export function useStoredWeather(district: string) {
  return useQuery({
    queryKey: ["outlook", "weather", district],
    staleTime: FRESH,
    queryFn: () => api<About & { days: WeatherDay[] }>(`/v1/outlook/weather?${query({ district })}`),
  });
}

export function useNights() {
  return useQuery({
    queryKey: ["outlook", "nights"],
    staleTime: FRESH,
    queryFn: () => api<About & { from: string; to: string; places: NightPlace[] }>("/v1/outlook/nights"),
  });
}

export function useOfficialAlerts(province: string | undefined) {
  return useQuery({
    queryKey: ["outlook", "official", province],
    enabled: Boolean(province),
    staleTime: FRESH,
    queryFn: () =>
      api<{ updatedAt: string | null; alerts: OfficialAlert[] }>(`/v1/official-alerts?${query({ province: province! })}`),
  });
}
