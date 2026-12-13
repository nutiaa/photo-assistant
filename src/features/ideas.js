import { $, element, action, empty, announce, readPhoto } from "../ui.js";
import { tags, costDefaults } from "../../shared/schema.js";

export function initIdeas(store) {
  let tagFilter = "",
    favoritesOnly = false;
  function renderIdeas() {
    $("#total").textContent = store.state.ideas.length;
    const filters = $("#filters");
    filters.replaceChildren();
    for (const tag of ["", ...tags]) {
      const b = action(
        tag || "Все идеи",
        "Фильтр: " + (tag || "все идеи"),
        () => {
          tagFilter = tag;
          renderIdeas();
        },
        tagFilter === tag ? "selected" : "",
      );
      b.setAttribute("aria-pressed", String(tagFilter === tag));
      filters.append(b);
    }
    const query = $("#search").value.trim().toLocaleLowerCase("ru");
    const ideas = store.state.ideas.filter(
      (idea) =>
        (!tagFilter || idea.tag === tagFilter) &&
        (!favoritesOnly || idea.favorite) &&
        (!query ||
          (idea.title + " " + idea.description + " " + idea.tag)
            .toLocaleLowerCase("ru")
            .includes(query)),
    );
    const list = $("#ideas");
    list.replaceChildren();
    if (!ideas.length) {
      empty(
        list,
        store.state.ideas.length
          ? "Здесь пока тихо. Попробуй другой тег или поисковый запрос."
          : "Первая идея — начало истории. Добавь то, что тебя вдохновляет.",
      );
      return;
    }
    for (const idea of ideas) {
      const card = element("article", "card idea");
      const visual = element(
        "div",
        "visual art-" + (Math.max(0, tags.indexOf(idea.tag)) % 3),
      );
      const demoPhoto = {
        "demo-1": "assets/flowers.jpg",
        "demo-2": "assets/portrait.jpg",
        "demo-3": "assets/forest.jpg",
      }[idea.id];
      if (idea.photo || demoPhoto) {
        const img = element("img");
        img.src = idea.photo || demoPhoto;
        img.alt = "Референс: " + idea.title;
        visual.append(img);
      } else {
        const symbol = element(
          "span",
          "art-symbol",
          ["✧", "◌", "✧", "❋"][Math.max(0, tags.indexOf(idea.tag))],
        );
        symbol.setAttribute("aria-hidden", "true");
        visual.append(symbol);
      }
      visual.append(element("span", "tag", idea.tag));
      const heart = action(
        idea.favorite ? "♥" : "♡",
        (idea.favorite ? "Убрать из избранного: " : "В избранное: ") +
          idea.title,
        () => {
          store.update((s) => {
            const item = s.ideas.find((i) => i.id === idea.id);
            item.favorite = !item.favorite;
          });
        },
        "heart",
      );
      heart.setAttribute("aria-pressed", String(idea.favorite));
      visual.append(heart);
      const body = element("div", "card-body");
      body.append(
        element("h3", "", idea.title),
        element("p", "", idea.description),
      );
      const bottom = element("div", "card-bottom");
      bottom.append(
        element(
          "span",
          "",
          new Intl.DateTimeFormat("ru", {
            day: "numeric",
            month: "long",
          }).format(new Date(idea.created)),
        ),
        action(
          "Удалить",
          "Удалить идею: " + idea.title,
          () => {
            if (confirm("Удалить идею «" + idea.title + "»?"))
              store.update(
                (s) => (s.ideas = s.ideas.filter((i) => i.id !== idea.id)),
              );
          },
          "delete",
        ),
      );
      body.append(bottom);
      card.append(visual, body);
      list.append(card);
    }
  }
  $("#search").addEventListener("input", renderIdeas);
  $("#favorite-filter").addEventListener("click", () => {
    favoritesOnly = !favoritesOnly;
    $("#favorite-filter").setAttribute("aria-pressed", String(favoritesOnly));
    renderIdeas();
  });
  for (const selector of ["#add-top", "#add-idea"])
    $(selector).addEventListener("click", () => $("#idea-dialog").showModal());
  $("#idea-form").addEventListener("submit", async (e) => {
    const scope = store.capture();
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const title = data.get("title").trim(),
      description = data.get("description").trim();
    if (!title || !description) return announce("Заполни название и описание.");
    const button = form.querySelector('button[type="submit"],button.wide');
    button.disabled = true;
    try {
      const photo = await readPhoto(data.get("photo"));
      if (
        (await store.update(
          (s) =>
            s.ideas.unshift({
              id: crypto.randomUUID(),
              title,
              description,
              tag: data.get("tag"),
              photo,
              favorite: false,
              created: Date.now(),
            }),
          { scope },
        )) &&
        store.isCurrent(scope)
      ) {
        tagFilter = "";
        favoritesOnly = false;
        $("#search").value = "";
        $("#favorite-filter").setAttribute("aria-pressed", "false");
        renderIdeas();
        form.reset();
        $("#idea-dialog").close();
        announce("Идея сохранена. Пусть станет красивым кадром.");
      }
    } catch (error) {
      if (store.isCurrent(scope)) announce(error.message);
    } finally {
      if (store.isCurrent(scope)) button.disabled = false;
    }
  });

  renderIdeas.reset = () => {
    tagFilter = "";
    favoritesOnly = false;
    $("#favorite-filter").setAttribute("aria-pressed", "false");
  };
  return renderIdeas;
}
