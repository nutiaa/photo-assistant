import { test, expect } from "@playwright/test";
const password = "Browser-test-password-123";
async function register(page, label) {
  await page.goto("/");
  await page.click("#mode-register");
  await page.fill("#register-name", label);
  await page.fill(
    "#login-email",
    `${label}-${crypto.randomUUID()}@example.test`,
  );
  await page.fill("#login-password", password);
  await page.locator("#login-form button[type=submit]").click();
  await expect(page.locator("#workspace")).toBeVisible();
}
test("smoke: register, create idea, filter, refresh, logout and denied access", async ({
  page,
}) => {
  await register(page, "smoke");
  await page.click("#add-idea");
  await page.locator("#idea-form [name=title]").fill("Зеркало в лесу");
  await page
    .locator("#idea-form [name=description]")
    .fill("Отражается только небо");
  await page.locator("#idea-form [name=tag]").selectOption("Локация");
  await page.locator("#idea-form .wide").click();
  await expect(page.locator(".idea h3").first()).toHaveText("Зеркало в лесу");
  await page
    .getByRole("button", { name: "Фильтр: Локация", exact: true })
    .click();
  await expect(page.locator(".idea")).toHaveCount(2);
  await page.reload();
  await expect(page.locator(".idea h3").first()).toHaveText("Зеркало в лесу");
  await page.click("#logout");
  await expect(page.locator("#auth-screen")).toBeVisible();
  const response = await page.request.get("/api/collection");
  expect(response.status()).toBe(401);
});
test("two browser accounts cannot see each other’s records", async ({
  browser,
}) => {
  const a = await browser.newContext(),
    b = await browser.newContext();
  const pa = await a.newPage(),
    pb = await b.newPage();
  await register(pa, "owner-a");
  await pa.click("#add-idea");
  await pa.locator("#idea-form [name=title]").fill("Секрет аккаунта А");
  await pa.locator("#idea-form [name=description]").fill("Недоступно Б");
  await pa.locator("#idea-form .wide").click();
  await expect(pa.locator(".idea")).toHaveCount(4);
  await register(pb, "owner-b");
  await expect(pb.locator(".idea")).toHaveCount(3);
  await expect(pb.locator("#ideas")).not.toContainText("Секрет аккаунта А");
  await a.close();
  await b.close();
});
test("blank idea cannot be saved; calculator, location and generator still work", async ({
  page,
}) => {
  await register(page, "features");
  await page.click("#add-idea");
  await page.locator("#idea-form [name=title]").fill("   ");
  await page.locator("#idea-form [name=description]").fill("Описание");
  await page.locator("#idea-form .wide").click();
  await expect(page.locator("#idea-dialog")).toBeVisible();
  await expect(page.locator(".idea")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await page.click("[data-tab=cost]");
  await expect(page.locator("#cost-total")).toContainText("10");
  await page.locator("#cost-form [name=discount]").fill("101");
  await expect(page.locator("#cost-total")).toHaveText("—");
  await page.locator("#cost-form [name=discount]").fill("10");
  await page.locator("#cost-form button[type=submit]").click();
  await page.reload();
  await page.click("[data-tab=cost]");
  await expect(page.locator("#cost-form [name=discount]")).toHaveValue("10");
  await page.click("[data-tab=locations]");
  await page.click("#add-location");
  await page.locator("#location-form [name=title]").fill("Тестовая студия");
  await page.locator("#location-form [name=address]").fill("Адрес для теста");
  await page.locator("#location-form button[type=submit]").click();
  await expect(page.locator(".location-card")).toHaveCount(1);
  await page.click("[data-tab=brief]");
  await page.locator("#brief-form button[type=submit]").click();
  await page
    .getByRole("button", {
      name: "Сохранить творческое задание в идеи",
      exact: true,
    })
    .click();
  await page.click("[data-tab=ideas]");
  await expect(page.locator(".idea")).toHaveCount(4);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const tab of [
    "ideas",
    "shoots",
    "checklist",
    "cost",
    "locations",
    "brief",
  ]) {
    await page.click(`[data-tab=${tab}]`);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
  }
});
test("photo, favorite, shoot and checklist remain working after refactor", async ({
  page,
}) => {
  await register(page, "full");
  await page.click("#add-idea");
  await page.locator("#idea-form [name=title]").fill("Фото-тест");
  await page
    .locator("#idea-form [name=description]")
    .fill("Изображение и сохранение");
  await page
    .locator("#idea-form [name=photo]")
    .setInputFiles("assets/flowers.jpg");
  await page.locator("#idea-form .wide").click();
  await expect(page.locator(".idea")).toHaveCount(4);
  await expect(page.locator(".idea img").first()).toHaveAttribute(
    "src",
    /^data:image\/jpeg;base64,/,
  );
  await page.locator(".idea .heart").first().click();
  await expect(page.locator(".idea .heart").first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.click("[data-tab=shoots]");
  await page.click("#add-shoot");
  await page.locator("#shoot-form [name=title]").fill("Тестовая съёмка");
  await page.locator("#shoot-form [name=date]").fill("2026-12-13T10:00");
  await page.locator("#shoot-form [name=location]").fill("Тестовая студия");
  await page.locator("#shoot-form .wide").click();
  await expect(page.locator(".shoot")).toHaveCount(1);
  await page.locator(".finish").click();
  await expect(page.locator(".shoot.done")).toHaveCount(1);
  await page.click("[data-tab=checklist]");
  await page.locator(".task input").first().check();
  await expect(page.locator(".task.checked")).toHaveCount(1);
  await page.reload();
  await page.click("[data-tab=checklist]");
  await expect(page.locator(".task.checked")).toHaveCount(1);
});
