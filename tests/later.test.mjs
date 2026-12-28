/** The later parts of a spell that is there already: free of slots, at the level it was cast at, on the same Concentration. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, newScene, newCombat } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { laterOf, priceOf, usesSlot } = await import("../scripts/foundry/facts.mjs");
const { continueSpell } = await import("../scripts/foundry/later.mjs");
const { check } = await import("../scripts/engine/conditions.mjs");
registerAll(book);

let hero;
beforeEach(() => {
  newCombat();
  Object.assign(game.combat, { id: "c", started: true, round: 2, turn: 0 });
  hero = creature("Hero", { scene: newScene() });
});
/** One part of a level 3 spell, by the name on its button. */
function part(id, name, { type = "save", activation = "action", spellSlot = true } = {}) {
  const item = { id, name: id, type: "spell", system: { level: 3, identifier: id, activities: [] } },
    activity = {
      id: name,
      type,
      item,
      actor: hero,
      isSpell: true,
      requiresSpellSlot: true,
      activation: { type: activation },
      consumption: { spellSlot },
      _source: { name }
    };
  item.system.activities.push(activity);
  return activity;
}
const holding = (id, { round, scaling = 0 }) =>
  (hero.concentration = {
    effects: new Set([
      { name: id, flags: { dnd5e: { item: { id }, scaling } }, start: { combat: "c", round, turn: 0 } }
    ])
  });

test("a save that comes later costs neither the slot nor the action again", () => {
  const sphere = part("flaming-sphere", "Save");
  assert.equal(usesSlot(sphere), false);
  assert.equal(priceOf(sphere), null);
});
test("the same button casts it first, and goes on with it in a later turn", () => {
  const touch = part("vampiric-touch", "Attack", { type: "attack" });
  assert.equal(laterOf(touch), null);
  holding("vampiric-touch", { round: 2 });
  assert.equal(laterOf(touch), null);
  holding("vampiric-touch", { round: 1, scaling: 2 });
  assert.deepEqual(laterOf(touch), { price: "action", level: 5, begins: false });
});
test("it goes on at the level it was cast at, and the Concentration stays", () => {
  const usage = { consume: { action: true } };
  continueSpell(usage, { level: 5, begins: false });
  assert.deepEqual(usage, {
    consume: { action: true, spellSlot: false },
    spell: { slot: "spell5" },
    concentration: { begin: false, end: null }
  });
});
test("Plant Growth takes the action that its form leaves out", () => {
  assert.equal(priceOf(part("plant-growth", "Overgrowth", { type: "utility", activation: "special" })), "action");
});
test("Fear is saved against only out of the caster's sight", () => {
  const rule = book.get("fear").find(r => r.do.repeatSave);
  assert.equal(check(rule.if, { outOfSight: () => true }), true);
  assert.equal(check(rule.if, { outOfSight: () => false }), false);
});
test("Undead Fortitude does not stand up to a Critical Hit or Radiant damage", () => {
  const { not } = book.get("undead-fortitude").find(r => r.if?.not).if;
  assert.ok(not.some(c => c.critical) && not.some(c => c.takenType.includes("radiant")));
});
