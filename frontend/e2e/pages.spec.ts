import { addField, addImages, morningRun, checkPage, expect, test } from "./fixtures";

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
  "no-such-page": "notFound",
} as const;

for (const [path, title] of Object.entries(open)) {
  test(`/${path} meets the page rules`, async ({ page, language, texts }) => {
    await page.goto(`/${path}`);
    await expect(page).toHaveTitle(new RegExp(texts.common.titles[title]));
    await checkPage(page, language);
  });
}

test("signed-in pages meet the page rules", async ({ page, language, texts, farmer }) => {
  test.slow();
  await page.goto("/my-farm");
  await expect(page.getByRole("heading", { name: texts.farm.emptyTitle })).toBeVisible();
  await checkPage(page, language);
  const id = await addField(page, farmer);
  await addImages(page, id);
  await morningRun(page);
  await page.request.post(`/api/e2e/reviewers/${farmer}`);
  for (const path of ["my-farm", `my-farm/${id}`, `my-farm/${id}/edit`, "my-farm/new", "account", "alerts", "review"]) {
    await page.goto(`/${path}`);
    await checkPage(page, language);
  }
});
