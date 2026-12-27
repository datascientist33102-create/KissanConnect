import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

test.use({ serviceWorkers: "allow" });

/** The first visit installs the service worker; it answers from the second page load on. */
async function install(page: Page) {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

test("without a connection the app opens and shows dated, saved information", async ({
  page,
  context,
  texts,
}) => {
  const { common, schemes, forecast } = texts;
  await install(page);
  await page.goto("/schemes");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(schemes.title);
  const first = await page.locator("main h2").first().textContent();
  await page.goto("/forecast");
  await expect(page.locator(".district-map [data-id]")).toHaveCount(163);

  await context.setOffline(true);
  await page.goto("/schemes");
  await expect(page.locator("main h2").first()).toHaveText(first!);
  const bar = page.getByRole("status").filter({ hasText: common.offline.title });
  await expect(bar).toBeVisible();
  await expect(bar).toContainText("2026");
  // Information that was never saved is not replaced by anything else.
  await page.evaluate(async () => (await caches.open("public-data-1")).delete("/api/v1/mandi"));
  await page.goto("/mandi");
  await expect(page.getByText(common.errors.network).first()).toBeVisible();
  await page.goto("/forecast");
  await expect(page.getByLabel(forecast.district, { exact: true })).toBeVisible();
  await expect(page.locator(".district-map [data-id]")).toHaveCount(163);

  await context.setOffline(false);
  await page.goto("/schemes");
  await expect(page.locator("main h2").first()).toHaveText(first!);
  await expect(bar).toHaveCount(0);
});

test("private information is never stored on the phone", async ({ page, farmer }) => {
  await install(page);
  await page.request.get("/api/v1/me", { headers: { Authorization: `Bearer ${farmer}` } });
  await page.goto("/farm");
  await page.goto("/forecast");
  await expect(page.locator(".district-map [data-id]")).toHaveCount(163);
  const saved = await page.evaluate(async () => {
    const names = await caches.keys();
    const lists = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
    return lists.flat().map((request) => new URL(request.url).pathname);
  });
  const data = saved.filter((path) => path.startsWith("/api/"));
  expect(data).toContain("/api/v1/outlook/map");
  expect(data.filter((path) => path !== "/api/v1/official-alerts" && /me|fields|alerts|reports|advisor/.test(path))).toEqual([]);
});

test("the site can be installed and sends its security headers", async ({ page }) => {
  const response = await page.goto("/");
  const headers = response!.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).not.toContain("unsafe-eval");
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  for (const icon of manifest.icons)
    expect((await page.request.get(icon.src)).headers()["content-type"]).toBe("image/png");
});
