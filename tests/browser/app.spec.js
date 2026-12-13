import { test, expect } from "@playwright/test";
const password = "Browser-test-password-123";
test("generated test email supports signup and login, while duplicate address is rejected", async ({
  page,
}) => {
  await page.goto("/");
  await page.click("#mode-register");
  await expect(page.locator("#register-email-help")).toContainText(
    "вымышленную почту",
  );
  await page.click("#generate-email");
  const first = await page.locator("#login-email").inputValue();
  await page.click("#generate-email");
  const email = await page.locator("#login-email").inputValue();
  expect(email).not.toBe(first);
  expect(email).toMatch(/^photo-[a-f0-9]{32}@example\.test$/);
  await page.fill("#register-name", "Тестовый фотограф");
  await page.fill("#login-password", password);
  await page.locator("#login-form button[type=submit]").click();
  await expect(page.locator("#workspace")).toBeVisible();
  await page.click("#logout");
  await page.click("#mode-register");
  await page.fill("#register-name", "Другая запись");
  await page.fill("#login-email", email.toUpperCase());
  await page.fill("#login-password", password);
  const duplicate = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/auth/register") &&
      response.request().method() === "POST",
  );
  await page.locator("#login-form button[type=submit]").click();
  expect((await duplicate).status()).toBe(409);
  await expect(page.locator("#workspace")).toBeHidden();
  await expect(page.locator("#login-error")).toBeVisible();
  await page.click("#mode-login");
  await page.locator("#login-form button[type=submit]").click();
  await expect(page.locator("#workspace")).toBeVisible();
  await expect(page.locator("#account-name")).toHaveText("Тестовый фотограф");
});
async function register(page, label) {
  await page.goto("/");
  await page.click("#mode-register");
  await page.fill("#register-name", label);
  await page.fill(
    "#login-email",
    `${label}-${crypto.randomUUID()}@example.test`,
  );
  await page.fill("#login-password", password);
  const response = page.waitForResponse(
    (result) =>
      result.url().endsWith("/api/auth/register") &&
      result.request().method() === "POST",
  );
  await page.locator("#login-form button[type=submit]").click();
  expect(
    (await response).status(),
    "The test account must be created before checking the workspace",
  ).toBe(201);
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
  await expect(page.locator("#login-email")).toBeEnabled();
  const status = await page.evaluate(async () => {
    const response = await fetch("/api/collection");
    return response.status;
  });
  expect(status).toBe(401);
});
test("pending logout blocks another login until its cookie response completes", async ({
  page,
}) => {
  await register(page, "logout-pending");
  let releaseLogout;
  let requestStarted;
  const released = new Promise((resolve) => (releaseLogout = resolve));
  const started = new Promise((resolve) => (requestStarted = resolve));
  await page.route("**/api/auth/logout", async (route) => {
    requestStarted();
    await released;
    await route.continue();
  });
  try {
    await page.click("#logout");
    await started;
    await expect(page.locator("#auth-screen")).toBeVisible();
    await expect(page.locator("#login-email")).toHaveValue("");
    await expect(page.locator("#login-form button[type=submit]")).toHaveText(
      "Завершаем выход…",
    );
    for (const selector of [
      "#login-email",
      "#login-password",
      "#register-name",
      "#mode-login",
      "#mode-register",
      "#generate-email",
      "#login-form button[type=submit]",
    ])
      await expect(page.locator(selector)).toBeDisabled();
  } finally {
    releaseLogout();
  }
  await expect(page.locator("#login-email")).toBeEnabled();
  await expect(page.locator("#login-form button[type=submit]")).toHaveText(
    "Создать аккаунт",
  );
  await page.fill("#login-email", "next-draft@example.test");
  await page.fill("#login-password", password);
  await page.click("#mode-login");
  await expect(page.locator("#login-email")).toHaveValue(
    "next-draft@example.test",
  );
  await expect(page.locator("#login-password")).toHaveValue(password);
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

test("logout and account change in shared tabs clear private views and drafts", async ({
  browser,
}) => {
  const context = await browser.newContext();
  const a = await context.newPage(),
    b = await context.newPage();
  await register(a, "shared-a");
  await a.click("#add-idea");
  await a.locator("#idea-form [name=title]").fill("PRIVATE_SHARED_A");
  await a.locator("#idea-form [name=description]").fill("Запись только А");
  await a.locator("#idea-form .wide").click();
  await expect(a.locator(".idea")).toHaveCount(4);
  await b.goto("/");
  await expect(b.locator("#workspace")).toBeVisible();
  await a.click("#add-idea");
  await a.locator("#idea-form [name=title]").fill("PRIVATE_DRAFT_A");
  await b.click("#logout");
  await expect(a.locator("#auth-screen")).toBeVisible();
  await expect(a.locator("#idea-dialog")).not.toBeVisible();
  await expect(a.locator("#idea-form [name=title]")).toHaveValue("");
  await register(b, "shared-b");
  await expect(a.locator("#workspace")).toBeVisible();
  await expect(a.locator(".idea")).toHaveCount(3);
  await expect(a.locator("#account-name")).toHaveText("shared-b");
  await expect(a.locator("#ideas")).not.toContainText("PRIVATE_SHARED_A");
  await a.click("#add-idea");
  await expect(a.locator("#idea-form [name=title]")).toHaveValue("");
  await expect(a.locator("#idea-form .wide")).toBeEnabled();
  await a.keyboard.press("Escape");
  await context.close();
});
test("server rejects a stale-tab save even when cross-tab notices are unavailable", async ({
  browser,
}) => {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    globalThis.BroadcastChannel = undefined;
    window.addEventListener(
      "storage",
      (e) => e.stopImmediatePropagation(),
      true,
    );
    window.addEventListener("focus", (e) => e.stopImmediatePropagation(), true);
    document.addEventListener(
      "visibilitychange",
      (e) => e.stopImmediatePropagation(),
      true,
    );
  });
  const a = await context.newPage(),
    b = await context.newPage();
  await register(a, "silent-a");
  await a.click("#add-idea");
  await a.locator("#idea-form [name=title]").fill("PRIVATE_SILENT_A");
  await a.locator("#idea-form [name=description]").fill("Только А");
  await a.locator("#idea-form .wide").click();
  await expect(a.locator(".idea")).toHaveCount(4);
  await b.goto("/");
  await expect(b.locator("#workspace")).toBeVisible();
  await b.click("#logout");
  await register(b, "silent-b");
  await b.click("#add-idea");
  await b.locator("#idea-form [name=title]").fill("PRIVATE_SILENT_B");
  await b.locator("#idea-form [name=description]").fill("Только Б");
  await b.locator("#idea-form .wide").click();
  await expect(b.locator(".idea")).toHaveCount(4);
  const saved = a.waitForResponse(
    (r) =>
      r.url().endsWith("/api/collection") && r.request().method() === "PUT",
  );
  await a
    .locator(".idea .heart")
    .first()
    .evaluate((button) => button.click());
  const response = await saved;
  expect(response.status()).toBe(409);
  expect((await response.json()).code).toBe("SESSION_CHANGED");
  await expect(a.locator("#auth-screen")).toBeVisible();
  await b.reload();
  await expect(b.locator("#ideas")).toContainText("PRIVATE_SILENT_B");
  await expect(b.locator("#ideas")).not.toContainText("PRIVATE_SILENT_A");
  await context.close();
});
test("legacy import restores estimates, seed favorites and checked tasks without changing browser copy", async ({
  page,
}) => {
  const legacy = await import("../../shared/schema.js").then((m) =>
    m.createInitialCollection(),
  );
  legacy.cost.hours = 9;
  legacy.tasks[0].done = true;
  legacy.ideas[1].favorite = false;
  const original = JSON.stringify(legacy);
  await page.goto("/");
  await page.evaluate(
    (raw) => localStorage.setItem("photo-assistant-v1", raw),
    original,
  );
  await register(page, "legacy-ui");
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "Перенести данные ИДЗ1", exact: true })
    .click();
  await expect(page.locator("#status")).toContainText("Импорт завершён");
  await page.click("[data-tab=cost]");
  await expect(page.locator("#cost-form [name=hours]")).toHaveValue("9");
  await page.click("[data-tab=checklist]");
  await expect(page.locator(".task.checked")).toHaveCount(1);
  await page.click("[data-tab=ideas]");
  await expect(page.locator(".idea .heart[aria-pressed=true]")).toHaveCount(0);
  await page.reload();
  await page.click("[data-tab=cost]");
  await expect(page.locator("#cost-form [name=hours]")).toHaveValue("9");
  expect(
    await page.evaluate(() => localStorage.getItem("photo-assistant-v1")),
  ).toBe(original);
});

