// Migration is explicit and never deletes the IDZ1 browser copy.
export function readLegacy(storage = localStorage) {
  const raw = storage.getItem("photo-assistant-v1");
  if (!raw) return null;
  const data = JSON.parse(raw);
  if (
    !data ||
    !["ideas", "shoots", "tasks"].every((key) => Array.isArray(data[key]))
  )
    throw Error("Старое сохранение не удалось прочитать.");
  return data;
}
export function mergeLegacy(target, legacy) {
  for (const key of ["ideas", "shoots", "tasks", "locations"]) {
    const existing = new Set(target[key].map((item) => item.id));
    const records = Array.isArray(legacy[key]) ? legacy[key] : [];
    target[key].push(
      ...records
        .filter((item) => !existing.has(item.id))
        .map((item) => structuredClone(item)),
    );
  }
  if (!target.brief && legacy.brief)
    target.brief = structuredClone(legacy.brief);
}
