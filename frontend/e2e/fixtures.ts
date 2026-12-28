import { AxeBuilder } from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import type en from "../src/locales/en";
import type cottonWords from "../src/locales/en/later/cotton.json";
import type expertWords from "../src/locales/en/later/expert.json";
import type forecastWords from "../src/locales/en/later/forecast.json";
import type radarWords from "../src/locales/en/later/radar.json";
import type surveyWords from "../src/locales/en/later/survey.json";

export type Language = "en" | "ur";
type Texts = typeof en & {
  cotton: typeof cottonWords;
  forecast: typeof forecastWords;
  radar: typeof radarWords;
  survey: typeof surveyWords;
  expert: typeof expertWords;
};
function readTexts(language: Language): Texts {
  const folder = new URL(`../src/locales/${language}/`, import.meta.url);
  const files = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".json"));
  return Object.fromEntries(
    files.map((name) => [basename(name, ".json"), JSON.parse(readFileSync(new URL(name.replace("\\", "/"), folder), "utf8"))]),
  ) as Texts;
}
type Fixtures = {
  language: Language;
  texts: Texts;
  /** Signs in as a new farmer and returns the token to use with the API. */
  farmer: string;
};

// A 1x1 image: the tests must not depend on, or load, somebody else's tile server.
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const forecast = {
  fetchedAt: "2026-12-27T06:00:00+00:00",
  stale: false,
  source: { name: "Open-Meteo.com", url: "https://open-meteo.com/" },
  days: Array.from({ length: 7 }, (_, index) => ({
    date: `2026-12-${String(25 + index)}`,
    minC: 6 + index / 2,
    maxC: 18 + index / 2,
    rainMm: index === 3 ? 12 : 0,
    rainChance: index * 10,
    windKmh: 9,
    code: [0, 1, 3, 61, 45, 95, 71][index],
  })),
};

export const test = base.extend<Fixtures>({
  language: async ({}, use, info) => use(info.project.metadata.language as Language),
  texts: async ({ language }, use) => use(readTexts(language)),
  page: async ({ page, language }, use) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.addInitScript((value) => {
      if (!localStorage.getItem("kc-language")) localStorage.setItem("kc-language", value);
    }, language);
    await page.route(/tiles\.(maps\.eox\.at|openfreemap\.org)/, (route) =>
      route.fulfill({ contentType: "image/png", body: PIXEL }),
    );
    await page.route(/\/api\/v1\/weather\?/, (route) => route.fulfill({ json: forecast }));
    await use(page);
    expect(problems, "uncaught page errors").toEqual([]);
  },
  farmer: async ({ page }, use) => {
    const uid = `farmer-${crypto.randomUUID()}`;
    await page.addInitScript((value) => {
      // Only once, so that signing out in a test really signs out.
      if (!localStorage.getItem("e2e-started")) localStorage.setItem("e2e-user", value);
      localStorage.setItem("e2e-started", "yes");
    }, uid);
    await use(uid);
  },
});
export { expect };

export const SQUARE = [
  [73.1, 30.66],
  [73.102, 30.66],
  [73.102, 30.662],
  [73.1, 30.662],
  [73.1, 30.66],
];

export async function addField(page: Page, token: string, name = "North plot", crop = "wheat", sowingDate = "2026-11-15"): Promise<string> {
  const response = await page.request.post("/api/v1/fields", {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      name,
      crop,
      sowingDate,
      boundary: { type: "Polygon", coordinates: [SQUARE] },
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).id;
}

/** Give the field two months of made-up satellite images, ending in a fall in greenness. */
export async function addImages(page: Page, id: string) {
  expect((await page.request.post(`/api/e2e/fields/${id}/images`)).status()).toBe(204);
}

/** Do what the worker does every morning: score the risk and create alerts. */
export async function morningRun(page: Page) {
  expect((await page.request.post("/api/e2e/morning-run")).status()).toBe(204);
}

/** The rules every page must meet: layout, text size, touch size and WCAG 2.1 AA. */
export async function checkPage(page: Page, language: Language) {
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("html")).toHaveAttribute("dir", language === "ur" ? "rtl" : "ltr");
  await expect(page.locator(".skeleton")).toHaveCount(0);
  const layout = await page.evaluate(() => {
    const visible = (element: Element) => {
      const box = element.getBoundingClientRect();
      return box.width > 1 && box.height > 1 && getComputedStyle(element).visibility !== "hidden";
    };
    const name = (element: Element) => `${element.tagName}.${element.className}`;
    const hasText = (element: Element) =>
      [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim());
    const controls = "button, select, input:not([type=hidden]), textarea, nav a, .button, summary";
    return {
      // Without the scroll bar, which only a visible window has.
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      tinyText: [...document.querySelectorAll("body *")]
        .filter((e) => visible(e) && hasText(e) && parseFloat(getComputedStyle(e).fontSize) < 12)
        .map(name),
      smallTargets: [...document.querySelectorAll(controls)]
        .filter((e) => visible(e) && !e.closest(".visually-hidden, .maplibregl-ctrl-attrib, .notice"))
        .filter((e) => {
          // Touching the label chooses a radio button or a tick box too.
          const label = e.matches("[type=radio], [type=checkbox]") ? e.closest("label") : null;
          const box = (label ?? e).getBoundingClientRect();
          return box.height < 43.5 || box.width < 43.5;
        })
        .map(name),
    };
  });
  expect(layout).toEqual({ overflow: 0, tinyText: [], smallTargets: [] });
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((item) => `${item.id}: ${item.nodes[0].target}`)).toEqual([]);
}
