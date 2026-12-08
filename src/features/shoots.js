import { $, element, action, empty, announce, readPhoto } from "../ui.js";
import { tags, costDefaults } from "../../shared/schema.js";

export function initShoots(store) {
  function renderShoots() {
    $("#shoot-total").textContent = store.state.shoots.filter(
      (s) => !s.done,
    ).length;
    const list = $("#shoots");
    list.replaceChildren();
    if (!store.state.shoots.length) {
      empty(
        list,
        "Пока ни одной съёмки. Выбери день, место и дай своей идее случиться.",
      );
      return;
    }
    const sorted = [...store.state.shoots].sort(
      (a, b) => Number(a.done) - Number(b.done) || a.date.localeCompare(b.date),
    );
    for (const shoot of sorted) {
      const card = element(
        "article",
        "card shoot" + (shoot.done ? " done" : ""),
      );
      const body = element("div", "card-body");
      const time = element(
        "time",
        "",
        new Intl.DateTimeFormat("ru", {
          day: "numeric",
          month: "long",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date(shoot.date)),
      );
      time.dateTime = shoot.date;
      body.append(
        time,
        element("h3", "", shoot.title),
        element("p", "", shoot.location),
      );
      if (shoot.notes) body.append(element("p", "", shoot.notes));
      const bottom = element("div", "card-bottom");
      bottom.append(
        action(
          shoot.done ? "↶ Вернуть в планы" : "✓ Съёмка завершена",
          "Изменить статус: " + shoot.title,
          () =>
            store.update((s) => {
              const item = s.shoots.find((i) => i.id === shoot.id);
              item.done = !item.done;
            }),
          "finish",
        ),
        action(
          "Удалить",
          "Удалить съёмку: " + shoot.title,
          () => {
            if (confirm("Удалить эту съёмку?"))
              store.update(
                (s) => (s.shoots = s.shoots.filter((i) => i.id !== shoot.id)),
              );
          },
          "delete",
        ),
      );
      body.append(bottom);
      card.append(body);
      list.append(card);
    }
  }
  $("#add-shoot").addEventListener("click", () =>
    $("#shoot-dialog").showModal(),
  );
  $("#shoot-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const title = data.get("title").trim(),
      location = data.get("location").trim(),
      date = data.get("date");
    if (
      !title ||
      !location ||
      !date ||
      !Number.isFinite(new Date(date).getTime())
    )
      return announce("Заполни название, место и дату.");
    if (
      await store.update((s) =>
        s.shoots.push({
          id: crypto.randomUUID(),
          title,
          location,
          date,
          notes: data.get("notes").trim(),
          done: false,
        }),
      )
    ) {
      form.reset();
      $("#shoot-dialog").close();
      announce("Съёмка добавлена в планы.");
    }
  });

  return renderShoots;
}
