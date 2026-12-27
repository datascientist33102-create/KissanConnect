import { averages, limitsReached, readCount } from "./count";

const LIMITS = { mothsPerTrap: 8, damagePercent: 10, confirmed: false };

test.each([
  [{ traps: 25, moths: 199 }, []], // 7.96 per trap
  [{ traps: 25, moths: 200 }, ["moths"]],
  [{ traps: 3, moths: 25 }, ["moths"]],
  [{ checked: 1000, damaged: 99 }, []],
  [{ checked: 1000, damaged: 100 }, ["damage"]],
  [{ traps: 1, moths: 8, checked: 10, damaged: 1 }, ["moths", "damage"]],
  [{ traps: 5, moths: 0 }, []],
])("%o reaches %o", (count, reached) => {
  expect(limitsReached(count, LIMITS)).toEqual(reached);
});

test("what was not counted has no value, but no moths are a real 0", () => {
  expect(averages({})).toEqual({ perTrap: null, percent: null });
  expect(averages({ traps: 4, moths: 0 })).toEqual({ perTrap: 0, percent: null });
});

test("Urdu digits are read, and other text is not", () => {
  expect(readCount({ traps: "۵", moths: "۴۰" }, false)).toMatchObject({ ok: true, count: { traps: 5, moths: 40 } });
  for (const text of ["1.5", "-2", "5 traps", "101", "0"])
    expect(readCount({ traps: text, moths: "1" }, false).problems.traps?.key).toBe("range");
});

test("nights are needed only to save", () => {
  const typed = { traps: "5", moths: "40", nights: "" };
  expect(readCount(typed, false).ok).toBe(true);
  expect(readCount(typed, true)).toMatchObject({ ok: false, problems: { nights: { key: "missing" } } });
  expect(readCount({ checked: "20", damaged: "1", part: "flowers" }, true)).toEqual({
    ok: true, empty: false, problems: {}, count: { checked: 20, damaged: 1, part: "flowers" },
  });
});

test("nothing, half a row and more damaged than checked are refused", () => {
  expect(readCount({ part: "bolls" }, false)).toMatchObject({ ok: false, empty: true });
  expect(readCount({ checked: "20" }, false).problems.damaged?.key).toBe("missing");
  expect(readCount({ checked: "20", damaged: "21" }, false).problems.damaged?.key).toBe("moreDamaged");
});
