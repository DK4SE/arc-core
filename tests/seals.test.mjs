/** The seals of a sheet say what is carried out, and nothing more than that. */
import test from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { judge } = await import("../scripts/foundry/judged.mjs");
const { LEVELS } = await import("../scripts/engine/coverage.mjs");
const { sealOf } = await import("../scripts/ui/seals.mjs");
registerAll(book);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true });

const hero = { type: "character", items: [] };
/** Foundry's collections have no "every" and no "length": only what a Map has, and a few more. */
class Collection extends Map {
  *[Symbol.iterator]() {
    yield* this.values();
  }
}
let n = 0;
const item = (name, { type = "feat", activities = [], effects = [], actor = hero, ...system } = {}) => {
  const it = { id: `i${++n}`, name, type, actor, flags: {}, isOwner: true, effects: new Collection() };
  effects.forEach((e, k) => it.effects.set(k, e));
  it.system = { description: { value: "" }, ...system, activities: new Collection() };
  activities.forEach((a, k) =>
    it.system.activities.set(String(k), { id: String(k), effects: [], item: it, actor, ...a })
  );
  return it;
};
test("each kind of item has its level", () => {
  assert.equal(judge(item("Sneak Attack")), "rule");
  assert.equal(judge(item("A strange cut", { activities: [{ type: "attack" }] })), "data");
  assert.equal(judge(item("Tough hide", { effects: [{ system: { changes: [{}] } }] })), "passive");
  assert.equal(judge(item("Something of the table")), "manual");
  assert.equal(judge(item("Expertise")), "sheet");
  assert.equal(judge(item("Thieves' Cant")), "story");
});
test("gear that does nothing has no seal, and armor is counted by the sheet", () => {
  assert.equal(judge(item("Rope", { type: "loot" })), null);
  assert.equal(sealOf(item("Rope", { type: "loot" })), "");
  assert.equal(judge(item("Chain Mail", { type: "equipment", armor: { value: 16 } })), "passive");
});
test("every level has a seal", () => {
  const seen = new Set(["Sneak Attack", "Something of the table", "Expertise"].map(name => sealOf(item(name))));
  assert.equal(seen.size, 3);
  assert.match(sealOf(item("Something of the table")), /data-seal="manual"/);
  assert.ok(LEVELS.partly && LEVELS.sheet && LEVELS.story);
});
test("an item is judged again when it changes", async () => {
  const { registerSeals } = await import("../scripts/ui/seals.mjs"),
    it = item("Homemade");
  registerSeals();
  assert.match(sealOf(it), /manual/);
  it.system.activities.set("a", { id: "a", type: "save", effects: [], item: it });
  assert.match(sealOf(it), /manual/, "kept while nobody says that it changed");
  Hooks.callAll("updateItem", it, {});
  assert.match(sealOf(it), /data-seal="auto"/);
});
