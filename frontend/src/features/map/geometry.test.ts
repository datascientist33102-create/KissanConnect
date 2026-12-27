import { acresOf, boundsOf, readCorner, type Corner } from "./geometry";

const square: Corner[] = [
  [73.1, 30.66],
  [73.102, 30.66],
  [73.102, 30.662],
  [73.1, 30.662],
];

test("area agrees with the server for the same field", () => {
  // backend/tests/test_fields.py measures this square at 10.5 acres.
  expect(acresOf(square)).toBeCloseTo(10.5, 1);
  expect(acresOf([...square].reverse())).toBeCloseTo(10.5, 1);
  expect(acresOf(square.slice(0, 2))).toBe(0);
});

test("bounds cover every corner", () => {
  expect(boundsOf(square)).toEqual([
    [73.1, 30.66],
    [73.102, 30.662],
  ]);
});

test.each([
  ["30.66", "73.10", [73.1, 30.66]],
  [" 30.66° ", "73.1", [73.1, 30.66]],
  ["30.6612, 73.1034", "", [73.1034, 30.6612]],
  ["۳۰٫۶۶", "۷۳٫۱۰", [73.1, 30.66]],
  ["73.10", "30.66", null], // the wrong way round
  ["28.61", "77.95", null], // India
  ["30.66", "", null],
  ["", "", null],
  ["north", "73.1", null],
])("typed coordinates %s and %s give %s", (latitude, longitude, corner) => {
  expect(readCorner(latitude, longitude)).toEqual(corner);
});
