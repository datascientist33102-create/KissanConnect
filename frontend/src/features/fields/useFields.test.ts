import { cropAge } from "./useFields";

test("crop age counts calendar days in Pakistan", () => {
  // 20:00 UTC on the 26th is already the 27th in Pakistan.
  const now = new Date("2026-12-26T20:00:00Z");
  expect(cropAge("2026-11-15", now)).toBe(42);
  expect(cropAge("2026-12-27", now)).toBe(0);
  expect(cropAge("2027-01-10", now)).toBeNull();
  expect(cropAge(null, now)).toBeNull();
});
