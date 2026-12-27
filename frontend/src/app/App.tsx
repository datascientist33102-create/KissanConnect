import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useLayoutEffect } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ApiError } from "../lib/api";
import { AuthProvider } from "./auth";
import Layout from "./Layout";
import PausedGate, { isPaused } from "./PausedGate";
import RequireAuth from "./RequireAuth";
import { pages } from "./routes";

/** An account can be paused while its pages are open. Reading it again then shows the page that says so. */
function onError(error: Error, { queryKey }: { queryKey?: readonly unknown[] }) {
  if (isPaused(error) && queryKey?.[0] !== "me") void queryClient.invalidateQueries({ queryKey: ["me"] });
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError: (error) => onError(error, {}) }),
  defaultOptions: {
    queries: {
      // Ask even when offline: the service worker may have a saved copy.
      networkMode: "always",
      staleTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      // Retry only what may fix itself: a lost connection or a server fault.
      retry: (count, error) =>
        count < 1 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
    },
    mutations: { networkMode: "always" },
  },
});

function Titled({ title, component: Component }: Pick<(typeof pages)[number], "title" | "component">) {
  const { t } = useTranslation();
  const name = title && t(`titles.${title}`);
  // Together with the page itself, so the page never shows under the title of the last one.
  useLayoutEffect(() => {
    if (!name) return;
    document.title = title === "home" ? `${t("brand")} | ${name}` : `${name} | ${t("brand")}`;
  }, [name, t, title]);
  return <Component />;
}

/** Links in old bookmarks and notifications start with /my-farm. */
function OldFarmAddress() {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={pathname.replace(/^\/my-farm/, "/farm") + search + hash} replace />;
}

export default function App() {
  const route = (page: (typeof pages)[number]) => {
    const content = <Titled title={page.title} component={page.component} />;
    const element = page.signedIn || page.personal ? <PausedGate>{content}</PausedGate> : content;
    return page.path === "/" ? (
      <Route key="/" index element={element} />
    ) : (
      <Route key={page.path} path={page.path} element={element} />
    );
  };
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Routes>
          <Route element={<Layout />}>
            {pages.filter((page) => !page.signedIn).map(route)}
            <Route path="my-farm/*" element={<OldFarmAddress />} />
            <Route path="review" element={<Navigate to="/panel/expert/reports" replace />} />
            <Route element={<RequireAuth />}>
              {pages.filter((page) => page.signedIn).map(route)}
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </QueryClientProvider>
  );
}
