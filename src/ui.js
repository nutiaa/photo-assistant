export const $ = (selector) => document.querySelector(selector);
let toastTimer;
export function announce(message) {
  $("#status").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#status").textContent = ""), 4200);
}
export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
export function action(text, label, handler, className) {
  const button = element("button", "btn " + (className || ""), text);
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.addEventListener("click", handler);
  return button;
}
export function empty(container, text) {
  container.append(element("p", "empty", text));
}
export function readPhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.size) return resolve("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
      return reject(new Error("Выбери фото JPEG, PNG или WebP."));
    if (file.size > 5 * 1024 * 1024)
      return reject(new Error("Фото больше 5 МБ. Выбери файл поменьше."));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Не удалось прочитать фото."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Не удалось открыть фото."));
      img.onload = () => {
        const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas
          .getContext("2d")
          .drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function initNavigation() {
  for (const tab of document.querySelectorAll("[data-tab]"))
    tab.addEventListener("click", () => {
      document.querySelectorAll("[data-tab]").forEach((button) => {
        button.classList.toggle("active", button === tab);
        button.setAttribute("aria-pressed", String(button === tab));
      });
      for (const name of [
        "ideas",
        "shoots",
        "checklist",
        "cost",
        "locations",
        "brief",
      ])
        $("#" + name + "-panel").hidden = name !== tab.dataset.tab;
    });
  for (const dialog of document.querySelectorAll("dialog")) {
    dialog
      .querySelector(".close")
      .addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        )
          dialog.close();
      }
    });
  }
}
