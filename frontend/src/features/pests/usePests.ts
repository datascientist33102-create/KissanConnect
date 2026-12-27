import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSignedApi } from "../../app/useSignedApi";
import type { Level } from "../../components/ui";
import { api } from "../../lib/api";

export type Text = { en: string; ur: string };
export type Pest = { id: string; crop: string; kind: "pest" | "disease"; name: Text; signs: Text };
type Ring = [number, number][];
export type Outline =
  | { type: "Polygon"; coordinates: Ring[] }
  | { type: "MultiPolygon"; coordinates: Ring[][] };
export type DistrictRisk = {
  id: string;
  geometry: Outline | null;
  properties: {
    name: Text;
    score: number;
    level: Level;
    favourableDays: number;
    weatherDays: number;
    officialReports: number;
  };
};
export type RiskMap = {
  pest: Pest;
  day: string | null;
  preview: boolean;
  source: { name: string; url: string };
  features: DistrictRisk[];
};
export type PestReport = {
  id: string;
  fieldId: string;
  symptoms: string;
  hasPhoto: boolean;
  createdAt: string;
  status: "pending" | "approved" | "rejected" | "needs_photo";
  confirmedPest: Text | null;
  /** The expert's words for the farmer. */
  reviewNote: string | null;
};

export function useLanguage(): "en" | "ur" {
  return useTranslation().i18n.language === "ur" ? "ur" : "en";
}

export function useCatalog() {
  return useQuery({
    queryKey: ["pests"],
    staleTime: Infinity,
    queryFn: () => api<{ preview: boolean; pests: Pest[] }>("/v1/pest/catalog"),
  });
}

export function useRiskMap(pest: string | undefined) {
  return useQuery({
    queryKey: ["risk-map", pest],
    enabled: Boolean(pest),
    queryFn: () => api<RiskMap>(`/v1/pest/risk-map?pest=${encodeURIComponent(pest!)}`),
  });
}

export function usePestReports() {
  const call = useSignedApi();
  return useQuery({
    queryKey: ["pest-reports"],
    queryFn: async () => (await call<{ reports: PestReport[] }>("/v1/pest/reports")).reports,
  });
}

export function useChangeReport() {
  const call = useSignedApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (change: { form: FormData; replaces?: string } | { remove: string }) => {
      const remove = (id: string) => call(`/v1/pest/reports/${id}`, { method: "DELETE" });
      if ("remove" in change) return remove(change.remove);
      await call("/v1/pest/reports", { method: "POST", body: change.form });
      // The new report is safe by now. If this fails, the old one stays and can be deleted by hand.
      if (change.replaces) await remove(change.replaces).catch(() => undefined);
      return undefined;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["pest-reports"] }),
  });
}
