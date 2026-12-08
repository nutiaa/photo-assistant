import { $, element, action, empty, announce, readPhoto } from "../ui.js";
import { tags, costDefaults } from "../../shared/schema.js";

export function initGenerator(store) {
  const briefThemes = {
    Портрет: [
      "Портрет без лица",
      "Человек и его любимая вещь",
      "Тихая эмоция",
      "Портрет через отражение",
      "Движение вместо позы",
    ],
    Предметы: [
      "Натюрморт одного цвета",
      "Обычный предмет как скульптура",
      "Следы прошедшего дня",
      "История одного цветка",
      "Три вещи с разной фактурой",
    ],
    Прогулка: [
      "Геометрия знакомой улицы",
      "Маленькое среди большого",
      "Окна и чужие истории",
      "Город в отражениях",
      "Место, мимо которого проходишь",
    ],
  };
  const briefLights = [
    "Мягкий свет из окна",
    "Боковой свет и глубокая тень",
    "Первые лучи после рассвета",
    "Только отражённый свет",
    "Контровой свет",
    "Пасмурный день",
  ];
  const briefLimits = [
    "Сделай историю ровно из трёх кадров",
    "Используй только один цветовой акцент",
    "Сними всё с одной точки",
    "Оставь две трети кадра пустыми",
    "Покажи сюжет через детали",
    "Не показывай главный объект целиком",
  ];
  const pick = (values) => values[Math.floor(Math.random() * values.length)];
  function renderBrief() {
    const brief = store.state.brief;
    const result = $("#brief-result");
    if (!brief || typeof brief.theme !== "string") {
      result.replaceChildren(
        element("p", "eyebrow", "ПУСТОЙ ЛИСТ — ТОЖЕ НАЧАЛО"),
        element("h3", "", "А что, если…"),
        element("p", "", "Выбери жанр и получи небольшое задание."),
      );
      return;
    }
    result.replaceChildren();
    const star = element("span", "paper-star");
    star.setAttribute("aria-hidden", "true");
    result.append(
      star,
      element("p", "eyebrow", "ЗАДАНИЕ ДЛЯ ТЕБЯ / " + brief.genre),
      element("h3", "", brief.theme),
    );
    for (const [label, text] of [
      ["Свет", brief.light],
      ["Ограничение", brief.limit],
    ]) {
      const part = element("div", "brief-part");
      part.append(
        element("span", "section-label", label),
        element("p", "", text),
      );
      result.append(part);
    }
    const saved = Boolean(
      brief.savedIdeaId &&
        store.state.ideas.some((i) => i.id === brief.savedIdeaId),
    );
    const save = action(
      saved ? "Уже в коллекции ✓" : "Сохранить в идеи →",
      "Сохранить творческое задание в идеи",
      async () => {
        const current = store.state.brief;
        if (!current) return;
        if (
          current.savedIdeaId &&
          store.state.ideas.some((i) => i.id === current.savedIdeaId)
        )
          return;
        const id = crypto.randomUUID();
        if (
          await store.update((s) => {
            s.ideas.unshift({
              id,
              title: current.theme,
              description:
                "Свет: " + current.light + "\nОграничение: " + current.limit,
              tag:
                current.genre === "Портрет"
                  ? "Портрет"
                  : current.genre === "Предметы"
                    ? "Детали"
                    : "Локация",
              photo: "",
              favorite: false,
              created: Date.now(),
            });
            s.brief.savedIdeaId = id;
          })
        )
          announce("Задание сохранено. Оно ждёт во «Вдохновении».");
      },
      "primary",
    );
    save.disabled = saved;
    result.append(save);
  }
  $("#brief-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const selected = $("#brief-genre").value;
    const genre =
      selected === "Любой жанр" ? pick(Object.keys(briefThemes)) : selected;
    const themes = briefThemes[genre];
    if (!themes) return;
    const brief = {
      genre,
      theme: pick(themes),
      light: pick(briefLights),
      limit: pick(briefLimits),
      savedIdeaId: null,
    };
    if (
      store.state.brief &&
      brief.theme === store.state.brief.theme &&
      brief.light === store.state.brief.light &&
      brief.limit === store.state.brief.limit
    )
      brief.theme = themes[(themes.indexOf(brief.theme) + 1) % themes.length];
    store.update((s) => (s.brief = brief));
  });

  return renderBrief;
}
