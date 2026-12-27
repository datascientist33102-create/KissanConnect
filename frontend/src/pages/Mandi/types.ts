export type MandiRate = {
  market: string;
  district: string | null;
  crop: string;
  unit: string;
  price: number;
  reportedOn: string;
};
export type MandiSnapshot = {
  status: "available" | "stale" | "unavailable";
  source: string;
  fetchedAt: string | null;
  rates: MandiRate[];
};
export type PricePoint = { date: string; price: number };
