import { addField, addImages, checkPage, morningRun, expect, SQUARE, test } from "./fixtures";

test("signed-out visitors return to the page they asked for", async ({ page, texts }) => {
  await page.goto("/farm");
  const { account, farm } = texts;
  await page.getByLabel(account.email).fill("returning-farmer@example.com");
  await page.getByLabel(account.password).fill("wrong");
  await page.getByRole("button", { name: account.actions.signIn }).click();
  await expect(page.getByRole("alert")).toContainText(account.authErrors.wrong);
  await page.getByLabel(account.password).fill("correct-password");
  await page.getByRole("button", { name: account.actions.signIn }).click();
  await expect(page).toHaveURL(/\/farm$/);
  await expect(page.getByRole("heading", { level: 1, name: farm.title })).toBeVisible();
});

test("a farmer draws, edits and deletes a field", async ({ page, texts, farmer }) => {
  expect(farmer).toBeTruthy();
  const { farm } = texts;
  await page.goto("/farm/new");
  const map = page.locator(".map-canvas canvas");
  await expect(map).toBeVisible();
  await page.getByRole("button", { name: farm.form.save }).click();
  await page.getByLabel(farm.form.name).fill("Canal field");
  await page.getByRole("button", { name: farm.form.save }).click();
  await expect(page.getByRole("alert")).toContainText(farm.form.needCorners);
  // Zoom in so that the outline is a believable size.
  for (let i = 0; i < 3; i += 1) {
    await page.locator(".maplibregl-ctrl-zoom-in").click();
    await page.waitForTimeout(400);
  }
  for (const position of [
    { x: 90, y: 90 },
    { x: 210, y: 90 },
    { x: 210, y: 210 },
  ]) {
    await map.click({ position });
  }
  await page.getByRole("button", { name: farm.map.undo }).click();
  await map.click({ position: { x: 210, y: 210 } });
  await expect(page.locator(".map-corner")).toHaveCount(3);
  await page.getByRole("button", { name: farm.form.save }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Canal field" })).toBeVisible();

  await page.getByRole("link", { name: farm.detail.edit }).click();
  await page.getByLabel(farm.form.name).fill("River field");
  await page.getByRole("button", { name: farm.form.save }).click();
  await expect(page.getByRole("heading", { level: 1, name: "River field" })).toBeVisible();

  await page.getByRole("button", { name: farm.detail.delete }).click();
  await page.getByRole("dialog").getByRole("button", { name: farm.detail.delete }).click();
  await expect(page.getByRole("heading", { name: farm.emptyTitle })).toBeVisible();
});

test("walking around a field adds corners, but not with a poor signal", async ({
  page,
  context,
  texts,
  farmer,
}) => {
  expect(farmer).toBeTruthy();
  await context.grantPermissions(["geolocation"]);
  await page.goto("/farm/new");
  const walk = page.getByRole("button", { name: texts.farm.map.walk });
  for (const [longitude, latitude] of SQUARE.slice(0, 3)) {
    const before = await page.locator(".map-corner").count();
    await context.setGeolocation({ longitude, latitude, accuracy: 6 });
    await walk.click();
    await expect(page.locator(".map-corner")).toHaveCount(before + 1);
  }
  await context.setGeolocation({ longitude: 73.1, latitude: 30.67, accuracy: 400 });
  await walk.click();
  await expect(page.locator(".notice-warning")).toBeVisible();
  await expect(page.locator(".map-corner")).toHaveCount(3);
});

test("an estimate is saved to a field and opens again from it", async ({ page, texts, farmer }) => {
  const { calculator, farm } = texts;
  const id = await addField(page, farmer);
  await page.goto(`/calculator?field=${id}`);
  await expect(page.getByLabel(calculator.acres)).toHaveValue("10.5");
  await page.getByLabel(new RegExp(calculator.yield)).fill("40");
  await page.getByLabel(calculator.price).fill("3000");
  await page.getByLabel(calculator.cost.seed).fill("5000");
  await page.getByRole("button", { name: calculator.save, exact: true }).click();
  await expect(page.getByText(calculator.saved)).toBeVisible();
  await page.goto(`/farm/${id}`);
  // The drawing area must fill its frame.
  const frame = await page.locator(".map-frame").boundingBox();
  await expect(page.locator(".map-canvas canvas")).toHaveCSS("height", `${frame!.height}px`);
  await expect(page.locator(".map-canvas canvas")).toHaveCSS("width", `${frame!.width}px`);
  await expect(page.getByText(/1,207,/)).toBeVisible();
  await page.getByRole("link", { name: farm.detail.openCalculator }).click();
  await expect(page.getByLabel(calculator.price)).toHaveValue("3000");
});

test("a field shows its condition with pictures that prove it", async ({ page, texts, farmer }) => {
  const { health, detail, form } = texts.farm;
  const id = await addField(page, farmer);
  await page.goto(`/farm/${id}`);
  await expect(page.getByText(health.waiting)).toBeVisible();
  await addImages(page, id);
  await page.reload();
  const section = page.getByRole("region", { name: health.title });
  await expect(section.getByText(health.badge.stress)).toBeVisible();
  await expect(section.getByText(health.reason.far_below_normal)).toBeVisible();
  await expect(section.getByText("Copernicus Sentinel")).toBeVisible();
  const pictures = section.locator(".field-pictures img");
  await expect(pictures).toHaveCount(4);
  await expect(pictures.first()).toHaveJSProperty("naturalWidth", 512);
  await section.getByLabel(health.compare).selectOption({ index: 3 });
  await expect(pictures).toHaveCount(4);
  await section.locator("summary").click();
  await expect(section.getByRole("row")).toHaveCount(8);

  // An earlier season is what the comparison needs, so it can be added here.
  const past = page.locator("form", { has: page.getByText(detail.addPast) });
  await past.getByLabel(form.sowing).fill("2024-11-10");
  await past.getByLabel(detail.harvested).fill("2025-04-20");
  await past.getByRole("button", { name: detail.savePast }).click();
  await expect(past.getByText(detail.pastSaved)).toBeVisible();
});

test("radar shows how a field changed, one line for each orbit", async ({ page, language, texts, farmer }, info) => {
  const { radar } = texts;
  const id = await addField(page, farmer);
  await addImages(page, id);
  await page.goto(`/farm/${id}`);
  const section = page.getByRole("region", { name: radar.title });
  await section.scrollIntoViewIfNeeded();
  await expect(section.locator(".radar-result")).toContainText(radar.state.rising.split("}} ").at(-1)!);
  await expect(section.getByText(radar.limits)).toBeVisible();
  const chart = section.locator("figure");
  if (!(await chart.isVisible())) await section.getByText(radar.showChart).click();
  await expect(chart.locator(".chart-line")).toHaveCount(2);
  await chart.locator("svg[role=img]").press("ArrowRight");
  await expect(chart.locator(".chart-value")).toContainText("dB");
  await chart.getByText(texts.common.showTable).click();
  await expect(chart.getByRole("row")).toHaveCount(13);
  await checkPage(page, language);
  await section.screenshot({ path: info.outputPath("radar.png") });
});

test("an alert is counted, read and answered", async ({ page, texts, farmer }) => {
  const { alerts, common } = texts;
  await addField(page, farmer, "River plot");
  await morningRun(page);
  await page.goto("/alerts");
  const card = page.getByRole("article").first();
  await expect(card.getByRole("link", { name: "River plot" })).toBeVisible();
  await expect(card.getByRole("listitem")).not.toHaveCount(0);
  const answer = card.getByRole("button", { name: alerts.feedback.helpful, exact: true });
  await answer.click();
  await expect(answer).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByText(alerts.feedback.thanks)).toBeVisible();
  // Opening the list clears the number in the menu.
  await expect(page.locator(".nav-count")).toHaveCount(0);
  await expect(page.getByText(common.levels.watch).first()).toBeVisible();
});

