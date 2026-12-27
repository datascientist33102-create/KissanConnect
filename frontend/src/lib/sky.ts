import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CircleHelp, Sun } from "lucide-react";

/** WMO weather codes grouped into what a farmer needs to tell apart. */
export function skyOf(code: number | null) {
  if (code === null) return { key: "unknown", Icon: CircleHelp };
  if (code <= 1) return { key: "clear", Icon: Sun };
  if (code <= 3) return { key: "cloud", Icon: Cloud };
  if (code === 45 || code === 48) return { key: "fog", Icon: CloudFog };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { key: "snow", Icon: CloudSnow };
  if (code >= 95) return { key: "storm", Icon: CloudLightning };
  if (code >= 51) return { key: "rain", Icon: CloudRain };
  return { key: "unknown", Icon: CircleHelp };
}