test("account change during image decoding cannot save A photo or clear B draft", async ({
  browser,
}) => {
  const context = await browser.newContext(),
    a = await context.newPage(),
    b = await context.newPage();
  await register(a, "photo-race-a");
  await a.evaluate(() => {
    const NativeImage = window.Image;
    window.Image = function (...args) {
      const image = new NativeImage(...args);
      Object.defineProperty(image, "onload", {
        set(handler) {
          image.addEventListener(
            "load",
            (event) => {
              window.__photoWaiting = true;
              window.__finishPhoto = () => handler.call(image, event);
            },
            { once: true },
          );
        },
      });
      return image;
    };
  });
  await a.click("#add-idea");
  await a.locator("#idea-form [name=title]").fill("PRIVATE_PENDING_PHOTO_A");
  await a.locator("#idea-form [name=description]").fill("Снимок А");
  await a
    .locator("#idea-form [name=photo]")
    .setInputFiles("assets/flowers.jpg");
  await a.locator("#idea-form .wide").click();
  await a.waitForFunction(() => window.__photoWaiting);
  await b.goto("/");
  await expect(b.locator("#workspace")).toBeVisible();
  await b.click("#logout");
  await register(b, "photo-race-b");
  await expect(a.locator("#account-name")).toHaveText("photo-race-b");
  await expect(a.locator("#workspace")).toBeVisible();
  await a.click("#add-idea");
  await a.locator("#idea-form [name=title]").fill("DRAFT_B_TO_KEEP");
  await a.evaluate(async () => {
    window.__finishPhoto();
    await new Promise((resolve) => setTimeout(resolve, 150));
  });
  await expect(a.locator("#idea-dialog")).toBeVisible();
  await expect(a.locator("#idea-form [name=title]")).toHaveValue(
    "DRAFT_B_TO_KEEP",
  );
  await expect(a.locator("#idea-form .wide")).toBeEnabled();
  await b.reload();
  await expect(b.locator(".idea")).toHaveCount(3);
  await expect(b.locator("#ideas")).not.toContainText(
    "PRIVATE_PENDING_PHOTO_A",
  );
  await context.close();
});
test("replacing a saved estimate on import requires separate confirmation", async ({
  page,
}) => {
  const legacy = await import("../../shared/schema.js").then((m) =>
    m.createInitialCollection(),
  );
  legacy.cost.hours = 9;
  legacy.tasks[0].done = true;
  await page.goto("/");
  await page.evaluate(
    (raw) => localStorage.setItem("photo-assistant-v1", raw),
    JSON.stringify(legacy),
  );
  await register(page, "legacy-cost-conflict");
  await page.click("[data-tab=cost]");
  await page.locator("#cost-form [name=hours]").fill("4");
  await page.locator("#cost-form button[type=submit]").click();
  await expect(page.locator("#status")).toContainText("Расчёт сохранён");
  const keep = async (dialog) => {
    if (dialog.message().includes("уже есть своя смета"))
      await dialog.dismiss();
    else await dialog.accept();
  };
  page.on("dialog", keep);
  await page
    .getByRole("button", { name: "Перенести данные ИДЗ1", exact: true })
    .click();
  await expect(page.locator("#status")).toContainText(
    "Текущая смета оставлена",
  );
  await expect(page.locator("#cost-form [name=hours]")).toHaveValue("4");
  page.off("dialog", keep);
  page.on("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "Перенести данные ИДЗ1", exact: true })
    .click();
  await expect(page.locator("#cost-form [name=hours]")).toHaveValue("9");
  await page.reload();
  await page.click("[data-tab=cost]");
  await expect(page.locator("#cost-form [name=hours]")).toHaveValue("9");
});
