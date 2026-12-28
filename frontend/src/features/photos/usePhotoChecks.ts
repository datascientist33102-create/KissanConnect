import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../app/auth";
import { useSignedApi } from "../../app/useSignedApi";
import { apiPicture } from "../../lib/api";
import { shrinkPhoto } from "../pests/photo";
import type { Text } from "../pests/usePests";

export type PhotoCheck = {
  id: string;
  fieldId: string | null;
  crop: string;
  words: string | null;
  /** The language of `visible` and `nextChecks`. */
  language: "en" | "ur";
  createdAt: string;
  usable: boolean;
  /** Empty when the words of the AI were not safe to show. */
  visible: string | null;
  causes: { id: string; likelihood: "low" | "medium"; name: Text | null }[];
  nextChecks: string[];
  betterPhoto: string[];
};
type Checks = { available: boolean; dailyLimit: number; usedToday: number; checks: PhotoCheck[] };
type NewCheck = { photo: File; crop: string; fieldId: string; words: string; language: string };

export function usePhotoChecks() {
  const { user } = useAuth();
  const call = useSignedApi();
  return useQuery({
    queryKey: ["photo-checks", user?.uid],
    enabled: Boolean(user),
    queryFn: () => call<Checks>("/v1/photo-checks"),
  });
}

/** Send a photo to the AI. It is made small first, which also saves the farmer's data. */
export function useCheckPhoto() {
  const call = useSignedApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ photo, ...values }: NewCheck) => {
      const form = new FormData();
      for (const [name, value] of Object.entries(values)) if (value) form.set(name, value);
      form.set("photo", await shrinkPhoto(photo), "photo.jpg");
      return call<PhotoCheck>("/v1/photo-checks", { method: "POST", body: form });
    },
    // Also after a fault: an answer can be ready although the connection was lost.
    onSettled: () => client.invalidateQueries({ queryKey: ["photo-checks"] }),
  });
}

export function useDeleteCheck() {
  const call = useSignedApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => call(`/v1/photo-checks/${id}`, { method: "DELETE" }),
    onSettled: () => client.invalidateQueries({ queryKey: ["photo-checks"] }),
  });
}

export function useCheckedPicture(id: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["checked-picture", id],
    gcTime: 0,
    queryFn: async () => apiPicture(`/api/v1/photo-checks/${id}/photo`, await user?.getIdToken()),
  });
}
