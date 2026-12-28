import { lazy } from "react";
import { loadWords } from "../../lib/i18n";

/** The part arrives with its words, so a page that may show it stays small. */
export const LiveWatch = lazy(async () => {
  const [part] = await Promise.all([import("./LiveWatch"), loadWords("satellite")]);
  return part;
});
