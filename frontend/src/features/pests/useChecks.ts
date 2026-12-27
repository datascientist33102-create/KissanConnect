import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSignedApi } from "../../app/useSignedApi";

export type Check = { id: number; pest: string; date: string; found: boolean; alertId: string | null; note: string | null };
type Answer = { pest: string; found: boolean; alertId?: string; note?: string };

/** Under the alerts, because an answer to an alert is a check too: when one changes, both reload. */
const keyOf = (field: string) => ["alerts", "list", "checks", field];

export function useChecks(field: string) {
  const call = useSignedApi();
  return useQuery({
    queryKey: keyOf(field),
    queryFn: async () => (await call<{ checks: Check[] }>(`/v1/fields/${field}/checks`)).checks,
  });
}

export function useSaveCheck(field: string) {
  const call = useSignedApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (answer: Answer) => call<Check>(`/v1/fields/${field}/checks`, { method: "POST", body: answer }),
    onSuccess: (saved) => {
      client.setQueryData<Check[]>(keyOf(field), (last = []) => [saved, ...last.filter(({ id }) => id !== saved.id)]);
      return client.invalidateQueries({ queryKey: ["alerts", "list"] });
    },
  });
}
