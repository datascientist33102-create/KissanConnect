import type { Level } from "../../components/ui";
import type { Words } from "./parts";

/** The answers for the administrator, as in docs/api-panels.md. */
export type Job = {
  name: string;
  state: string; // working, late, failing or never_run
  late: boolean;
  failedTwice: boolean;
  running: boolean;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastFailure: string | null;
  dueAt: string | null;
  requestedAt: string | null;
};
export type AlertsPause = { paused: boolean; changedAt: string | null };
export type AdminOverview = {
  farmers: number;
  fields: number;
  alertsThisWeek: number;
  alertsByProvince: { province: string; alerts: number }[];
  alertsByDistrict: { districtId: string; name: Words; alerts: number }[];
  waiting: { farmerReports: number; weeklyRows: number };
  rules: { total: number; confirmed: number; needsChange: number; waiting: number };
  alertsPause: AlertsPause;
  jobs: Job[];
  attention: string[];
};
export type Person = {
  id: string;
  name: string | null;
  phone: string | null;
  district: Words | null;
  role: string;
  paused: boolean;
  pausedAt: string | null;
  createdAt: string;
  isYou: boolean;
};
export type People = { users: Person[]; page: number; pageSize: number; total: number };
export type AlertGroup = {
  category: string;
  subject: string;
  name: Words | null;
  level: Level;
  alerts: number;
  notified: number;
  fields: number;
  districts: number;
  lastSentAt: string;
  answers: { helpful: number; notAccurate: number; foundPest: number };
};
export type AlertsSent = { days: number; pause: AlertsPause; groups: AlertGroup[] };
export type AdminScheme = {
  id: string;
  title: Words;
  source: { name: string; url: string };
  lastVerifiedAt: string;
  closesOn: string | null;
  closed: boolean;
  shown: boolean;
};
export type LogEntry = {
  id: number;
  at: string;
  action: string;
  role: string | null;
  personName: string | null;
  detail: Record<string, string | null>;
};
export type Log = { entries: LogEntry[]; page: number; pageSize: number; total: number };
