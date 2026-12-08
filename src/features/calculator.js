import { $, element, action, empty, announce, readPhoto } from "../ui.js";
import { tags, costDefaults } from "../../shared/schema.js";

export function initCalculator(store) {
  const rubles = new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 0,
  });
  function readCost() {
    const form = $("#cost-form");
    if (!form.checkValidity()) return null;
    const value = {};
    for (const key of Object.keys(costDefaults)) {
      const input = form.elements[key];
      const number = Number(input.value);
      if (input.value.trim() === "" || !Number.isFinite(number)) return null;
      value[key] = number;
    }
    return value;
  }
  function renderCost() {
    const cost = readCost();
    const list = $("#cost-breakdown");
    list.replaceChildren();
    if (!cost) {
      $("#cost-total").textContent = "—";
      $("#cost-error").textContent =
        "Проверь числа: расходы не могут быть отрицательными, скидка — от 0 до 100%.";
      return;
    }
    $("#cost-error").textContent = "";
    const shooting = Math.round(cost.hours * cost.rate),
      retouch = Math.round(cost.photos * cost.retouch);
    const subtotal = shooting + cost.studio + cost.travel + cost.gear + retouch;
    const discount = Math.round((subtotal * cost.discount) / 100);
    for (const [label, amount] of [
      ["Съёмка", shooting],
      ["Студия", cost.studio],
      ["Дорога", cost.travel],
      ["Аренда техники", cost.gear],
      ["Ретушь", retouch],
      ["Скидка", -discount],
    ]) {
      const row = element("div");
      row.append(
        element("dt", "", label),
        element("dd", "", rubles.format(amount)),
      );
      list.append(row);
    }
    $("#cost-total").textContent = rubles.format(subtotal - discount);
  }
  $("#cost-form").addEventListener("input", renderCost);
  $("#cost-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const value = readCost();
    if (!value) return;
    if (await store.update((s) => (s.cost = value)))
      announce("Расчёт сохранён. Вернёшься — он будет здесь.");
  });

  function restore() {
    for (const key of Object.keys(costDefaults)) {
      const input = $("#cost-form").elements[key];
      const value = store.state.cost?.[key];
      input.value =
        Number.isFinite(value) &&
        value >= Number(input.min) &&
        value <= Number(input.max)
          ? value
          : costDefaults[key];
    }
  }
  restore();

  return () => {
    restore();
    renderCost();
  };
}
