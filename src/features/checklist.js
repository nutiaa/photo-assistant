import { $, element, action, empty, announce, readPhoto } from "../ui.js";
import { tags, costDefaults } from "../../shared/schema.js";

export function initChecklist(store) {
  function renderTasks() {
    const list = $("#checklist");
    list.replaceChildren();
    const done = store.state.tasks.filter((t) => t.done).length;
    $("#progress").textContent = done + " из " + store.state.tasks.length;
    $("#progress-bar").max = store.state.tasks.length || 1;
    $("#progress-bar").value = done;
    $("#progress-bar").setAttribute(
      "aria-label",
      "Готово " + done + " из " + store.state.tasks.length,
    );
    for (const task of store.state.tasks) {
      const row = element("div", "task" + (task.done ? " checked" : ""));
      const label = element("label");
      label.className = "task-label";
      const checkbox = element("input");
      checkbox.type = "checkbox";
      checkbox.checked = task.done;
      checkbox.addEventListener("change", () => {
        store.update((s) => {
          s.tasks.find((t) => t.id === task.id).done = checkbox.checked;
        });
      });
      label.append(checkbox, element("span", "", task.title));
      row.append(
        label,
        action(
          "×",
          "Удалить пункт: " + task.title,
          () =>
            store.update(
              (s) => (s.tasks = s.tasks.filter((t) => t.id !== task.id)),
            ),
          "delete",
        ),
      );
      list.append(row);
    }
  }
  $("#task-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = new FormData(e.currentTarget).get("task").trim();
    if (!title) return;
    if (
      await store.update((s) =>
        s.tasks.push({ id: crypto.randomUUID(), title, done: false }),
      )
    )
      e.currentTarget.reset();
  });
  $("#reset-checklist").addEventListener("click", () =>
    store.update((s) => s.tasks.forEach((t) => (t.done = false))),
  );

  return renderTasks;
}
