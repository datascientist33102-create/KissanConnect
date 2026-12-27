import type { ForecastDay } from "../../lib/district";

export type Hint = { key: "frost" | "heat" | "rain" | "wind" | "dry" | "none" | "missing"; day?: string; value?: number };

type Reading = Exclude<keyof ForecastDay, "date" | "code">;

/** Plain reminders from fixed thresholds. They describe the forecast; they are not a diagnosis. */
export function farmHints(days: ForecastDay[]): Hint[] {
  const worst = (field: Reading, sign: 1 | -1) =>
    days
      .filter((day) => day[field] !== null)
      .sort((a, b) => sign * (b[field]! - a[field]!))[0];
  const hints: Hint[] = [];
  const add = (key: Hint["key"], field: Reading, sign: 1 | -1, limit: number) => {
    const day = worst(field, sign);
    if (day && sign * (day[field]! - limit) >= 0) hints.push({ key, day: day.date, value: day[field]! });
  };
  add("frost", "minC", -1, 3);
  add("heat", "maxC", 1, 40);
  add("rain", "rainMm", 1, 10);
  add("wind", "windKmh", 1, 40);
  const rain = days.map((day) => day.rainMm);
  // Claim a dry week only when every day has a rain figure.
  if (days.length > 0 && rain.every((value) => value !== null && value < 1)) hints.push({ key: "dry" });
  // Nothing to say is only good news when no figure is missing.
  if (days.length > 0 && hints.length === 0) {
    const complete = days.every((day) => [day.minC, day.maxC, day.rainMm, day.windKmh].every((value) => value !== null));
    hints.push({ key: complete ? "none" : "missing" });
  }
  return hints;
}
