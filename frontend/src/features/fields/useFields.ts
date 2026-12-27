import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../app/auth";
import { useSignedApi } from "../../app/useSignedApi";
import type { Corner } from "../map/geometry";
import type { CostKey } from "../calculator/estimate";

export const CROPS = ["wheat", "cotton", "rice", "maize", "sugarcane", "potato", "other"] as const;
export type SavedEstimate = {
  acres: number;
  unit: "maund" | "kg";
  yieldPerAcre: number;
  pricePerUnit: number;
  costsPerAcre: Partial<Record<CostKey, number>>;
};
export const IRRIGATION = ["canal", "tubewell", "canal_and_tubewell", "rainfed", "drip", "other"] as const;
export type Season = {
  id: number;
  crop: string;
  sowingDate: string | null;
  endedOn: string | null;
  estimate: SavedEstimate | null;
  variety?: string | null;
  irrigation?: (typeof IRRIGATION)[number] | null;
};
export type Field = {
  id: string;
  name: string;
  notes: string | null;
  boundary: { type: "Polygon"; coordinates: Corner[][] };
  acres: number;
  districtId: string;
  seasons: Season[];
};

export const cornersOf = (field: Field) => field.boundary.coordinates[0].slice(0, -1);
export const currentSeason = (field: Field) => field.seasons.find((season) => !season.endedOn)!;

/** Whole days since sowing in Pakistan, or null before sowing or without a date. */
export function cropAge(sowingDate: string | null, now = new Date()): number | null {
  if (!sowingDate) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(now);
  const days = Math.round((Date.parse(today) - Date.parse(sowingDate)) / 86_400_000);
  return days >= 0 ? days : null;
}

export function useFields() {
  const { user } = useAuth();
  const call = useSignedApi();
  return useQuery({
    queryKey: ["fields", user?.uid],
    enabled: Boolean(user),
    queryFn: async () => (await call<{ fields: Field[] }>("/v1/fields")).fields,
  });
}

type Change = { path: string; method: string; body?: unknown };

/** Any change to fields. The list is loaded again afterwards. */
export function useChangeField() {
  const call = useSignedApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, ...options }: Change) => call<Field | undefined>(`/v1/fields${path}`, options),
    // The page of a deleted field must not ask for it again: it would turn into "not found"
    // before it can go back to the list.
    onSuccess: (_, { method }) =>
      client.invalidateQueries({
        queryKey: ["fields"],
        refetchType: method === "DELETE" ? "none" : "active",
      }),
  });
}
