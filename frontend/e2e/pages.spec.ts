import type { Page } from "@playwright/test";
import { addField, addImages, checkPage, expect, morningRun, test, type Language } from "./fixtures";

const open = {
  "": "home",
  weather: "weather",
  mandi: "mandi",
  calculator: "calculator",
  advisor: "advisor",
  alerts: "alerts",
  schemes: "schemes",
  community: "community",
  "sign-in": "signIn",
  about: "about",
  contact: "contact",
  privacy: "privacy",
  terms: "terms",
  forecast: "forecast",
  photo: "photo",
  accuracy: "accuracy",
  cotton: "cotton",
  survey: "survey",
  "no-such-page": "notFound",
} as const;

for (const [path, title] of Object.entries(open)) {
  test(`/${path} meets the page rules`, async ({ page, language, texts }) => {
    await page.goto(`/${path}`);
    await expect(page).toHaveTitle(new RegExp(texts.common.titles[title]));
    await checkPage(page, language);
  });
}

/** A farmer with one field, two months of images, a score and an alert. */
async function readyFarmer(page: Page, farmer: string) {
  const id = await addField(page, farmer);
  await addImages(page, id);
  await morningRun(page);
  return id;
}
async function checkAll(page: Page, language: Language, paths: string[]) {
  for (const path of paths) {
    await page.goto(`/${path}`);
    await checkPage(page, language);
  }
}

test("signed-in pages meet the page rules", async ({ page, language, texts, farmer }) => {
  test.slow();
  await page.goto("/farm");
  await expect(page.getByRole("heading", { name: texts.farm.emptyTitle })).toBeVisible();
  await checkPage(page, language);
  const id = await readyFarmer(page, farmer);
  await checkAll(page, language, ["farm", `farm/${id}`, `farm/${id}/edit`, "farm/new", "account", "alerts", "survey"]);
});

const tabs = (panel: string, names: string[]) => names.map((name) => `panel/${panel}${name && `/${name}`}`);

test("the farmer panel meets the page rules", async ({ page, language, farmer }) => {
  test.slow();
  await page.goto("/panel/farmer");
  await checkPage(page, language);
  await readyFarmer(page, farmer);
  await checkAll(page, language, tabs("farmer", ["", "fields", "alerts", "surveys", "records", "advisor", "details"]));
});

test("the panels of the staff meet the page rules", async ({ page, language, farmer }) => {
  test.slow();
  await page.goto("/panel");
  await expect(page).toHaveURL(/\/panel\/farmer$/);
  await page.request.post(`/api/e2e/reviewers/${farmer}`);
  await page.goto("/panel");
  await expect(page).toHaveURL(/\/panel\/expert$/);
  await checkAll(page, language, tabs("expert", ["", "reports", "figures", "rules", "visits"]));
  await page.request.post(`/api/e2e/admins/${farmer}`);
  await page.goto("/panel");
  await expect(page).toHaveURL(/\/panel\/admin$/);
  await checkAll(page, language, tabs("admin", ["", "people", "alerts", "schemes", "jobs", "log"]));
});
