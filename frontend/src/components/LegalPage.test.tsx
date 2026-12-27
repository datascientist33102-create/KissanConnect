import { render, screen } from "@testing-library/react";
import { setLanguage, startI18n } from "../lib/i18n";
import Privacy from "../pages/Privacy/Privacy";
import Terms from "../pages/Terms/Terms";

beforeAll(() => startI18n("en"));

test("privacy and terms are marked as a draft in both languages", async () => {
  const { unmount } = render(<Privacy />);
  expect(screen.getByText("Draft, pending legal review.")).toBeVisible();
  expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(7);
  unmount();
  await setLanguage("ur");
  render(<Terms />);
  expect(screen.getByRole("heading", { level: 1, name: "استعمال کی شرائط" })).toBeVisible();
  expect(screen.getByText("مسودہ، قانونی جائزہ باقی ہے۔")).toBeVisible();
  await setLanguage("en");
});