test("the risk map answers by click, by list, by day and by table", async ({ page, texts }) => {
  const { forecast } = texts;
  await page.goto("/forecast");
  const districts = page.locator(".district-map [data-id]");
  await expect(districts).toHaveCount(163);
  const district = page.getByLabel(forecast.district, { exact: true });
  await district.selectOption("multan");
  await expect(page.locator(".forecast-here strong")).toHaveText(/Multan|ملتان/);
  await page.locator('.district-map [data-id="lahore"]').click();
  await expect(district).toHaveValue("lahore");
  await expect(page.locator(".map-caption strong")).toHaveText(/Lahore|لاہور/);
  // The answer of the district stands first, then the seven days.
  await expect(page.locator(".forecast-answer .answer h2")).toHaveText(/Lahore|لاہور/);
  const before = await page.locator(".map-says").textContent();
  const days = page.getByRole("group", { name: forecast.chooseDay }).getByRole("button");
  await expect(days).toHaveCount(7);
  await days.nth(1).click();
  await expect(days.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".map-says")).not.toHaveText(before!);
  // A district without a crop calendar is never called "low".
  await district.selectOption("karachi-central");
  await expect(page.locator(".forecast-here .level-none")).toBeVisible();
  await page.getByText(forecast.map.table).first().click();
  await expect(page.locator(".forecast-side tbody tr")).toHaveCount(163);
  // The open table must not push the page sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test("a crop without risk rules says what is missing and what works", async ({ page, language, texts }) => {
  const { common, forecast } = texts;
  await page.goto("/forecast");
  await expect(page.locator(".district-map [data-id]")).toHaveCount(163);
  await page.getByLabel(forecast.crop, { exact: true }).selectOption("rice");
  await expect(page.getByRole("heading", { name: forecast.noRules.title.replace("{{crop}}", common.crops.rice) })).toBeVisible();
  await expect(page.locator(".district-map")).toHaveCount(0);
  await checkPage(page, language);
});

