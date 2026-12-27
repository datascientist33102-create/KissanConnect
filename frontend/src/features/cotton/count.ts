import type { Count, CountInput, Limits } from "./useCotton";

/** What somebody typed, by the name of the input. */
export type Typed = Partial<Record<string, string>>;
export const NUMBERS = ["traps", "moths", "nights", "checked", "damaged"] as const;
export type NumberName = (typeof NUMBERS)[number];
export type Problem = { key: "missing" | "range" | "moreDamaged"; min: number; max: number };

/** The ranges that the server accepts. */
const RANGES: Record<NumberName, [min: number, max: number]> = {
  traps: [1, 100],
  moths: [0, 9999],
  nights: [1, 31],
  checked: [1, 9999],
  damaged: [0, 9999],
};

/** Urdu and Arabic keyboards write other digits. */
const latin = (text: string) => text.trim().replace(/[۰-۹٠-٩]/g, (digit) => String(digit.charCodeAt(0) & 15));

/** Reads the form. To check a count the nights may be missing; to save it they may not. */
export function readCount(typed: Typed, saving: boolean) {
  const count: Partial<CountInput> = {};
  const problems: Partial<Record<NumberName, Problem>> = {};
  const texts = Object.fromEntries(NUMBERS.map((name) => [name, latin(typed[name] ?? "")]));
  const started = (names: NumberName[]) => names.some((name) => texts[name]);
  const moths = started(["traps", "moths", "nights"]);
  const damage = started(["checked", "damaged"]);
  const wanted = NUMBERS.filter((name) => (name === "checked" || name === "damaged" ? damage : moths));
  for (const name of wanted) {
    const [min, max] = RANGES[name];
    const text = texts[name];
    const value = Number(text);
    if (!text) {
      if (name !== "nights" || saving) problems[name] = { key: "missing", min, max };
    } else if (!/^\d+$/.test(text) || value < min || value > max) problems[name] = { key: "range", min, max };
    else count[name] = value;
  }
  if (!problems.checked && !problems.damaged && damage && count.damaged! > count.checked!)
    problems.damaged = { key: "moreDamaged", min: 0, max: count.checked! };
  if (damage) count.part = typed.part === "flowers" ? "flowers" : "bolls";
  return { count, problems, empty: !moths && !damage, ok: (moths || damage) && !Object.keys(problems).length };
}

type Measured = { [Name in "traps" | "moths" | "checked" | "damaged"]?: number | null };

/** Per trap and in percent. Two decimals: 7.96 must not be shown as 8, which is the limit. */
export function averages({ traps, moths, checked, damaged }: Measured) {
  return {
    perTrap: traps && moths != null ? moths / traps : null,
    percent: checked && damaged != null ? (100 * damaged) / checked : null,
  };
}

/** The same comparison as on the server: whole numbers, so that no rounding decides. */
export function limitsReached({ traps, moths, checked, damaged }: Measured, limits: Limits): Count["limitsReached"] {
  const found: Count["limitsReached"] = [];
  if (traps && moths != null && moths >= limits.mothsPerTrap * traps) found.push("moths");
  if (checked && damaged != null && damaged * 100 >= limits.damagePercent * checked) found.push("damage");
  return found;
}

export const todayInPakistan = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
