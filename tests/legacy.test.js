import { test } from "node:test";
import assert from "node:assert/strict";
import { createInitialCollection, costDefaults } from "../shared/schema.js";
import { readLegacy, mergeLegacy } from "../src/legacy.js";

const idea = (id, title = "Старая идея") => ({
  ...createInitialCollection().ideas[0],
  id,
  title,
});

test("legacy import restores saved cost, checklist completion and seed favorites", () => {
  const old = createInitialCollection();
  old.cost = { ...old.cost, hours: 9, rate: 4100, discount: 10 };
  old.tasks[0].done = true;
  old.ideas[1].favorite = false;
  old.ideas[0].created = 123456;
  const next = createInitialCollection();
  const summary = mergeLegacy(next, old);
  assert.deepEqual(next.cost, old.cost);
  assert.equal(next.tasks[0].done, true);
  assert.equal(next.ideas[1].favorite, false);
  assert.equal(next.ideas[0].created, 123456);
  assert.equal(summary.costImported, true);
  assert(summary.restoredSeeds >= 2);
});

test("import is idempotent and does not mutate or rewrite the browser copy", () => {
  const old = createInitialCollection();
  old.ideas.push(idea("legacy"));
  old.tasks[0].done = true;
  old.cost.hours = 9;
  const raw = JSON.stringify(old);
  let writes = 0;
  const storage = { getItem: () => raw, setItem: () => writes++ };
  const data = readLegacy(storage);
  const sourceSnapshot = structuredClone(data);
  const next = createInitialCollection();
  mergeLegacy(next, data);
  const imported = structuredClone(next);
  mergeLegacy(next, data);
  assert.deepEqual(next, imported);
  assert.deepEqual(data, sourceSnapshot);
  assert.equal(next.ideas.length, 4);
  assert.equal(writes, 0);
  assert.equal(storage.getItem(), raw);
  next.ideas.at(-1).title = "Изменено на сервере";
  assert.equal(data.ideas.at(-1).title, "Старая идея");
});

test("existing server records and a non-default estimate win conflicts", () => {
  const old = createInitialCollection();
  old.ideas.push(idea("shared", "Старое название"));
  old.ideas[0].title = "Из браузера";
  old.tasks[0].done = false;
  old.cost.hours = 9;
  const next = createInitialCollection();
  next.ideas.push(idea("shared", "Новая серверная запись"));
  next.ideas[0].title = "Серверная правка";
  next.tasks[0].done = true;
  next.ideas[1].favorite = false;
  next.cost.hours = 5;
  const summary = mergeLegacy(next, old);
  assert.equal(next.ideas[0].title, "Серверная правка");
  assert.equal(next.ideas.at(-1).title, "Новая серверная запись");
  assert.equal(next.tasks[0].done, true);
  assert.equal(next.ideas[1].favorite, false);
  assert.equal(next.cost.hours, 5);
  assert.equal(summary.costImported, false);
  assert(summary.conflicts >= 3);
  mergeLegacy(next, old, { replaceCost: true });
  assert.equal(next.cost.hours, 9);
});

test("older snapshots without optional tool fields do not reset server data", () => {
  const old = createInitialCollection();
  delete old.locations;
  delete old.cost;
  delete old.brief;
  const next = createInitialCollection();
  next.cost.hours = 7;
  next.brief = {
    genre: "Прогулка",
    theme: "Город",
    light: "Утро",
    limit: "Три кадра",
    savedIdeaId: null,
  };
  mergeLegacy(next, readLegacy({ getItem: () => JSON.stringify(old) }));
  assert.equal(next.cost.hours, 7);
  assert.equal(next.brief.theme, "Город");
  assert.deepEqual(next.locations, []);
});

test("location photos, shoot state and generated brief are copied without references", () => {
  const old = createInitialCollection();
  old.locations.push({
    id: "place-1",
    title: "Студия",
    address: "Тестовый адрес",
    kind: "Студия",
    light: "Утро",
    notes: "Вход со двора",
    photo: "data:image/jpeg;base64,YQ==",
  });
  old.shoots.push({
    id: "shoot-1",
    title: "Съёмка",
    date: "2026-12-13T10:00",
    location: "Студия",
    notes: "Тест",
    done: true,
  });
  old.brief = {
    genre: "Портрет",
    theme: "Тихий портрет",
    light: "Окно",
    limit: "Три кадра",
    savedIdeaId: null,
  };
  const next = createInitialCollection();
  mergeLegacy(next, old);
  assert.deepEqual(next.locations, old.locations);
  assert.deepEqual(next.shoots, old.shoots);
  assert.deepEqual(next.brief, old.brief);
  next.locations[0].notes = "Изменено";
  assert.equal(old.locations[0].notes, "Вход со двора");
});

test("malformed legacy snapshots fail before any target change", () => {
  const base = createInitialCollection();
  const cases = [
    null,
    [],
    { ...base, ideas: undefined },
    { ...base, tasks: {} },
    { ...base, ideas: [null] },
    { ...base, ideas: [idea("same"), idea("same")] },
    { ...base, cost: null },
    { ...base, cost: { ...costDefaults, discount: 101 } },
    { ...base, locations: "invalid" },
    { ...base, brief: {} },
    { ...base, ideas: [{ ...idea("bad"), photo: "javascript:alert(1)" }] },
  ];
  for (const malformed of cases) {
    const next = createInitialCollection();
    const snapshot = structuredClone(next);
    assert.throws(() => mergeLegacy(next, malformed), /Старое сохранение/);
    assert.deepEqual(next, snapshot);
  }
  assert.throws(
    () => readLegacy({ getItem: () => "{broken" }),
    /Старое сохранение/,
  );
  assert.equal(readLegacy({ getItem: () => null }), null);
});