test("a visitor without an account reads the pest risk of a district", async ({ page, language, texts }) => {
  const { alerts, forecast } = texts;
  await page.goto("/alerts");
  await expect(page.getByRole("article")).toHaveCount(2);
  await expect(page.locator(".answer h2")).toHaveText(/Lahore|لاہور/);
  await page.getByLabel(forecast.district, { exact: true }).selectOption("multan");
  await expect(page.locator("#near-title")).toHaveText(/Multan|ملتان/);
  await expect(page.getByRole("heading", { name: forecast.near.where })).toBeVisible();
  await expect(page.getByRole("link", { name: forecast.offer.account })).toBeVisible();
  await expect(page.getByRole("button", { name: alerts.report.send })).toHaveCount(0);
  await checkPage(page, language);
});

test("the weather follows the position, rounded, and names the nearest district", async ({ page, context, texts }) => {
  const { weather } = texts;
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 30.6612, longitude: 73.1033 });
  await page.goto("/weather");
  const asked = page.waitForRequest(/weather\?lat=/);
  await page.getByRole("button", { name: weather.useLocation }).click();
  expect((await asked).url()).toMatch(/\?lat=30\.7&lon=73\.1$/);
  await expect(page.locator(".weather-title")).toHaveText(/Sahiwal|ساہیوال/);
});

test("a blocked location says how to allow it, and typed coordinates still give the weather", async ({ page, language, texts }) => {
  const { farm, weather } = texts;
  await page.goto("/weather");
  // Without a permission the test browser refuses at once.
  await page.getByRole("button", { name: weather.useLocation }).click();
  await expect(page.getByText(weather.location.blocked)).toBeVisible();
  await checkPage(page, language);
  await page.getByLabel(farm.typed.latitude).fill("30.66, 73.10");
  await page.getByRole("button", { name: weather.typedShow }).click();
  await expect(page.locator(".weather-title")).toHaveText(/Sahiwal|ساہیوال/);
  await expect(page.getByText(weather.location.blocked)).toHaveCount(0);
});

test("a slow computer gets a second try, and a refusal of the device its own words", async ({ page, texts }) => {
  const { weather } = texts;
  await page.addInitScript(() => {
    let tries = 0;
    navigator.geolocation.getCurrentPosition = (done, fail) => {
      tries += 1;
      if (tries === 1) fail?.({ code: 3 } as GeolocationPositionError);
      else if (tries === 2) done({ coords: { latitude: 30.66, longitude: 73.1, accuracy: 3000 } } as GeolocationPosition);
      else fail?.({ code: 1 } as GeolocationPositionError);
    };
    navigator.permissions.query = async () => ({ state: "granted" }) as PermissionStatus;
  });
  await page.goto("/weather");
  const button = page.getByRole("button", { name: weather.useLocation });
  await button.click();
  await expect(page.locator(".weather-title")).toHaveText(/Sahiwal|ساہیوال/);
  await button.click();
  await expect(page.getByText(weather.location.device)).toBeVisible();
});

