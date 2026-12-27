import { COST_KEYS, estimateProfit } from "../../features/calculator/estimate";
import type { Field, Season } from "../../features/fields/useFields";

export type SeasonRecord = { field: Field; season: Season };

const start = ({ season }: SeasonRecord) => season.sowingDate ?? season.endedOn ?? "";

/** Every season of every field, the newest first. A season without any date is the present one. */
export const seasonsOf = (fields: Field[]): SeasonRecord[] =>
  fields
    .flatMap((field) => field.seasons.map((season) => ({ field, season })))
    .sort((a, b) => Number(!start(b)) - Number(!start(a)) || start(b).localeCompare(start(a)));

export const COLUMNS = [
  "field", "acres", "crop", "sown", "ended", "yield", "unit", "price", ...COST_KEYS, "revenue", "expenses", "net",
] as const;
export type RecordWords = {
  column: (name: (typeof COLUMNS)[number]) => string;
  crop: (id: string) => string;
  unit: (id: "maund" | "kg") => string;
};

/** Text for one cell. A name that starts like a formula must stay a name in a spreadsheet. */
function cell(value: string | number | null | undefined) {
  if (typeof value === "number") return String(value);
  const text = /^[=+\-@\t\r]/.test(value ?? "") ? `'${value}` : (value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The mark in front tells a spreadsheet that the file holds Urdu letters. */
export const csv = (rows: Parameters<typeof cell>[0][][]) =>
  `\ufeff${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;

/** One line for each season. What was never written down stays empty. */
export function recordsFile(fields: Field[], words: RecordWords): string {
  const lines = seasonsOf(fields).map(({ field, season }) => {
    const { estimate } = season;
    const result = estimate && estimateProfit(estimate);
    return [
      field.name,
      estimate?.acres ?? field.acres,
      words.crop(season.crop),
      season.sowingDate,
      season.endedOn,
      estimate?.yieldPerAcre,
      estimate && words.unit(estimate.unit),
      estimate?.pricePerUnit,
      ...COST_KEYS.map((key) => estimate?.costsPerAcre[key]),
      result?.revenue,
      result?.expenses,
      result?.net,
    ];
  });
  return csv([COLUMNS.map(words.column), ...lines]);
}
