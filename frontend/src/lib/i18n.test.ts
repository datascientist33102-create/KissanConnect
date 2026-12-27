import i18n, { loadWords, setLanguage, startI18n } from "./i18n";

test("the words of a page come with it, and again after a change of language", async () => {
  await startI18n("en");
  expect(i18n.hasResourceBundle("en", "admin")).toBe(false);
  await loadWords("admin");
  expect(i18n.hasResourceBundle("en", "admin")).toBe(true);
  expect(i18n.hasResourceBundle("ur", "admin")).toBe(false);
  await setLanguage("ur");
  expect(i18n.hasResourceBundle("ur", "admin")).toBe(true);
  expect(i18n.hasResourceBundle("ur", "expert")).toBe(false);
});
