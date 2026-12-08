import { test } from "node:test";
import assert from "node:assert/strict";
import { createInitialCollection } from "../shared/schema.js";
import { readLegacy, mergeLegacy } from "../src/legacy.js";
test("legacy import adds only new IDs and never rewrites browser storage", () => {
  const old = createInitialCollection();
  old.ideas.push({ ...old.ideas[0], id: "legacy", title: "Старая идея" });
  const storage = { getItem: () => JSON.stringify(old) };
  const data = readLegacy(storage);
  const next = createInitialCollection();
  mergeLegacy(next, data);
  mergeLegacy(next, data);
  assert.equal(next.ideas.length, 4);
  assert.equal(next.ideas.at(-1).title, "Старая идея");
});
