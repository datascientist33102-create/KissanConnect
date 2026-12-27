import { addField, addImages, expect, SQUARE, test } from "./fixtures";

test("signed-out visitors return to the page they asked for", async ({ page, texts }) => {
  await page.goto("/my-farm");
  const { account, farm } = texts;
  await page.getByLabel(account.email).fill("returning-farmer@example.com");
  await page.getByLabel(account.password).fill("wrong");
  await page.getByRole("button", { name: account.actions.signIn }).click();
  await expect(page.getByRole("alert")).toContainText(account.authErrors.wrong);
  await page.getByLabel(account.password).fill("correct-password");
  await page.getByRole("button", { name: account.actions.signIn }).click();
  await expect(page).toHaveURL(/\/my-farm$/);
  await expect(page.getByRole("heading", { level: 1, name: farm.title })).toBeVisible();
});

test("a farmer draws, edits and deletes a field", async ({ page, texts, farmer }) => {
  expect(farmer).toBeTruthy();
  const { farm } = texts;
  await page.goto("/my-farm/new");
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
  await page.goto("/my-farm/new");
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
  await page.goto(`/my-farm/${id}`);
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
  await page.goto(`/my-farm/${id}`);
  await expect(page.getByText(health.waiting)).toBeVisible();
  await addImages(page, id);
  await page.reload();
  const section = page.getByRole("region", { name: health.title });
  await expect(section.getByText(health.badge.stress)).toBeVisible();
  await expect(section.getByText(health.reason.far_below_normal)).toBeVisible();
  await expect(section.getByText("Copernicus Sentinel")).toBeVisible();
  const pictures = section.locator(".field-picture img");
  await expect(pictures).toHaveCount(4);
  await expect(pictures.first()).toHaveJSProperty("naturalWidth", 512);
  await section.getByLabel(health.compare).selectOption({ index: 3 });
  await expect(pictures).toHaveCount(4);
  await section.getByText(health.table).click();
  await expect(section.getByRole("row")).toHaveCount(8);

  // An earlier season is what the comparison needs, so it can be added here.
  await page.getByText(detail.history, { exact: true }).click();
  const past = page.locator("form", { has: page.getByText(detail.addPast) });
  await past.getByLabel(form.sowing).fill("2024-11-10");
  await past.getByLabel(detail.harvested).fill("2025-04-20");
  await past.getByRole("button", { name: detail.savePast }).click();
  await expect(past.getByText(detail.pastSaved)).toBeVisible();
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

test("signing out hides private pages", async ({ page, texts, farmer }) => {
  await addField(page, farmer);
  await page.goto("/account");
  await page.getByRole("button", { name: texts.account.signOut }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/my-farm");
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
