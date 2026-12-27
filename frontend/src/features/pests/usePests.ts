import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { useSignedApi } from "../../app/useSignedApi";
import { api, apiPicture } from "../../lib/api";

export type Text = { en: string; ur: string };
export type Pest = { id: string; crop: string; kind: "pest" | "disease"; name: Text; signs: Text };
type Ring = [number, number][];
export type Outline =
  | { type: "Polygon"; coordinates: Ring[] }
  | { type: "MultiPolygon"; coordinates: Ring[][] };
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

export function usePestReports() {
  const call = useSignedApi();
  return useQuery({
    queryKey: ["pest-reports"],
    queryFn: async () => (await call<{ reports: PestReport[] }>("/v1/pest/reports")).reports,
  });
}

type ReportChange = { form: FormData } | { photo: FormData; of: string } | { remove: string };

/** Send a report, replace its photo when an expert asked for that, or delete it. */
export function useChangeReport() {
  const call = useSignedApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: ReportChange) => {
      if ("remove" in change) return call(`/v1/pest/reports/${change.remove}`, { method: "DELETE" });
      if ("of" in change) return call(`/v1/pest/reports/${change.of}/photo`, { method: "PUT", body: change.photo });
      return call("/v1/pest/reports", { method: "POST", body: change.form });
    },
    // Also after a refusal: the report may have changed since the list was loaded.
    onSettled: () => client.invalidateQueries({ queryKey: ["pest-reports"] }),
  });
}

/** The farmer's own photo. A new one has the same address, so it is never taken from memory. */
export function useReportPhoto(id: string, version: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["pest-reports", "photo", id, version],
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => apiPicture(`/api/v1/pest/reports/${id}/photo`, await user?.getIdToken()),
  });
}
