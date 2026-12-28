import { useQuery } from "@tanstack/react-query";
import { useSignedApi } from "../../app/useSignedApi";

export type RadarPass = { date: string; vv: number; vh: number };
export type RadarOrbit = {
  direction: "ascending" | "descending";
  relativeOrbit: number;
  changeDb: number | null;
  passes: RadarPass[];
};
export type Radar = {
  state: "rising" | "falling" | "steady" | "unclear" | "not_enough_passes";
  reason:
    | "compared"
    | "orbits_disagree"
    | "too_few_passes"
    | "no_recent_pass"
    | "no_passes"
    | "not_checked_yet"
    | "field_too_small";
  comparedFrom: string | null;
  comparedTo: string | null;
  lastRadarDate: string | null;
  lastClearDate: string | null;
  /** No clear image from the last ten days: radar is then the newest view of the field. */
  noClearImage: boolean;
  orbits: RadarOrbit[];
  source: { name: string; url: string };
  credit: string;
};

export function useRadar(fieldId: string) {
  const call = useSignedApi();
  return useQuery({
    queryKey: ["fields", "radar", fieldId],
    queryFn: () => call<Radar>(`/v1/fields/${fieldId}/radar`),
    refetchInterval: (query) => (query.state.data?.reason === "not_checked_yet" ? 30_000 : false),
  });
}
