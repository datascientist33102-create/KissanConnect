import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "./api";

/** In the order of the lists on the pages. */
export const PROVINCES = [
  "punjab",
  "sindh",
  "khyber-pakhtunkhwa",
  "balochistan",
  "gilgit-baltistan",
  "azad-kashmir",
  "islamabad",
] as const;
export type SupportLevel = "basic" | "preview" | "full";
export type District = {
  id: string;
  name: { en: string; ur: string };
  province: (typeof PROVINCES)[number];
  supportLevel: SupportLevel;
  lat: number;
  lon: number;
};
export type ForecastDay = {
  date: string;
  minC: number | null;
  maxC: number | null;
  rainMm: number | null;
  rainChance: number | null;
  windKmh: number | null;
  code: number | null;
};
export type Forecast = {
  days: ForecastDay[];
  fetchedAt: string;
  stale: boolean;
  source: { name: string; url: string };
};
export type Place = { district: string } | { lat: number; lon: number };

const STORAGE_KEY = "kc-district";
export const savedDistrict = () => localStorage.getItem(STORAGE_KEY) ?? "lahore";
export const saveDistrict = (id: string) => localStorage.setItem(STORAGE_KEY, id);

export function useDistricts() {
  const { i18n } = useTranslation();
  const query = useQuery({
    queryKey: ["districts"],
    staleTime: Infinity,
    queryFn: () => api<{ districts: District[] }>("/v1/districts"),
  });
  const language = i18n.language === "ur" ? "ur" : "en";
  const list = (query.data?.districts ?? [])
    .map((district) => ({ ...district, name: district.name[language] }))
    .sort((a, b) => a.name.localeCompare(b.name, language));
  return {
    list,
    nameOf: (id: string) => list.find((item) => item.id === id)?.name ?? "",
    error: query.error,
    retry: () => void query.refetch(),
  };
}

export function useForecast(place: Place) {
  const query = new URLSearchParams(
    Object.entries(place).map(([key, value]) => [key, String(value)]),
  ).toString();
  return useQuery({
    queryKey: ["weather", query],
    queryFn: ({ signal }) => api<Forecast>(`/v1/weather?${query}`, { signal }),
  });
}
