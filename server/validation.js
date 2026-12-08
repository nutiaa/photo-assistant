import { HttpError } from "./errors.js";
import { tags, costDefaults } from "../shared/schema.js";
const fail = () => {
  throw new HttpError(
    400,
    "Данные не прошли проверку. Проверь поля и попробуй снова.",
  );
};
const text = (value, max = 600, min = 0) => {
  if (
    typeof value !== "string" ||
    value.trim().length < min ||
    value.length > max
  )
    fail();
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
    fail();
  return value;
};
const bool = (value) => {
  if (typeof value !== "boolean") fail();
  return value;
};
const id = (value) => text(value, 100, 1);
function photo(value) {
  if (value === "") return "";
  if (
    typeof value !== "string" ||
    value.length > 1500000 ||
    !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    fail();
  return value;
}
function array(value, clean) {
  if (!Array.isArray(value) || value.length > 500) fail();
  const result = value.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) fail();
    return clean(item);
  });
  if (new Set(result.map((item) => item.id)).size !== result.length) fail();
  return result;
}
export function credentials(body, register = false) {
  const email = text(body?.email, 254, 3).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail();
  const password = body?.password;
  if (
    typeof password !== "string" ||
    password.length < 10 ||
    password.length > 128
  )
    fail();
  return {
    email,
    password,
    ...(register ? { name: text(body.name, 60, 2) } : {}),
  };
}
export function validateCollection(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail();
  const result = {
    ideas: array(value.ideas, (item) => {
      if (!tags.includes(item.tag)) fail();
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
    shoots: array(value.shoots, (item) => {
      if (
        typeof item.date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(item.date) ||
        !Number.isFinite(new Date(item.date).getTime())
      )
        fail();
      return {
        id: id(item.id),
        title: text(item.title, 80, 1),
        date: item.date,
        location: text(item.location, 150, 1),
        notes: text(item.notes, 600),
        done: bool(item.done),
      };
    }),
    tasks: array(value.tasks, (item) => ({
      id: id(item.id),
      title: text(item.title, 120, 1),
      done: bool(item.done),
    })),
    locations: array(value.locations, (item) => {
      if (!["Природа", "Город", "Студия", "Интерьер"].includes(item.kind))
        fail();
      return {
        id: id(item.id),
        title: text(item.title, 80, 1),
        address: text(item.address, 200, 1),
        kind: item.kind,
        light: text(item.light, 160),
        notes: text(item.notes, 600),
        photo: photo(item.photo),
      };
    }),
    cost: {},
    brief: null,
  };
  for (const key of Object.keys(costDefaults))
    result.cost[key] = number(
      value.cost?.[key],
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
  if (value.brief !== null) {
    const item = value.brief;
    if (!item || !["Портрет", "Предметы", "Прогулка"].includes(item.genre))
      fail();
    result.brief = {
      genre: item.genre,
      theme: text(item.theme, 80, 1),
      light: text(item.light, 160, 1),
      limit: text(item.limit, 300, 1),
      savedIdeaId: item.savedIdeaId === null ? null : id(item.savedIdeaId),
    };
  }
  return result;
}
