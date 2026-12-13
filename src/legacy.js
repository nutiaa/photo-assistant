import {
  createInitialCollection,
  costDefaults,
  tags,
} from "../shared/schema.js";

// Import is a non-destructive merge. Neither reading nor merging writes browser storage.
const importError = () => {
  throw new Error(
    "Старое сохранение повреждено или имеет неподдерживаемый формат.",
  );
};
const object = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value))
    importError();
  return value;
};
const text = (value, max, min = 0) => {
  if (
    typeof value !== "string" ||
    value.length > max ||
    value.trim().length < min
  )
    importError();
  return value.trim();
};
const number = (value, min, max, integer = false) => {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    (integer && !Number.isInteger(value))
  )
    importError();
  return value;
};
const bool = (value) => {
  if (typeof value !== "boolean") importError();
  return value;
};
const id = (value) => text(value, 100, 1);
const photo = (value) => {
  if (value === "") return value;
  if (
    typeof value !== "string" ||
    value.length > 1500000 ||
    !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    importError();
  return value;
};
function records(value, clean) {
  if (!Array.isArray(value) || value.length > 500) importError();
  const result = value.map((item) => clean(object(item)));
  if (new Set(result.map((item) => item.id)).size !== result.length)
    importError();
  return result;
}
function normalizeLegacy(value) {
  const source = object(value);
  const data = {
    ideas: records(source.ideas, (item) => {
      if (!tags.includes(item.tag)) importError();
      return {
        id: id(item.id),
        title: text(item.title, 80, 1),
        description: text(item.description, 600, 1),
        tag: item.tag,
        favorite: bool(item.favorite),
        photo: photo(item.photo),
        created: number(item.created, 0, 8640000000000000),
      };
    }),
    shoots: records(source.shoots, (item) => {
      if (
        typeof item.date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(item.date) ||
        !Number.isFinite(new Date(item.date).getTime())
      )
        importError();
      return {
        id: id(item.id),
        title: text(item.title, 80, 1),
        date: item.date,
        location: text(item.location, 150, 1),
        notes: text(item.notes, 600),
        done: bool(item.done),
      };
    }),
    tasks: records(source.tasks, (item) => ({
      id: id(item.id),
      title: text(item.title, 120, 1),
      done: bool(item.done),
    })),
  };
  if (Object.hasOwn(source, "locations")) {
    data.locations = records(source.locations, (item) => {
      if (!["Природа", "Город", "Студия", "Интерьер"].includes(item.kind))
        importError();
      return {
        id: id(item.id),
        title: text(item.title, 80, 1),
        address: text(item.address, 200, 1),
        kind: item.kind,
        light: text(item.light, 160),
        notes: text(item.notes, 600),
        photo: photo(item.photo),
      };
    });
  }
  if (Object.hasOwn(source, "cost")) {
    object(source.cost);
    data.cost = {};
    for (const key of Object.keys(costDefaults)) {
      data.cost[key] = number(
        source.cost[key],
        0,
        key === "discount"
          ? 100
          : key === "hours"
            ? 1000
            : key === "photos"
              ? 100000
              : 10000000,
        !["discount", "hours"].includes(key),
      );
    }
  }
  if (Object.hasOwn(source, "brief")) {
    data.brief = null;
    if (source.brief !== null) {
      const item = object(source.brief);
      if (!["Портрет", "Предметы", "Прогулка"].includes(item.genre))
        importError();
      data.brief = {
        genre: item.genre,
        theme: text(item.theme, 80, 1),
        light: text(item.light, 160, 1),
        limit: text(item.limit, 300, 1),
        savedIdeaId: item.savedIdeaId === null ? null : id(item.savedIdeaId),
      };
    }
  }
  return data;
}
function sameRecord(left, right, { ignoreCreated = false } = {}) {
  if (!left || !right) return false;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every(
    (key) => (ignoreCreated && key === "created") || left[key] === right[key],
  );
}
function defaultCost(value) {
  return (
    value &&
    Object.keys(costDefaults).every((key) => value[key] === costDefaults[key])
  );
}
export function readLegacy(storage = localStorage) {
  const raw = storage.getItem("photo-assistant-v1");
  if (!raw) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    importError();
  }
  return normalizeLegacy(parsed);
}
export function mergeLegacy(target, legacy, { replaceCost = false } = {}) {
  // Validate the entire source first so a malformed tail cannot cause a partial import.
  const source = normalizeLegacy(legacy);
  const initial = createInitialCollection();
  const summary = {
    added: 0,
    restoredSeeds: 0,
    conflicts: 0,
    costImported: false,
    briefImported: false,
  };
  for (const key of ["ideas", "shoots", "tasks", "locations"]) {
    const baseline = new Map(initial[key].map((item) => [item.id, item]));
    const current = new Map(target[key].map((item, index) => [item.id, index]));
    for (const item of source[key] || []) {
      const index = current.get(item.id);
      if (index === undefined) {
        current.set(item.id, target[key].length);
        target[key].push(structuredClone(item));
        summary.added++;
      } else if (sameRecord(target[key][index], item)) {
        // Already imported. Keep exact object values and do not duplicate records.
      } else if (
        sameRecord(target[key][index], baseline.get(item.id), {
          ignoreCreated: key === "ideas",
        })
      ) {
        target[key][index] = structuredClone(item);
        summary.restoredSeeds++;
      } else {
        summary.conflicts++;
      }
    }
  }
  if (source.cost && (replaceCost || defaultCost(target.cost))) {
    target.cost = structuredClone(source.cost);
    summary.costImported = true;
  }
  if (!target.brief && source.brief) {
    target.brief = structuredClone(source.brief);
    summary.briefImported = true;
  }
  return summary;
}
