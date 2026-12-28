import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSignedApi } from "../../app/useSignedApi";
import { api } from "../../lib/api";

export type PushState = "unavailable" | "unsupported" | "blocked" | "off" | "on";
type Call = ReturnType<typeof useSignedApi>;

const supported = () =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function currentSubscription() {
  if (!supported()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

function send(call: Call, subscription: PushSubscription, language: string) {
  const { endpoint, keys } = subscription.toJSON();
  return call("/v1/push/subscription", { method: "PUT", body: { endpoint, keys, language } });
}

function keyBytes(key: string) {
  const text = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(text, (letter) => letter.charCodeAt(0));
}

/** On a shared phone the next person must not get this person's alerts. */
export async function stopPush(call: Call) {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await call("/v1/push/unsubscribe", {
    method: "POST",
    body: { endpoint: subscription.endpoint },
  }).catch(() => undefined);
  await subscription.unsubscribe();
}

/** The key for notifications, or null while the server cannot send any. */
export const usePushKey = () =>
  useQuery({
    queryKey: ["push-key"],
    staleTime: Infinity,
    queryFn: async () => (await api<{ publicKey: string | null }>("/v1/push/key")).publicKey,
  });

export function usePush() {
  const { i18n } = useTranslation();
  const language = i18n.language === "ur" ? "ur" : "en";
  const call = useSignedApi();
  const client = useQueryClient();
  const key = usePushKey();
  const state = useQuery({
    queryKey: ["push-state", language, key.data],
    enabled: key.isSuccess,
    queryFn: async (): Promise<PushState> => {
      if (!key.data) return "unavailable";
      if (!supported()) return "unsupported";
      if (Notification.permission === "denied") return "blocked";
      const subscription = await currentSubscription();
      if (!subscription) return "off";
      await send(call, subscription, language); // keeps the language of the messages current
      return "on";
    },
  });
  const change = useMutation({
    mutationFn: async (on: boolean) => {
      if (!on) return stopPush(call);
      if ((await Notification.requestPermission()) !== "granted") return;
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(key.data!),
      });
      await send(call, subscription, language).catch(async (error: unknown) => {
        await subscription.unsubscribe();
        throw error;
      });
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["push-state"] }),
  });
  return { state: state.data, change };
}
