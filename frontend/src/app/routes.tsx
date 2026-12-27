import { lazy, type ComponentType } from "react";

type Page = { path: string; title: string; component: ComponentType; signedIn?: boolean };

/** One entry per page. `title` is a key in the "common" texts under `titles`. */
export const pages: Page[] = [
  { path: "/", title: "home", component: lazy(() => import("../pages/Home/Home")) },
  { path: "mandi", title: "mandi", component: lazy(() => import("../pages/Mandi/Mandi")) },
  { path: "weather", title: "weather", component: lazy(() => import("../pages/Weather/Weather")) },
  {
    path: "calculator",
    title: "calculator",
    component: lazy(() => import("../pages/Calculator/Calculator")),
  },
  { path: "advisor", title: "advisor", component: lazy(() => import("../pages/Advisor/Advisor")) },
  { path: "sign-in", title: "signIn", component: lazy(() => import("../pages/SignIn/SignIn")) },
  {
    path: "account",
    title: "account",
    component: lazy(() => import("../pages/Account/Account")),
    signedIn: true,
  },
  { path: "schemes", title: "schemes", component: lazy(() => import("../pages/Schemes/Schemes")) },
  {
    path: "community",
    title: "community",
    component: lazy(() => import("../pages/Community/Community")),
  },
  { path: "about", title: "about", component: lazy(() => import("../pages/About/About")) },
  { path: "contact", title: "contact", component: lazy(() => import("../pages/Contact/Contact")) },
  { path: "privacy", title: "privacy", component: lazy(() => import("../pages/Privacy/Privacy")) },
  { path: "terms", title: "terms", component: lazy(() => import("../pages/Terms/Terms")) },
  { path: "*", title: "notFound", component: lazy(() => import("../pages/NotFound/NotFound")) },
];
