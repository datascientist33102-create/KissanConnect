import type { Outline } from "../pests/usePests";

export const MAP_WIDTH = 780;
export type Shape = { id: string; geometry: Outline | null };

const polygons = (outline: Outline) =>
  outline.type === "Polygon" ? [outline.coordinates] : outline.coordinates;

/** SVG paths for districts: a flat map with corrected east-west scale. It draws only what it gets. */
export function drawDistricts(shapes: Shape[]) {
  const shaped = shapes.flatMap(({ id, geometry }) => (geometry ? [{ id, polygons: polygons(geometry) }] : []));
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const item of shaped)
    for (const [lon, lat] of item.polygons.flat(2)) {
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
  if (!(east > west)) return { height: 0, paths: [] };
  const squeeze = Math.cos((((north + south) / 2) * Math.PI) / 180);
  const scale = MAP_WIDTH / ((east - west) * squeeze);
  const place = ([lon, lat]: [number, number]) =>
    `${((lon - west) * squeeze * scale).toFixed(1)} ${((north - lat) * scale).toFixed(1)}`;
  return {
    height: Math.ceil((north - south) * scale),
    paths: shaped.map((item) => ({
      id: item.id,
      d: item.polygons
        .flat()
        .map((ring) => `M${ring.map(place).join("L")}Z`)
        .join(""),
    })),
  };
}
