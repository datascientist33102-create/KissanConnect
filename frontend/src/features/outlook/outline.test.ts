import { drawDistricts, MAP_WIDTH, type Shape } from "./outline";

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
