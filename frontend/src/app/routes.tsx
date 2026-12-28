import { lazy, type ComponentType } from "react";
import { matchPath } from "react-router-dom";
import { loadWords, type LaterWords } from "../lib/i18n";

type Load = () => Promise<{ default: ComponentType }>;
type Entry = {
  path: string;
  title?: string;
  load: Load;
  signedIn?: boolean;
  /** Open to everybody, but mostly about the account of somebody who is signed in. */
  personal?: boolean;
  words?: LaterWords;
};

/**
 * One entry per page. `title` is a key in the "common" texts under `titles`.
 * Panels have none: PanelShell names the open tab. `words` are texts that only this page uses.
 */
const entries: Entry[] = [
  { path: "/", title: "home", load: () => import("../pages/Home/Home") },
  { path: "mandi", title: "mandi", load: () => import("../pages/Mandi/Mandi") },
  { path: "weather", title: "weather", load: () => import("../pages/Weather/Weather") },
  {
    path: "calculator",
    title: "calculator",
    load: () => import("../pages/Calculator/Calculator"),
  },
  { path: "advisor", title: "advisor", personal: true, load: () => import("../pages/Advisor/Advisor") },
  { path: "photo", title: "photo", personal: true, words: "photo", load: () => import("../pages/Photo/Photo") },
  { path: "sign-in", title: "signIn", load: () => import("../pages/SignIn/SignIn") },
  {
    path: "farm",
    title: "myFarm",
    load: () => import("../pages/MyFarm/MyFarm"),
    signedIn: true,
  },
  {
    path: "farm/new",
    title: "fieldNew",
    load: () => import("../pages/FieldEdit/FieldEdit"),
    signedIn: true,
  },
  {
    path: "farm/:id",
    title: "fieldDetail",
    load: () => import("../pages/FieldDetail/FieldDetail"),
    signedIn: true,
  },
  {
    path: "farm/:id/edit",
    title: "fieldEdit",
    load: () => import("../pages/FieldEdit/FieldEdit"),
    signedIn: true,
  },
  {
    path: "account",
    title: "account",
    load: () => import("../pages/Account/Account"),
    signedIn: true,
  },
  { path: "alerts", title: "alerts", personal: true, load: () => import("../pages/Alerts/Alerts") },
  { path: "forecast", title: "forecast", words: "forecast", load: () => import("../pages/Forecast/Forecast") },
  { path: "accuracy", title: "accuracy", words: "accuracy", load: () => import("../pages/Accuracy/Accuracy") },
  { path: "cotton", title: "cotton", words: "cotton", load: () => import("../pages/Cotton/Cotton") },
  { path: "survey", title: "survey", personal: true, words: "survey", load: () => import("../pages/Survey/Survey") },
  { path: "panel", load: () => import("../components/panel/PanelHome"), signedIn: true },
  { path: "panel/farmer/:tab?", words: "farmer", load: () => import("../panels/farmer"), signedIn: true },
  { path: "panel/expert/:tab?", words: "expert", load: () => import("../panels/expert"), signedIn: true },
  { path: "panel/admin/:tab?", words: "admin", load: () => import("../panels/admin"), signedIn: true },
  { path: "schemes", title: "schemes", load: () => import("../pages/Schemes/Schemes") },
  {
    path: "community",
    title: "community",
    load: () => import("../pages/Community/Community"),
  },
  { path: "about", title: "about", load: () => import("../pages/About/About") },
  { path: "contact", title: "contact", load: () => import("../pages/Contact/Contact") },
  { path: "privacy", title: "privacy", load: () => import("../pages/Privacy/Privacy") },
  { path: "terms", title: "terms", load: () => import("../pages/Terms/Terms") },
  { path: "*", title: "notFound", load: () => import("../pages/NotFound/NotFound") },
];

const loadEntry = async ({ load, words }: Entry) => {
  const [page] = await Promise.all([load(), words && loadWords(words)]);
  return page;
};

export const pages = entries.map((entry) => ({ ...entry, component: lazy(() => loadEntry(entry)) }));

/** Start fetching the page behind an address at once, not only when React gets to it. */
export function preloadPage(address: string) {
  const entry = entries.find(({ path }) => matchPath(path, address));
  if (entry) void loadEntry(entry).catch(() => undefined); // React asks again and shows the error
}
