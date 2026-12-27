import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../app/auth";
import { useSignedApi } from "../../app/useSignedApi";
import type { Level } from "../../components/ui";

export type Answer = "helpful" | "not_accurate" | "found_pest";
export type Alert = {
  id: string;
  field: { id: string; name: string };
  category: string;
  subject: string;
  level: Level;
  createdAt: string;
  read: boolean;
  text: { title: string; body: string; steps: string[]; confidence: string; disclaimer: string; byModel: boolean };
  feedback: Answer | null;
};

/** Alerts about a pest or disease, which a farmer can find in the field. */
export const PEST_CATEGORIES = ["pest_forecast", "disease_forecast", "nearby_outbreak"];

const CHECK_EVERY = 5 * 60_000;

export function useAlerts() {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const call = useSignedApi();
  const language = i18n.language === "ur" ? "ur" : "en";
  return useQuery({
    queryKey: ["alerts", "list", user?.uid, language],
    enabled: Boolean(user),
    queryFn: async () => (await call<{ alerts: Alert[] }>(`/v1/alerts?language=${language}`)).alerts,
  });
}

export function useUnread(): number {
  const { user } = useAuth();
  const call = useSignedApi();
  const query = useQuery({
    queryKey: ["alerts", "unread", user?.uid],
    enabled: Boolean(user),
    refetchInterval: CHECK_EVERY,
    queryFn: async () => (await call<{ unread: number }>("/v1/alerts/unread")).unread,
  });
  return user ? (query.data ?? 0) : 0;
}

export function useMarkRead() {
  const call = useSignedApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => call("/v1/alerts/read", { method: "POST" }),
    // Only the number in the menu changes; the list keeps showing what was new.
    onSuccess: () => {
      client.setQueriesData({ queryKey: ["alerts", "unread"] }, 0);
      return client.invalidateQueries({ queryKey: ["alerts", "unread"] });
    },
  });
}

export function useFeedback() {
  const call = useSignedApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, answer }: { id: string; answer: Answer }) =>
      call(`/v1/alerts/${id}/feedback`, { method: "POST", body: { answer } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["alerts", "list"] }),
  });
}
