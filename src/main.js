import { $, announce, initNavigation } from "./ui.js";
import { createAuth } from "./auth.js";
import { createStore } from "./storage.js";
import { initIdeas } from "./features/ideas.js";
import { initShoots } from "./features/shoots.js";
import { initChecklist } from "./features/checklist.js";
import { initCalculator } from "./features/calculator.js";
import { initLocations } from "./features/locations.js";
import { initGenerator } from "./features/generator.js";

const auth = createAuth();
const store = createStore(auth, announce);
const renders = [
  initIdeas(store),
  initShoots(store),
  initChecklist(store),
  initCalculator(store),
  initLocations(store),
  initGenerator(store),
];
store.subscribe(() => renders.forEach((render) => render()));
initNavigation();
let registering = false;
let loggingOut = false;
const signInLabel = () =>
  registering ? "Создать аккаунт" : "Войти в пространство";
function mode(value) {
  registering = value;
  $("#register-name-label").hidden = !value;
  $("#register-name").required = value;
  $("#register-email-help").hidden = !value;
  $("#mode-login").setAttribute("aria-pressed", String(!value));
  $("#mode-register").setAttribute("aria-pressed", String(value));
  $("#login-password").autocomplete = value
    ? "new-password"
    : "current-password";
  $("#login-error").textContent = "";
  $("#login-form button[type=submit]").textContent = signInLabel();
}
$("#mode-login").addEventListener("click", () => mode(false));
$("#mode-register").addEventListener("click", () => mode(true));
$("#generate-email").addEventListener("click", () => {
  $("#login-email").value =
    `photo-${crypto.randomUUID().replaceAll("-", "")}@example.test`;
  $("#login-error").textContent = "";
  $("#login-email").focus();
});
function showWorkspace(visible) {
  $("#auth-screen").hidden = visible;
  $("#workspace").hidden = !visible;
  document.body.classList.toggle("signed-in", visible);
}
auth.subscribe(async (user) => {
  showWorkspace(false);
  document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
  document.querySelectorAll("#workspace form, dialog form").forEach((form) => {
    form.reset();
    form
      .querySelectorAll("button[type=submit],button.wide")
      .forEach((button) => (button.disabled = false));
  });
  $("#search").value = "";
  $("#location-search").value = "";
  $("#location-filter").value = "";
  document.querySelector("[data-tab=ideas]").click();
  for (const render of renders) render.reset?.();
  store.clear();
  if (!user) return;
  try {
    const loaded = await store.load();
    if (loaded && auth.user?.id === user.id) {
      $("#account-name").textContent = user.name;
      showWorkspace(true);
    }
  } catch (error) {
    $("#login-error").textContent = error.message;
  }
});
$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (loggingOut) return;
  const button = event.currentTarget.querySelector("button[type=submit]");
  button.disabled = true;
  $("#login-error").textContent = "";
  try {
    if (registering)
      await auth.register(
        $("#register-name").value.trim(),
        $("#login-email").value.trim(),
        $("#login-password").value,
      );
    else
      await auth.login(
        $("#login-email").value.trim(),
        $("#login-password").value,
      );
    $("#login-password").value = "";
  } catch (error) {
    $("#login-error").textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
$("#logout").addEventListener("click", async () => {
  if (loggingOut) return;
  loggingOut = true;
  $("#login-form").reset();
  const controls = document.querySelectorAll(
    "#auth-screen input, #auth-screen button",
  );
  controls.forEach((control) => (control.disabled = true));
  $("#login-form button[type=submit]").textContent = "Завершаем выход…";
  try {
    await auth.logout();
  } catch (error) {
    announce(error.message);
  } finally {
    loggingOut = false;
    controls.forEach((control) => (control.disabled = false));
    $("#login-form button[type=submit]").textContent = signInLabel();
    if (!auth.user) $("#login-email").focus();
  }
});
mode(false);
try {
  await auth.restore();
} catch (error) {
  $("#login-error").textContent =
    "Не удалось подключиться к серверу. Проверь соединение и обнови страницу.";
}

const importButton = document.createElement("button");
importButton.className = "btn";
importButton.type = "button";
importButton.textContent = "Перенести данные ИДЗ1";
importButton.hidden = true;
$(".account").append(importButton);
try {
  importButton.hidden = !localStorage.getItem("photo-assistant-v1");
} catch {}
importButton.addEventListener("click", async () => {
  const scope = store.capture();
  if (
    !confirm(
      "Добавить записи старой браузерной версии в текущий аккаунт? Старое сохранение останется нетронутым.",
    )
  )
    return;
  try {
    const { readLegacy, mergeLegacy } = await import("./legacy.js");
    if (!store.isCurrent(scope)) return;
    const data = readLegacy();
    if (!data) return announce("Старое сохранение не найдено.");
    const currentCost = store.state.cost;
    const differentCost =
      data.cost &&
      Object.keys(data.cost).some((key) => data.cost[key] !== currentCost[key]);
    const { costDefaults } = await import("../shared/schema.js");
    if (!store.isCurrent(scope)) return;
    const hasCustomCost = Object.keys(costDefaults).some(
      (key) => currentCost[key] !== costDefaults[key],
    );
    const replaceCost = Boolean(
      differentCost &&
        hasCustomCost &&
        confirm(
          "В аккаунте уже есть своя смета. Заменить её сметой ИДЗ1? Отмена сохранит текущую смету, остальные записи будут перенесены.",
        ),
    );
    let summary;
    if (
      (await store.update(
        (next) => {
          summary = mergeLegacy(next, data, { replaceCost });
        },
        { scope },
      )) &&
      store.isCurrent(scope)
    ) {
      const details = summary.conflicts
        ? " Серверные правки сохранены: " + summary.conflicts + "."
        : "";
      const costNote =
        differentCost && !summary.costImported
          ? " Текущая смета оставлена без изменений."
          : "";
      announce(
        "Импорт завершён. Добавлено: " +
          summary.added +
          ", восстановлено начальных записей: " +
          summary.restoredSeeds +
          "." +
          details +
          costNote,
      );
    }
  } catch (error) {
    if (store.isCurrent(scope)) announce(error.message);
  }
});
