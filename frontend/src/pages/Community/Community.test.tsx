import { screen, within } from "@testing-library/react";
import { setLanguage, startI18n } from "../../lib/i18n";
import { openPage } from "../../test/openPage";
import Community from "./Community";

beforeAll(() => startI18n("en"));

test.each([
  ["en", "Coming later", "What is planned", "Report a pest now"],
  ["ur", "یہ حصہ بعد میں آئے گا", "کیا سوچا گیا ہے", "ابھی کیڑے کی اطلاع دیں"],
] as const)("the page only says what is planned (%s)", async (language, later, planned, report) => {
  await setLanguage(language);
  const fetcher = openPage(<Community />);
  expect(screen.getByRole("heading", { name: later })).toBeVisible();
  expect(within(screen.getByRole("list", { name: planned })).getAllByRole("listitem")).toHaveLength(3);
  expect(screen.getByRole("link", { name: report })).toHaveAttribute("href", "/alerts");
  expect(fetcher).not.toHaveBeenCalled();
  await setLanguage("en");
  vi.unstubAllGlobals();
});
