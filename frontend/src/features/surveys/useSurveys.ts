import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../app/auth";
import { useSignedApi } from "../../app/useSignedApi";
import type { Badge, Reason } from "../fields/useHealth";
import type { RiskLevel, Outlook } from "../pests/useOutlook";

export type SurveyStatus = "received" | "planned" | "done" | "not_possible";
export type Survey = {
  id: string;
  fieldId: string;
  fieldName: string;
  kind: "space" | "visit";
  status: SurveyStatus;
  reason: string | null;
  worry: string | null;
  createdAt: string;
  updatedAt: string;
};
export type Step = {
  code: "check_pest" | "look_next_visit" | "call_extension_officer" | "walk_field" | "add_sowing_date" | "keep_watching";
  pest?: string;
  date?: string;
  level?: RiskLevel;
};
type Spread = { p10: number | null; p90: number | null };
export type WeakArea = { direction: string; sharePercent: number; ndvi: number; belowMiddle: number };
export type WeakAreasFacts =
  | { available: true; spread: Spread; middle: number; areas: WeakArea[] }
  | { available: false; reason: "no_pixel_map" | "too_few_dots"; spread: Spread };
export type Report = {
  madeAt: string;
  madeOn: string;
  field: { name: string; acres: number; districtId: string; crop: string; sowingDate: string | null; cropAge: number | null };
  image: {
    date: string;
    ageDays: number;
    sceneCloudPercent: number;
    clearPercent: number;
    pictures: ("rgb" | "ndvi")[];
    credit: string;
  };
  growth: {
    badge: Badge;
    reasons: Reason[];
    ndvi: number;
    change10d: number | null;
    trend: "rising" | "steady" | "falling" | "unknown";
    percentVsNormal: number | null;
    observations: { date: string; ndvi: number }[];
  };
  weakAreas: WeakAreasFacts;
  pestRisk: Omit<Outlook, "levels"> & { madeOn: string | null };
  nextSteps: Step[];
};

export const isOpen = ({ status }: Pick<Survey, "status">) => status === "received" || status === "planned";
/** The worker looks at these within minutes. A wait for a clear sky takes days. */
const isQuick = (survey: Survey) => isOpen(survey) && survey.reason !== "waiting_clear_image";

export function useSurveys() {
  const { user } = useAuth();
  const call = useSignedApi();
  return useQuery({
    queryKey: ["surveys", user?.uid],
    enabled: Boolean(user),
    queryFn: async () => (await call<{ surveys: Survey[] }>("/v1/surveys")).surveys,
    refetchInterval: (query) => (query.state.data?.some(isQuick) ? 60_000 : false),
  });
}

export function useSurvey(id: string) {
  const { user } = useAuth();
  const call = useSignedApi();
  return useQuery({
    queryKey: ["surveys", user?.uid, id],
    queryFn: () => call<Survey & { report: Report | null }>(`/v1/surveys/${encodeURIComponent(id)}`),
    // A finished report never changes.
    staleTime: (query) => (query.state.data?.report ? Infinity : 0),
  });
}

type Change = { ask: string; worry?: string } | { cancel: string };

/** Ask for a survey from space, or cancel one. The list is loaded again even after a refusal. */
export function useChangeSurvey() {
  const call = useSignedApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: Change) =>
      "cancel" in change
        ? call(`/v1/surveys/${change.cancel}`, { method: "DELETE" })
        : call(`/v1/fields/${change.ask}/surveys`, {
            method: "POST",
            body: { kind: "space", ...(change.worry && { worry: change.worry }) },
          }),
    onSettled: () => client.invalidateQueries({ queryKey: ["surveys"] }),
  });
}
