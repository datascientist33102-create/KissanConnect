import type { DistrictRisk, Outline } from "./usePests";

export const MAP_WIDTH = 400;

const polygons = (outline: Outline) =>
  outline.type === "Polygon" ? [outline.coordinates] : outline.coordinates;

/** SVG paths for districts. Punjab is small enough for a flat map with corrected east-west scale. */
export function drawDistricts(features: DistrictRisk[]) {
  const shaped = features.filter((item) => item.geometry);
  const points = shaped.flatMap((item) => polygons(item.geometry!).flat(2));
  if (!points.length) return { height: 0, paths: [] };
  const lons = points.map(([lon]) => lon);
  const lats = points.map(([, lat]) => lat);
  const west = Math.min(...lons);
  const north = Math.max(...lats);
  const south = Math.min(...lats);
  const squeeze = Math.cos((((north + south) / 2) * Math.PI) / 180);
  const scale = MAP_WIDTH / ((Math.max(...lons) - west) * squeeze);
  const place = ([lon, lat]: [number, number]) =>
    `${((lon - west) * squeeze * scale).toFixed(1)} ${((north - lat) * scale).toFixed(1)}`;
  return {
    height: Math.ceil((north - south) * scale),
    paths: shaped.map((item) => ({
      item,
      d: polygons(item.geometry!)
        .flat()
        .map((ring) => `M${ring.map(place).join("L")}Z`)
        .join(""),
    })),
  };
}
