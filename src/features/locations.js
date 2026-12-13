import { $, element, action, empty, announce, readPhoto } from "../ui.js";
import { tags, costDefaults } from "../../shared/schema.js";

export function initLocations(store) {
  function renderLocations() {
    const list = $("#locations");
    list.replaceChildren();
    const all = Array.isArray(store.state.locations)
      ? store.state.locations
      : [];
    const query = $("#location-search").value.trim().toLocaleLowerCase("ru");
    const kind = $("#location-filter").value;
    const visible = all.filter(
      (item) =>
        (!kind || item.kind === kind) &&
        (!query ||
          [item.title, item.address, item.light, item.notes]
            .join(" ")
            .toLocaleLowerCase("ru")
            .includes(query)),
    );
    if (!visible.length) {
      empty(
        list,
        all.length
          ? "Ничего не нашлось. Попробуй другой запрос или тип места."
          : "У каждого фотографа есть особенные места. Сохрани первое — с адресом, светом и своими заметками.",
      );
      return;
    }
    for (const item of visible) {
      const card = element("article", "card location-card");
      const cover = element("div", "visual location-cover");
      if (item.photo) {
        const img = element("img");
        img.src = item.photo;
        img.alt = "Локация: " + item.title;
        cover.append(img);
      } else cover.append(element("span", "art-symbol", "✧"));
      cover.append(element("span", "tag", item.kind));
      const body = element("div", "card-body");
      body.append(
        element("h3", "", item.title),
        element("p", "location-address", item.address),
      );
      if (item.light)
        body.append(element("p", "location-light", "Свет: " + item.light));
      if (item.notes) body.append(element("p", "", item.notes));
      const bottom = element("div", "card-bottom");
      bottom.append(
        action(
          "Изменить",
          "Изменить локацию: " + item.title,
          () => {
            const form = $("#location-form");
            form.reset();
            for (const field of [
              "id",
              "title",
              "address",
              "kind",
              "light",
              "notes",
            ])
              form.elements[field].value = item[field] || "";
            $("#location-dialog-title").textContent = "Изменить место";
            $("#location-dialog").showModal();
          },
          "delete",
        ),
        action(
          "Удалить",
          "Удалить локацию: " + item.title,
          () => {
            if (confirm("Удалить локацию «" + item.title + "»?"))
              store.update(
                (s) =>
                  (s.locations = (s.locations || []).filter(
                    (i) => i.id !== item.id,
                  )),
              );
          },
          "delete",
        ),
      );
      body.append(bottom);
      card.append(cover, body);
      list.append(card);
    }
  }
  $("#add-location").addEventListener("click", () => {
    const form = $("#location-form");
    form.reset();
    form.elements.id.value = "";
    $("#location-dialog-title").textContent = "Сохранить место";
    $("#location-dialog").showModal();
  });
  $("#location-search").addEventListener("input", renderLocations);
  $("#location-filter").addEventListener("change", renderLocations);
  $("#location-form").addEventListener("submit", async (e) => {
    const scope = store.capture();
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const title = data.get("title").trim(),
      address = data.get("address").trim();
    if (!title || !address)
      return announce("Заполни название и адрес или ориентир.");
    const id = data.get("id");
    const old = (store.state.locations || []).find((i) => i.id === id);
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const file = data.get("photo");
      const photo =
        file && file.size ? await readPhoto(file) : old?.photo || "";
      const location = {
        id: id || crypto.randomUUID(),
        title,
        address,
        kind: data.get("kind"),
        light: data.get("light").trim(),
        notes: data.get("notes").trim(),
        photo,
      };
      if (
        (await store.update(
          (s) => {
            if (!Array.isArray(s.locations)) s.locations = [];
            const index = s.locations.findIndex((i) => i.id === location.id);
            if (index >= 0) s.locations[index] = location;
            else s.locations.unshift(location);
          },
          { scope },
        )) &&
        store.isCurrent(scope)
      ) {
        form.reset();
        $("#location-dialog").close();
        announce("Место сохранено в твоём атласе.");
      }
    } catch (error) {
      if (store.isCurrent(scope)) announce(error.message);
    } finally {
      if (store.isCurrent(scope)) button.disabled = false;
    }
  });

  return renderLocations;
}
