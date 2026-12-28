import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";

export type Now = {
  day: string;
  squares: number;
  /** 0 is bare ground or water, near 1 a very dense green crop. */
  greenness: number;
  water: number;
  usual: { low: number; high: number; years: number } | null;
  compared: "greener" | "usual" | "less_green" | null;
};
type Sources = { credit: string; landSource: { name: string; url: string }; checkedAt: string | null };
export type DistrictWatch = Sources & {
  state: "seen" | "cloudy" | "waiting" | "no_farmland";
  squares: number;
  now: Now | null;
  passes: { day: string; clear: number; squares: number }[];
  picture: { url: string; day: string } | null;
};
export type CountryWatch = Sources & { newestDay: string | null; seen: number; watched: number };

/** The server keeps these answers for ten minutes, so the page does too. */
const FRESH = 600_000;

export function useDistrictWatch(district: string) {
  return useQuery({
    queryKey: ["satellite", "district", district],
    staleTime: FRESH,
    queryFn: () => api<DistrictWatch>(`/v1/satellite/districts/${encodeURIComponent(district)}`),
  });
}

export function useCountryWatch() {
  return useQuery({
    queryKey: ["satellite", "country"],
    staleTime: FRESH,
    queryFn: () => api<CountryWatch>("/v1/satellite/districts"),
  });
}