test("a report with a photo is reviewed by an expert", async ({ page, texts, farmer }) => {
  const { alerts, expert } = texts;
  const id = await addField(page, farmer);
  await page.goto(`/farm/${id}`);
  await page.getByLabel(alerts.report.symptoms).fill("Yellow stripes on lower leaves");
  // A real picture, drawn by the browser itself.
  const image = await page.locator(".field-map").screenshot({ type: "jpeg" });
  await page
    .getByLabel(alerts.report.photo)
    .setInputFiles({ name: "leaf.jpg", mimeType: "image/jpeg", buffer: image });
  await page.getByRole("button", { name: alerts.report.send }).click();
  await expect(page.getByText(alerts.report.sent)).toBeVisible();
  await expect(page.getByText(alerts.report.status.pending)).toBeVisible();

  await page.goto("/panel/expert/reports");
  await expect(page.getByRole("heading", { name: texts.common.panel.refused.title })).toBeVisible();
  await page.request.post(`/api/e2e/reviewers/${farmer}`);
  await page.reload();
  const report = page.locator(".staff-report").first();
  await expect(report.getByAltText(expert.reports.photo)).toBeVisible();
});

test("saved chats can be reopened and deleted", async ({ page, texts, farmer }) => {
  expect(farmer).toBeTruthy();
  const { advisor } = texts;
  await page.goto("/advisor");
  await page.getByRole("textbox", { name: advisor.question }).fill("When do I water wheat?");
  await page.getByRole("button", { name: advisor.send, exact: true }).click();
  await expect(page.locator(".from-assistant strong")).toHaveText("Test answer");
  const list = page.getByRole("complementary", { name: advisor.chats });
  await page.getByRole("button", { name: advisor.newChat }).click();
  await expect(page.locator(".from-assistant")).toHaveCount(0);
  await list.getByRole("button", { name: /^When do I water wheat/ }).click();
  await expect(page.locator(".from-assistant")).toHaveCount(1);
  await list.getByRole("button", { name: /:/ }).click();
  await expect(page.getByText(advisor.noChats)).toBeVisible();
  await expect(page.locator(".from-assistant")).toHaveCount(0);
});

test("a farmer can ask by voice, and can cancel before it is sent", async ({ page, texts }) => {
  const { voice } = texts.advisor;
  // Test browsers have no microphone. This stand-in hears one fixed question.
  await page.addInitScript(() => {
    class Recognition {
      onresult?: (event: unknown) => void;
      onend?: () => void;
      start() {
        setTimeout(() => this.onresult?.({ results: [[{ transcript: "When do I water wheat?" }]] }), 50);
      }
      stop() {
        this.onend?.();
      }
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Recognition, webkitSpeechRecognition: Recognition });
  });
  await page.goto("/advisor");
  const question = page.getByRole("textbox", { name: texts.advisor.question });
  const button = (name: string) => page.locator(".voice-button").and(page.getByRole("button", { name }));

  await button(voice.speak).click();
  await expect(question).toHaveValue("When do I water wheat?");
  await button(voice.finish).click();
  await button(voice.cancel).click();
  await expect(button(voice.speak)).toBeVisible();
  await expect(page.locator(".from-user")).toHaveCount(0);

  await question.fill("");
  await button(voice.speak).click();
  await expect(question).toHaveValue("When do I water wheat?");
  await button(voice.finish).click();
  await expect(page.locator(".from-assistant strong")).toHaveText("Test answer");
  await expect(page.locator(".from-user")).toHaveCount(1);
});

