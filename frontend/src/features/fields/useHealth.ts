import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useAuth } from "../../app/auth";
import { useSignedApi } from "../../app/useSignedApi";
import { apiPicture } from "../../lib/api";

export type Badge = "good" | "watch" | "stress" | "unknown";
export type Reason =
  | "within_normal"
  | "below_normal"
  | "far_below_normal"
  | "falling"
  | "no_recent_image"
  | "no_comparison";
export type Observation = {
  date: string;
  clearPercent: number;
  sceneCloudPercent: number;
  ndvi: number | null;
  ndre: number | null;
  ndmi: number | null;
};
export type Health = {
  badge: Badge;
  reasons: Reason[];
  checkedUntil: string | null;
  lastClearDate: string | null;
  change10d: number | null;
  zHistory: number | null;
  zPeers: number | null;
  percentVsNormal: number | null;
  observations: Observation[];
  curve: { date: string; ndvi: number | null }[];
  normalBand: { date: string; low: number; middle: number; high: number }[];
  credit: string;
};
export type Picture = {
  id: string;
  date: string;
  kind: "rgb" | "ndvi";
  sceneCloudPercent: number;
  url: string;
};

/** While the first images are still being fetched, look again every half minute. */
const untilChecked = (checked: boolean) => (checked ? false : 30_000);

export function useHealth(fieldId: string) {
  const call = useSignedApi();
  return useQuery({
    queryKey: ["fields", "health", fieldId],
    queryFn: () => call<Health>(`/v1/fields/${fieldId}/health`),
    refetchInterval: (query) => untilChecked(query.state.data?.checkedUntil !== null),
  });
}

export function usePictures(fieldId: string, latest: string | null) {
  const call = useSignedApi();
  return useQuery({
    // `latest` makes the list load again when a newer image has arrived.
    queryKey: ["fields", "pictures", fieldId, latest],
    enabled: latest !== null,
    queryFn: async () =>
      (await call<{ pictures: Picture[] }>(`/v1/fields/${fieldId}/evidence`)).pictures,
  });
}

export function usePictureUrl(picture: Picture) {
  const { user } = useAuth();
  const [url, setUrl] = useState<string>();
  const file = useQuery({
    queryKey: ["fields", "picture", picture.id],
    staleTime: Infinity,
    queryFn: async () => apiPicture(picture.url, await user?.getIdToken()),
  });
  useEffect(() => {
    if (!file.data) return;
    const made = URL.createObjectURL(file.data);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file.data]);
  return { url, failed: file.isError };
}
