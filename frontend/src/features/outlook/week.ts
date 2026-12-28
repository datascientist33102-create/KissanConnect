import type { OutlookDay, PestOutlook } from "../pests/useOutlook";

/** The days of one pest that have a value, the highest of them, and how many have none. */
export function weekOf(days: OutlookDay[]) {
  const known = days.filter((day) => day.score !== null);
  const highest = known.length ? known.reduce((best, day) => (day.score! > best.score! ? day : best)) : undefined;
  return { known, highest, gaps: days.length - known.length };
}

/** The highest day of all pests. `gaps` counts days without a value: they could hide a higher one. */
export function peakOf(pests: PestOutlook[]) {
  let peak: { item: PestOutlook; day: OutlookDay } | undefined;
  let gaps = 0;
  for (const item of pests) {
    const week = weekOf(item.days);
    gaps += week.gaps;
    if (week.highest && (!peak || week.highest.score! > peak.day.score!)) peak = { item, day: week.highest };
  }
  return { peak, gaps };
}