test("signing out hides private pages", async ({ page, texts, farmer }) => {
  await addField(page, farmer);
  await page.goto("/account");
  await page.getByRole("button", { name: texts.account.signOut }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/farm");
  await expect(page).toHaveURL(/\/sign-in\?next=/);
});

test("deleting the account needs the password and removes the data", async ({
  page,
  texts,
  farmer,
}) => {
  await addField(page, farmer);
  const { account } = texts;
  await page.goto("/account");
  await page.getByRole("button", { name: account.delete }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(account.password).fill("wrong");
  await dialog.getByRole("button", { name: account.delete }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByLabel(account.password).fill("correct-password");
  await dialog.getByRole("button", { name: account.delete }).click();
  await expect(page).toHaveURL(/\/$/);
  const fields = await page.request.get("/api/v1/fields", {
    headers: { Authorization: `Bearer ${farmer}` },
  });
  expect(await fields.json()).toEqual({ fields: [] });
});

test("a survey request becomes a report that belongs to its owner", async ({ page, texts, farmer }) => {
  const { survey } = texts;
  const id = await addField(page, farmer, "Survey plot");
  await addImages(page, id);
  await page.goto("/survey");
  await page.getByLabel(survey.form.worry).fill("Thin near the canal");
  await page.getByRole("button", { name: survey.form.send }).click();
  await expect(page.getByText(survey.form.sent)).toBeVisible();
  await morningRun(page);
  await page.reload();
  await page.getByRole("link", { name: survey.list.open }).click();
  await expect(page.getByRole("heading", { name: survey.image.title })).toBeVisible();
  await expect(page.locator("main")).toContainText("Survey plot");
  const address = page.url();
  await page.evaluate(() => localStorage.setItem("e2e-user", "somebody-else"));
  await page.goto(address);
  await expect(page.getByText(texts.common.errors.not_found)).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Survey plot");
});

test("anyone can read the bollworm chart and compare a count with the guide", async ({ page, language, texts }) => {
  expect((await page.request.post("/api/e2e/cotton-run")).status()).toBe(204);
  const words = texts.cotton;
  await page.goto("/cotton");
  await page.getByLabel(words.district, { exact: true }).selectOption("multan");
  await expect(page.getByText(words.open.title)).toBeVisible();
  await expect(page.locator(".cotton-page svg").first()).toBeVisible();
  await checkPage(page, language);
  await page.getByLabel(words.count.traps).fill("5");
  await page.getByLabel(words.count.moths).fill("40");
  await page.getByLabel(words.count.nights).fill("3");
  await page.getByRole("button", { name: words.count.check }).click();
  await expect(page.getByText(words.count.reached)).toBeVisible();
  await page.getByLabel(words.count.moths).fill("39");
  await expect(page.getByText(words.count.reached)).toBeHidden();
  await page.getByRole("button", { name: words.count.check }).click();
  await expect(page.getByText(words.count.below)).toBeVisible();
  await expect(page.getByRole("button", { name: words.count.save })).toBeHidden();
});

test("a high trap count is saved, but sends no alert before an expert confirms the values", async ({
  page,
  language,
  texts,
  farmer,
}) => {
  const words = texts.cotton;
  const id = await addField(page, farmer, "Cotton plot", "cotton", "2026-05-01");
  expect((await page.request.post("/api/e2e/cotton-run")).status()).toBe(204);
  await page.goto(`/cotton?field=${id}`);
  await page.getByLabel(words.count.traps).fill("5");
  await page.getByLabel(words.count.moths).fill("60");
  await page.getByLabel(words.count.nights).fill("3");
  await page.getByRole("button", { name: words.count.save }).click();
  await expect(page.getByText(words.count.saved)).toBeVisible();
  await expect(page.getByText(words.saved.reached)).toBeVisible();
  await checkPage(page, language);
  expect((await page.request.post("/api/e2e/cotton-run")).status()).toBe(204);
  const alerts = await page.request.get("/api/v1/alerts", { headers: { Authorization: `Bearer ${farmer}` } });
  expect(await alerts.text()).not.toContain("pink_bollworm");
  await page.getByRole("button", { name: words.saved.delete }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: words.saved.delete }).click();
  await expect(page.getByText(words.saved.empty)).toBeVisible();
});

test("found or not found is saved on the server and can be changed the same day", async ({
  page,
  language,
  texts,
  farmer,
}) => {
  const { found } = texts.alerts;
  const id = await addField(page, farmer);
  await morningRun(page);
  await page.goto(`/farm/${id}`);
  const button = (name: string) => page.getByRole("button", { name, exact: true }).first();
  await button(found.yes).click();
  await expect(button(found.yes)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("link", { name: found.report })).toBeVisible();
  await page.getByLabel(found.note).fill("Near the canal");
  await page.getByRole("button", { name: found.saveNote }).click();
  await button(found.no).click();
  await expect(button(found.no)).toHaveAttribute("aria-pressed", "true");
  await checkPage(page, language);
  await page.reload();
  await expect(button(found.no)).toHaveAttribute("aria-pressed", "true");
  const saved = await page.request.get(`/api/v1/fields/${id}/checks`, { headers: { Authorization: `Bearer ${farmer}` } });
  const { checks } = await saved.json();
  expect(checks).toHaveLength(1);
  // The note belonged to the other answer.
  expect(checks[0]).toMatchObject({ found: false, note: null });
});
