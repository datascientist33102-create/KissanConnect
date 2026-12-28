import { useTranslation } from "react-i18next";
import type { useLocate } from "../lib/location";
import { Notice } from "./ui";

/** Below a location button: what is going on, or why there is no position and what to do now. */
export default function LocationHelp({ of, instead }: { of: Pick<ReturnType<typeof useLocate>, "busy" | "problem">; instead: string }) {
  const { t } = useTranslation("weather");
  if (of.busy) return <Notice>{t("location.trying")}</Notice>;
  if (!of.problem) return null;
  return (
    <Notice kind="warning">
      <p>{t(`location.${of.problem}`)}</p>
      <p>{instead}</p>
    </Notice>
  );
}
