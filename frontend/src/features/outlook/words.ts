import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import type { DistrictValue } from "./usePublicOutlook";

/** Days and measured values in words, for the sentences and charts of the forecast. */
export function useWords() {
  const { t, i18n } = useTranslation(["forecast", "common"]);
  const format = useFormat();
  // Inside an Urdu sentence a minus sign or unit would otherwise jump to the wrong side.
  const keep = (text: string) => (i18n.language === "ur" ? `\u2066${text}\u2069` : text);
  return {
    day: (date: string) => t("dayName", { weekday: format.weekday(date), day: format.day(date) }),
    degrees: (value: number) => keep(`${format.number(value, 1)} °C`),
    percent: (value: number) => keep(`${format.number(value)}%`),
    rain: (value: number) => t("mm", { value: format.number(value, 1) }),
    /** The level of a district, or why it has none. It is never read as "Low". */
    level: (item: Pick<DistrictValue, "level" | "reason"> | undefined) =>
      item?.level ? t(`common:levels.${item.level}`) : t(`none.${item?.reason ?? "not_ready"}`),
  };
}
