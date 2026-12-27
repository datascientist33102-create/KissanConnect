import { estimateProfit } from "./estimate";

test("matches the original app's test case", () => {
  const result = estimateProfit({
    acres: 2,
    yieldPerAcre: 3,
    pricePerUnit: 100,
    costsPerAcre: { seed: 10, fertilizer: 5, labor: 15, water: 0, transport: 20 },
  });
  expect(result).toEqual({ revenue: 600, expenses: 100, net: 500, costPerAcre: 50 });
});

test("a loss is negative and missing costs count as zero", () => {
  const input = { acres: 1, yieldPerAcre: 1, pricePerUnit: 100, costsPerAcre: { seed: 500 } };
  expect(estimateProfit(input)?.net).toBe(-400);
});

test.each([
  { acres: 0 },
  { acres: -1 },
  { yieldPerAcre: Number.NaN },
  { pricePerUnit: -5 },
  { costsPerAcre: { seed: -1 } },
])("rejects impossible input %o", (bad) => {
  const good = { acres: 1, yieldPerAcre: 1, pricePerUnit: 1, costsPerAcre: {} };
  expect(estimateProfit({ ...good, ...bad })).toBeNull();
});
