export const COST_KEYS = ["seed", "fertilizer", "labor", "water", "transport", "other"] as const;
export type CostKey = (typeof COST_KEYS)[number];

export type EstimateInput = {
  acres: number;
  yieldPerAcre: number;
  pricePerUnit: number;
  costsPerAcre: Partial<Record<CostKey, number>>;
};
export type Estimate = { revenue: number; expenses: number; net: number; costPerAcre: number };

/** Returns null when the inputs cannot give a meaningful estimate. */
export function estimateProfit(input: EstimateInput): Estimate | null {
  const { acres, yieldPerAcre, pricePerUnit } = input;
  const costs = COST_KEYS.map((key) => input.costsPerAcre[key] ?? 0);
  const all = [acres, yieldPerAcre, pricePerUnit, ...costs];
  if (all.some((value) => !Number.isFinite(value) || value < 0) || acres === 0) return null;
  const costPerAcre = costs.reduce((total, cost) => total + cost, 0);
  const revenue = acres * yieldPerAcre * pricePerUnit;
  const expenses = acres * costPerAcre;
  return { revenue, expenses, net: revenue - expenses, costPerAcre };
}
