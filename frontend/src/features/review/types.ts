import type { Pest } from "../pests/usePests";
import type { Words } from "../adminpanel/parts";

/** The answers for the crop expert, as in docs/api-panels.md. */
export type ReviewOverview = {
  waiting: { farmerReports: number; weeklyRows: number; ruleValues: number };
  reportsByDistrict: { districtId: string; name: Words; reports: number }[];
};
export type FarmerReport = {
  id: string;
  status: string; // waiting, confirmed, not_confirmed or photo_requested
  crop: string;
  cropDay: number | null;
  symptoms: string;
  hasPhoto: boolean;
  createdAt: string;
  district: { id: string; name: Words };
  confirmedPest: string | null;
  note: string | null;
  reviewedAt: string | null;
};
export type FarmerReports = { reports: FarmerReport[]; pests: Pest[]; page: number; pageSize: number; total: number };
export type FigureRow = {
  id: number;
  districtName: string;
  districtId: string | null;
  values: Record<string, number>;
  status: string; // pending, approved or rejected
};
export type WeeklyReport = {
  id: number;
  sourceUrl: string;
  crop: string;
  weekStart: string;
  weekEnd: string;
  problems: string[];
  rows: FigureRow[];
};
export type Rule = {
  id: string;
  version: string;
  crop: string;
  group: Words;
  label: Words;
  value: Words;
  source: { name: string; url: string } | null;
  toSettle: Words | null;
  status: string; // waiting, confirmed or needs_change
  review: { comment: string | null; at: string; byYou: boolean } | null;
};
