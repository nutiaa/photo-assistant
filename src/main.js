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
function mode(value) {
  registering = value;
  $("#register-name-label").hidden = !value;
  $("#register-name").required = value;
  $("#mode-login").setAttribute("aria-pressed", String(!value));
  $("#mode-register").setAttribute("aria-pressed", String(value));
  $("#login-password").autocomplete = value
    ? "new-password"
    : "current-password";
  $("#login-error").textContent = "";
  $("#login-form button[type=submit]").textContent = value
    ? "Создать аккаунт"
    : "Войти в пространство";
}
$("#mode-login").addEventListener("click", () => mode(false));
$("#mode-register").addEventListener("click", () => mode(true));
function showWorkspace(visible) {
  $("#auth-screen").hidden = visible;
  $("#workspace").hidden = !visible;
  document.body.classList.toggle("signed-in", visible);
}
auth.subscribe(async (user) => {
  showWorkspace(false);
  store.clear();
  if (!user) return;
  try {
    await store.load();
    if (auth.user?.id === user.id) {
      $("#account-name").textContent = user.name;
      showWorkspace(true);
    }
  } catch (error) {
    $("#login-error").textContent = error.message;
  }
});
$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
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
  try {
    await auth.logout();
    document
      .querySelectorAll("dialog[open]")
      .forEach((dialog) => dialog.close());
    $("#login-form").reset();
    $("#login-email").focus();
  } catch (error) {
    announce(error.message);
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
  if (
    !confirm(
      "Добавить записи старой браузерной версии в текущий аккаунт? Старое сохранение останется нетронутым.",
    )
  )
    return;
  try {
    const { readLegacy, mergeLegacy } = await import("./legacy.js");
    const data = readLegacy();
    if (!data) return announce("Старое сохранение не найдено.");
    if (await store.update((next) => mergeLegacy(next, data)))
      announce("Записи перенесены в текущий аккаунт.");
  } catch (error) {
    announce(error.message);
  }
});
