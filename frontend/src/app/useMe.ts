import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import type { Language } from "../lib/i18n";
import { useAuth } from "./auth";

export type Profile = {
  fullName: string | null;
  district: string | null;
  village: string | null;
  primaryCrop: string | null;
  landAcres: number | null;
  /** Only the owner ever gets it. */
  farmLocation: { lat: number; lon: number } | null;
};
export type Me = {
  id: string;
  email: string | null;
  phone: string | null;
  language: Language;
  role: "farmer" | "reviewer" | "admin";
  profile: Profile;
};
export type MeChanges = Partial<Profile & { phone: string | null; language: Language }>;

export function useMe() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["me", user?.uid],
    enabled: Boolean(user),
    queryFn: async () => api<Me>("/v1/me", { token: await user!.getIdToken() }),
  });
}

export function useUpdateMe() {
  const { user } = useAuth();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (changes: MeChanges) =>
      api<Me>("/v1/me", { method: "PATCH", token: await user!.getIdToken(), body: changes }),
    onSuccess: (me) => client.setQueryData(["me", user?.uid], me),
  });
}
