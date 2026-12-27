import { acresOf, boundsOf, type Corner } from "./geometry";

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
