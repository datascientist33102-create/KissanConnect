/// <reference lib="webworker" />
// The service worker: opens the app without a connection, keeps the last public information
// and shows notifications. Private data (fields, alerts, chats) is never stored here, because
// phones are shared.
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare const self: ServiceWorkerGlobalScope;

const PUBLIC_DATA = /^\/api\/v1\/(weather|districts|mandi|schemes|outlook|official-alerts|pest\/(catalog|risk-map))(\/|$)/;
const DATA_CACHE = "public-data-1";
const MAX_SAVED = 60;
const SLOW_AFTER = 8000;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL("/index.html"), { denylist: [/^\/api\//] }));

async function save(cache: Cache, request: Request, response: Response) {
  const headers = new Headers(response.headers);
  headers.set("X-Saved-At", new Date().toISOString());
  await cache.put(request, new Response(await response.blob(), { status: 200, headers }));
  const saved = await cache.keys();
  await Promise.all(saved.slice(0, Math.max(0, saved.length - MAX_SAVED)).map((key) => cache.delete(key)));
}

/** New information if the network answers in time, otherwise the saved copy, marked with its time. */
async function newestOrSaved(request: Request, wait: (work: Promise<unknown>) => void): Promise<Response> {
  const cache = await caches.open(DATA_CACHE);
  const saved = await cache.match(request);
  const live = fetch(request).then((response) => {
    if (response.ok) wait(save(cache, request, response.clone()));
    return response;
  });
  if (!saved) return live;
  live.catch(() => undefined);
  const slow = new Promise<Response>((done) => setTimeout(() => done(saved), SLOW_AFTER));
  try {
    const first = await Promise.race([live, slow]);
    return first.status >= 500 ? saved : first;
  } catch {
    return saved;
  }
}

registerRoute(
  ({ url, sameOrigin, request }) =>
    sameOrigin && PUBLIC_DATA.test(url.pathname) && !request.headers.has("Authorization"),
  ({ request, event }) => newestOrSaved(request, (work) => event.waitUntil(work)),
);

self.addEventListener("message", (event) => {
  if (event.data === "update") void self.skipWaiting();
});

type Message = { title: string; body: string; language: "en" | "ur"; url: string };

self.addEventListener("push", (event) => {
  if (!event.data) return;
  const { title, body, language, url } = event.data.json() as Message;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      lang: language,
      dir: language === "ur" ? "rtl" : "ltr",
      icon: "/icon-192.png",
      tag: "alerts",
      data: url,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(String(event.notification.data), self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then(async ([open]) => {
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      return open.navigate(url);
    }),
  );
});
