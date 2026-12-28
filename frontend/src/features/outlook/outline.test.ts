import { drawDistricts, MAP_WIDTH, towards, type Path, type Shape } from "./outline";

const square: Shape = {
  id: "a",
  geometry: { type: "Polygon", coordinates: [[[70, 30], [72, 30], [72, 32], [70, 32], [70, 30]]] },
};

test("north is up, east is right and distances keep their proportions", () => {
  const { height, paths } = drawDistricts([square]);
  expect(paths[0].d.startsWith("M0.0 ")).toBe(true);
  expect(paths[0].d).toContain(`L${MAP_WIDTH.toFixed(1)} 0.0L0.0 0.0`);
  // Two degrees north-south are longer than two degrees east-west at 31 degrees north.
  expect(height / MAP_WIDTH).toBeCloseTo(1 / Math.cos((31 * Math.PI) / 180), 1);
});

test("districts without an outline are left out, and islands stay with their district", () => {
  expect(drawDistricts([{ id: "a", geometry: null }])).toEqual({ height: 0, paths: [] });
  const islands: Shape = {
    id: "b",
    geometry: { type: "MultiPolygon", coordinates: [[[[70, 30], [71, 30], [70, 31]]], [[[72, 32], [73, 32], [72, 33]]]] },
  };
  expect(drawDistricts([islands]).paths[0].d.match(/M/g)).toHaveLength(2);
});

test("an arrow key goes to the nearest district on that side, or stays at the edge", () => {
  const at = (id: string, x: number, y: number): Path => ({ id, d: "", centre: [x, y] });
  const [here, east, farEast, south] = [at("here", 0, 0), at("east", 10, 2), at("far", 30, 0), at("south", 9, 20)];
  const all = [here, farEast, east, south];
  expect(towards(all, here, [1, 0])).toBe(east);
  expect(towards(all, here, [-1, 0])).toBe(here);
  expect(towards(all, south, [0, -1])).toBe(east);
});

test("the middle of a district is that of its largest part", () => {
  const { paths } = drawDistricts([square]);
  expect(paths[0].centre[0]).toBeCloseTo(MAP_WIDTH / 2);
});
