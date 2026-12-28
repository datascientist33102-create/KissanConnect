import type { Outline } from "../pests/usePests";

export const MAP_WIDTH = 780;
export type Shape = { id: string; geometry: Outline | null };

const polygons = (outline: Outline) =>
  outline.type === "Polygon" ? [outline.coordinates] : outline.coordinates;

export type Path = { id: string; d: string; centre: [x: number, y: number] };

/** The middle of the largest part, where the name of the district stands. */
function middle(rings: [number, number][][]): [number, number] {
  let best = { size: -1, at: [0, 0] as [number, number] };
  for (const ring of rings) {
    const xs = ring.map(([x]) => x);
    const ys = ring.map(([, y]) => y);
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const size = (right - left) * (bottom - top);
    if (size > best.size) best = { size, at: [(left + right) / 2, (top + bottom) / 2] };
  }
  return best.at;
}

/** The nearest district in the direction of an arrow key. Far to the side counts double. */
export function towards(paths: Path[], from: Path, [right, down]: [number, number]): Path {
  let best = { path: from, far: Infinity };
  for (const path of paths) {
    const [x, y] = [path.centre[0] - from.centre[0], path.centre[1] - from.centre[1]];
    const ahead = x * right + y * down;
    if (ahead < 1) continue;
    const far = ahead + 2 * Math.abs(x * down + y * right);
    if (far < best.far) best = { path, far };
  }
  return best.path;
}

/** SVG paths for districts: a flat map with corrected east-west scale. It draws only what it gets. */
export function drawDistricts(shapes: Shape[]): { height: number; paths: Path[] } {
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
  const point = ([lon, lat]: [number, number]): [number, number] => [(lon - west) * squeeze * scale, (north - lat) * scale];
  const place = (at: [number, number]) =>
    point(at)
      .map((value) => value.toFixed(1))
      .join(" ");
  return {
    height: Math.ceil((north - south) * scale),
    paths: shaped.map((item) => ({
      id: item.id,
      centre: middle(item.polygons.map(([outer]) => outer.map(point))),
      d: item.polygons
        .flat()
        .map((ring) => `M${ring.map(place).join("L")}Z`)
        .join(""),
    })),
  };
}
