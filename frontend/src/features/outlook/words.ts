import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import type { DistrictValue } from "./usePublicOutlook";

export const todayHere = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());

/** Days and measured values in words, for the sentences and charts of the forecast. */
export function useWords() {
  const { t, i18n } = useTranslation(["forecast", "common", "alerts"]);
  const format = useFormat();
  // Inside an Urdu sentence a minus sign or unit would otherwise jump to the wrong side.
  const keep = (text: string) => (i18n.language === "ur" ? `\u2066${text}\u2069` : text);
  const day = (date: string) => t("dayName", { weekday: format.weekday(date), day: format.day(date) });
  const shortWeekday = new Intl.DateTimeFormat(i18n.language === "ur" ? "ur-PK" : "en-PK", {
    weekday: "short",
    timeZone: "Asia/Karachi",
  });
  return {
    day,
    /** "today" or "on Thursday, 31 Dec", for the middle of a sentence. */
    when: (date: string) => (date === todayHere() ? t("alerts:now.today") : t("alerts:now.on", { day: day(date) })),
    /** For a narrow button. */
    shortDay: (date: string) => (date === todayHere() ? t("today") : shortWeekday.format(new Date(`${date}T12:00:00+05:00`))),
    degrees: (value: number) => keep(`${format.number(value, 1)} °C`),
    percent: (value: number) => keep(`${format.number(value)}%`),
    rain: (value: number) => t("mm", { value: format.number(value, 1) }),
    /** The level of a district, or why it has none. It is never read as "Low". */
    level: (item: Pick<DistrictValue, "level" | "reason"> | undefined) =>
      item?.level ? t(`common:levels.${item.level}`) : t(`none.${item?.reason ?? "not_ready"}`),
  };
}
