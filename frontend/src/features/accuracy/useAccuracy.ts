import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import type { RiskLevel } from "../pests/useOutlook";
import type { Pest, Text } from "../pests/usePests";

/** Below the minimum number of cases every value except `cases` is null. */
export type ComparedWeek = {
  district: { id: string; name: Text };
  from: string;
  to: string;
  score: number;
  level: RiskLevel;
  officialPercent: number | null;
  farmers: number | null;
  farmersPercent: number | null;
};
export type Accuracy = {
  pest: Pest;
  season: string;
  seasons: string[];
  preview: boolean;
  comparedAt: string | null;
  minCases: number;
  minFarmers: number;
  warnings: { cases: number; percent: number | null };
  missed: { cases: number; percent: number | null };
  leadTime: { cases: number; days: number | null };
  brier: { cases: number; score: number | null; reference: number | null };
  weeks: ComparedWeek[];
  hiddenWeeks: number;
};
export type Growth = {
  reason: "not_enough_fields" | null;
  minFields: number;
  weeks: { from: string; to: string; greenness: number | null }[];
  source: { name: string; url: string };
};

/** The server keeps these answers for ten minutes, so the page does too. */
const FRESH = 600_000;

export function useAccuracy(pest: string | undefined, season?: string) {
  return useQuery({
    queryKey: ["accuracy", pest, season ?? "newest"],
    enabled: Boolean(pest),
    staleTime: FRESH,
    queryFn: () =>
      api<Accuracy>(`/v1/accuracy?${new URLSearchParams({ pest: pest!, ...(season && { season }) })}`),
  });
}

export function useGrowth(district: string, crop: string) {
  return useQuery({
    queryKey: ["growth", district, crop],
    staleTime: FRESH,
    queryFn: () => api<Growth>(`/v1/growth?${new URLSearchParams({ district, crop })}`),
  });
}
