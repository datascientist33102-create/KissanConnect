import { queryOptions, useQueries } from "@tanstack/react-query";
import { useSignedApi } from "../../app/useSignedApi";
import { useDistricts } from "../../lib/district";
import type { Pest } from "./usePests";

export type RiskLevel = "low" | "watch" | "warning" | "alert";
export type OutlookDay = {
  date: string;
  score: number | null;
  level: RiskLevel | null;
  missing: "no_weather" | "not_sown" | null;
  components: {
    favourableDays: number;
    weatherDays: number;
    nearbyReports: number;
    stage: number;
    heldAtWatch?: boolean;
  } | null;
};
export type PestOutlook = { pest: Pest; days: OutlookDay[] };
export type Outlook = {
  reason: "crop_not_covered" | "no_sowing_date" | "not_ready" | null;
  preview: boolean;
  source: { name: string; url: string };
  updatedAt: string | null;
  /** The daily run was missed, so the weather behind the values is out of date. */
  old: boolean;
  levels: { watch: number; warning: number; alert: number };
  pests: PestOutlook[];
};

/** Why the level of a field is not known. Each has its own sentence in the texts. */
export type Unknown = "basic" | "crop_not_covered" | "no_sowing_date" | "not_ready" | "old" | "no_weather" | "not_sown";
export type Peak = { pest: Pest; day: OutlookDay; level: RiskLevel };
export type Risk = { peak: Peak; why?: undefined } | { peak?: undefined; why: Unknown };

/**
 * The highest risk of the coming days. A quiet week counts as "low" only when every day of it is
 * known: a gap in the weather could hide the one day that matters.
 */
export function readRisk(outlook: Outlook, basic: boolean): Risk {
  if (basic) return { why: "basic" };
  if (outlook.reason) return { why: outlook.reason };
  if (outlook.old) return { why: "old" };
  let peak: Peak | undefined;
  for (const { pest, days } of outlook.pests)
    for (const day of days)
      if (day.level && (!peak || day.score! > peak.day.score!)) peak = { pest, day, level: day.level };
  const gap = outlook.pests.some(({ days }) => days.some((day) => day.missing === "no_weather"));
  if (peak && !(gap && peak.level === "low")) return { peak };
  if (gap) return { why: "no_weather" };
  return { why: outlook.pests.length ? "not_sown" : "not_ready" };
}

type Place = { id: string; districtId: string };

/** The outlook of each field and what it means. `risk` is undefined while loading or after an error. */
export function useFieldRisks(fields: Place[]) {
  const call = useSignedApi();
  const { list, error } = useDistricts();
  const queries = useQueries({
    queries: fields.map(({ id }) =>
      queryOptions({
        queryKey: ["fields", "outlook", id],
        queryFn: () => call<Outlook>(`/v1/fields/${id}/outlook`),
        // The worker makes the first values within minutes.
        refetchInterval: (now) => (now.state.data?.reason === "not_ready" ? 60_000 : false),
      }),
    ),
  });
  return queries.map((query, index) => {
    // Basic districts have weather and satellite images, but no pest risk yet.
    const basic = list.find(({ id }) => id === fields[index].districtId)?.supportLevel === "basic";
    const ready = (list.length > 0 || error) && query.data;
    return {
      outlook: query.data,
      risk: ready ? readRisk(ready, basic) : undefined,
      error: query.error,
      retry: () => void query.refetch(),
    };
  });
}

export const useFieldRisk = (field: Place) => useFieldRisks([field])[0];
