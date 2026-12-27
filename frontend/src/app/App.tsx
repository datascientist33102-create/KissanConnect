import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Route, Routes } from "react-router-dom";
import { ApiError } from "../lib/api";
import { AuthProvider } from "./auth";
import Layout from "./Layout";
import RequireAuth from "./RequireAuth";
import { pages } from "./routes";

const queryClient = new QueryClient({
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
  const name = t(`titles.${title}`);
  useEffect(() => {
    document.title = title === "home" ? `${t("brand")} | ${name}` : `${name} | ${t("brand")}`;
  }, [name, t, title]);
  return <Component />;
}

export default function App() {
  const route = (page: (typeof pages)[number]) => {
    const element = <Titled title={page.title} component={page.component} />;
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
            <Route element={<RequireAuth />}>
              {pages.filter((page) => page.signedIn).map(route)}
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </QueryClientProvider>
  );
}
