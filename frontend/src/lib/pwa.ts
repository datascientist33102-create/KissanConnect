import { useSyncExternalStore } from "react";

/** What the bar at the top of the page has to say about the connection and the app version. */
type AppState = { online: boolean; savedAt: string | null; update: ServiceWorker | null };

let state: AppState = { online: navigator.onLine, savedAt: null, update: null };
const listeners = new Set<() => void>();

function change(next: Partial<AppState>) {
  if (Object.entries(next).every(([key, value]) => state[key as keyof AppState] === value)) return;
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export const useAppState = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );

/** The service worker marks an answer it had to take from its store with the time it was saved. */
export function noteAnswer(response: Response) {
  change({ savedAt: response.headers.get("X-Saved-At") });
}

window.addEventListener("online", () => change({ online: true, savedAt: null }));
window.addEventListener("offline", () => change({ online: false }));

/** A new version waits until the person agrees, so that nobody loses what they are typing. */
export async function startServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  // Saving the app for offline use must not slow down the page somebody is waiting for.
  if (document.readyState !== "complete")
    await new Promise((done) => window.addEventListener("load", done, { once: true }));
  const registration = await navigator.serviceWorker.register("/sw.js");
  const announce = () => {
    if (registration.waiting && navigator.serviceWorker.controller) change({ update: registration.waiting });
  };
  announce();
  registration.addEventListener("updatefound", () => {
    registration.installing?.addEventListener("statechange", announce);
  });
}

export function updateApp() {
  navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), {
    once: true,
  });
  state.update?.postMessage("update");
}
