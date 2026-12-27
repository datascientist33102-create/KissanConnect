/** WMO weather codes grouped into what a farmer needs to tell apart. */
export function skyOf(code: number | null) {
  if (code === null) return "unknown";
  if (code <= 1) return "clear";
  if (code <= 3) return "cloud";
  if (code === 45 || code === 48) return "fog";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  if (code >= 51) return "rain";
  return "unknown";
}
