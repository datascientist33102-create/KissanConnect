import { useTranslation } from "react-i18next";

/** Numbers and dates in the current language. Urdu keeps 0-9 digits, as is usual in Pakistan. */
export function useFormat() {
  const { i18n } = useTranslation();
  const locale = i18n.language === "ur" ? "ur-PK-u-nu-latn" : "en-PK";
  // A plain date such as 2026-12-27 is a calendar day, so read it at midday in Pakistan.
  const toDate = (value: string) => new Date(value.length === 10 ? `${value}T12:00:00+05:00` : value);
  const date = (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: "Asia/Karachi", ...options }).format(toDate(value));
  return {
    number: (value: number, digits = 0) =>
      new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value),
    rupees: (value: number, digits = 0) =>
      `${i18n.language === "ur" ? "روپے" : "Rs"} ${new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value)}`,
    weekday: (value: string) => date(value, { weekday: "long" }),
    day: (value: string) => date(value, { day: "numeric", month: "short" }),
    date: (value: string) => date(value, { dateStyle: "medium" }),
    dateTime: (value: string) => date(value, { dateStyle: "medium", timeStyle: "short" }),
  };
}
