import type { Page } from "@playwright/test";
import { checkPage, expect, test } from "./fixtures";

const newEmail = () => `new-${crypto.randomUUID()}@example.com`;
const token = (page: Page) => page.evaluate(() => localStorage.getItem("e2e-user"));
async function account(page: Page) {
  const headers = { Authorization: `Bearer ${await token(page)}` };
  return (await page.request.get("/api/v1/me", { headers })).json();
}

test("a new farmer makes an account with eight characters and saves the farm", async ({ page, texts, language }) => {
  const { account: words, common } = texts;
  const needed = (label: string) => words.needed.replace("{{label}}", label);
  await page.goto("/sign-in");
  await page.getByRole("button", { name: words.switch.register }).click();
  await checkPage(page, language);
  await page.getByLabel(words.email).fill(newEmail());
  const password = page.getByLabel(words.password, { exact: true });
  await password.fill("1234567");
  await page.getByRole("button", { name: words.actions.register }).click();
  await expect(page.getByRole("alert")).toContainText(words.tooShort.replace("{{have}}", "7"));
  await password.fill("too-simple");
  await page.getByRole("button", { name: words.actions.register }).click();
  await expect(page.getByRole("alert")).toContainText(words.passwordNeeds.upper);
  await password.fill("pass 123");
  await page.getByRole("button", { name: words.showPassword }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: words.actions.register }).click();

  await expect(page.getByRole("heading", { level: 1, name: words.farmStep.title })).toBeVisible();
  await checkPage(page, language);
  await page.getByLabel(needed(words.fullName)).fill("Bilal Ahmad");
  await page.getByLabel(needed(words.district)).selectOption("sahiwal");
  await page.getByLabel(words.primaryCrop).selectOption({ label: common.crops.wheat });
  await page.getByLabel(words.place.lat).fill("25.2");
  await page.getByLabel(words.place.lon).fill("61.5");
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 30.66123, longitude: 73.10456, accuracy: 8 });
  await page.getByRole("button", { name: words.place.use }).click();
  await expect(page.getByLabel(words.place.lat)).toHaveValue("30.66123");
  await page.getByRole("button", { name: words.farmStep.save }).click();
  await expect(page).toHaveURL(/\/panel\/farmer$/);
  expect(await account(page)).toMatchObject({
    language,
    profile: { fullName: "Bilal Ahmad", district: "sahiwal", primaryCrop: "wheat", farmLocation: { lat: 30.66123, lon: 73.10456 } },
  });
});

test("when saving fails, a reload keeps the words and the farmer can try again", async ({ page, texts }) => {
  const { account: words } = texts;
  const name = page.getByLabel(words.needed.replace("{{label}}", words.fullName));
  await page.goto("/sign-in");
  await page.getByRole("button", { name: words.switch.register }).click();
  await page.getByLabel(words.email).fill(newEmail());
  await page.getByLabel(words.password, { exact: true }).fill("abcdefgh");
  await page.getByRole("button", { name: words.actions.register }).click();
  await name.fill("Bilal Ahmad");
  await page.getByLabel(words.needed.replace("{{label}}", words.district)).selectOption("lahore");
  const refuse = (url: URL) => url.pathname === "/api/v1/me";
  await page.route(refuse, (route) => route.fulfill({ status: 503, json: { code: "database_unavailable" } }));
  await page.getByRole("button", { name: words.farmStep.save }).click();
  await expect(page.getByText(words.farmStep.notSaved)).toBeVisible();
  await page.unroute(refuse);
  await page.reload();
  await expect(name).toHaveValue("Bilal Ahmad");
  await page.getByRole("button", { name: words.farmStep.save }).click();
  await expect(page).toHaveURL(/\/panel\/farmer$/);
  expect((await account(page)).profile).toMatchObject({ fullName: "Bilal Ahmad", district: "lahore" });
});

test("with Google the farm can wait, and no password is asked for before deleting", async ({ page, texts }) => {
  const { account: words } = texts;
  const button = (service: string) => page.getByRole("button", { name: words.continueWith.replace("{{service}}", service) });
  await page.goto("/sign-in");
  await button("X").click();
  await expect(page.getByRole("alert")).toContainText(words.authErrors.off);
  await button("Google").click();
  await page.getByRole("button", { name: words.farmStep.skip }).click();
  await expect(page).toHaveURL(/\/panel\/farmer$/);
  await page.goto("/account");
  await page.getByRole("button", { name: words.delete }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(words.confirmWith.replace("{{service}}", "Google"));
  await expect(dialog.getByLabel(words.password)).toHaveCount(0);
  await dialog.getByRole("button", { name: words.delete }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await token(page)).toBeNull();
});
