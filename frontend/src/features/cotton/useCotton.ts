import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSignedApi } from "../../app/useSignedApi";
import { api } from "../../lib/api";
import type { About } from "../outlook/usePublicOutlook";
import type { Text } from "../pests/usePests";

export type Part = "past" | "forecast" | "average";
export type Start = "sowing" | "january";
export type HeatDay = { date: string; heat: number; total: number; part: Part };
export type Generation = {
  number: number;
  heatLimit: number;
  state: "reached" | "expected" | "not_reached" | "unknown";
  date: string | null;
  part: Part | null;
  cropAge: number | null;
};
export type GuideValue = {
  id: string;
  label: Text;
  guide: Text;
  used: Text;
  why: Text;
  toSettle: Text;
  confirmed: boolean;
};
export type Limits = { mothsPerTrap: number; damagePercent: number; confirmed: boolean };
export type Heat = About & {
  countedFrom: Start;
  values: GuideValue[];
  now: {
    date: string;
    total: number;
    generation: number;
    next: { number: number; date: string } | null;
    seasonOver: boolean;
  } | null;
  generations: Generation[];
  days: HeatDay[];
  weather: { averageYears: number[]; filledDays: string[]; stoppedOn: string | null } | null;
  sowingDate: string | null;
};
export type DistrictHeat = Heat & {
  reason: "no_calendar" | "not_ready" | null;
  sowingBounds: { from: string; to: string };
  usualSowing: { date: string; source: { name: string; url: string }; status: "unchecked" | "checked" } | null;
  /** The numbers behind the value "warning_limits". Without them a visitor compares by eye. */
  limits?: Limits;
};
export type FieldHeat = Heat & {
  reason: "crop_not_covered" | "no_sowing_date" | "season_over" | "not_ready" | null;
};
export type HeatReason = NonNullable<DistrictHeat["reason"] | FieldHeat["reason"]>;

export type CountInput = {
  date: string;
  traps?: number;
  moths?: number;
  nights?: number;
  part?: "flowers" | "bolls";
  checked?: number;
  damaged?: number;
};
export type Count = {
  id: number;
  date: string;
  traps: number | null;
  moths: number | null;
  nights: number | null;
  part: "flowers" | "bolls" | null;
  checked: number | null;
  damaged: number | null;
  limitsReached: ("moths" | "damage")[];
};
export type Risk = { level: "alert" | null; basedOn: Count[] };
export type FieldCounts = { reason: "crop_not_covered" | null; limits: Limits; risk: Risk; counts: Count[] };

type Choice = { district: string; sowing?: string; start?: Start };

/** The curve of a district. The last one stays, dimmed, while another sowing date loads. */
export function useDistrictHeat({ district, sowing, start }: Choice, enabled: boolean) {
  const query = new URLSearchParams({ district, ...(sowing && { sowing }), ...(start && { start }) });
  return useQuery({
    queryKey: ["cotton", district, sowing, start],
    enabled,
    staleTime: 600_000, // the server keeps this answer for ten minutes too
    placeholderData: (last: DistrictHeat | undefined, before) => (before?.queryKey[1] === district ? last : undefined),
    queryFn: () => api<DistrictHeat>(`/v1/cotton/heat?${query}`),
  });
}

/** Below ["fields"], so that a new sowing date or a new count loads it again. */
export function useFieldHeat(fieldId: string | undefined, start?: Start) {
  const call = useSignedApi();
  return useQuery({
    queryKey: ["fields", "generations", fieldId, start],
    enabled: Boolean(fieldId),
    placeholderData: (last: FieldHeat | undefined, before) => (before?.queryKey[2] === fieldId ? last : undefined),
    queryFn: () => call<FieldHeat>(`/v1/fields/${fieldId}/generations${start ? `?start=${start}` : ""}`),
  });
}

export function useTrapCounts(fieldId: string | undefined) {
  const call = useSignedApi();
  return useQuery({
    queryKey: ["fields", "trap-counts", fieldId],
    enabled: Boolean(fieldId),
    queryFn: () => call<FieldCounts>(`/v1/fields/${fieldId}/trap-counts`),
  });
}

/** A count can change the level of the field and bring an alert, so both are loaded again. */
function useRefresh() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ["fields"] });
    void client.invalidateQueries({ queryKey: ["alerts"] });
  };
}

export function useSaveCount() {
  const call = useSignedApi();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ fieldId, body }: { fieldId: string; body: CountInput }) =>
      call<{ count: Count }>(`/v1/fields/${fieldId}/trap-counts`, { method: "POST", body }),
    onSuccess: refresh,
  });
}

export function useDeleteCount() {
  const call = useSignedApi();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ fieldId, countId }: { fieldId: string; countId: number }) =>
      call<undefined>(`/v1/fields/${fieldId}/trap-counts/${countId}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
}
