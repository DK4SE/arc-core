/** What a use brings is not ended by that same use: Invisibility, Sanctuary. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, giveItem, newScene, newCombat, player, usersAre, affect, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false });
CONFIG.DND5E.conditionTypes ??= {};

let hero, foe;
beforeEach(() => {
  const scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  const me = player("me", { wants: /./ });
  usersAre(me);
  FakeRoll.next = [];
  hero = creature("Hero", { scene, hp: 40, owner: me });
  foe = creature("Foe", { side: -1, x: 100, scene, type: "npc", hp: 40 });
});
const use = (activity, target) => new Flow(activity, { usage: { arc: { targets: [target.uuid] } }, results: {} }).run();
/** A spell that puts one effect on its target. */
const spell = (id, name, statuses = []) => {
  const activity = fake.activity(giveItem(hero, id, { type: "spell", system: { level: 1 } }), {
    Flow,
    type: "utility",
    damage: null
  });
  const data = { name, statuses, changes: [], duration: {}, flags: {} };
  const effect = {
    ...data,
    id: "e1",
    uuid: `Effect.${id}`,
    statuses: new Set(statuses),
    toObject: () => ({ ...data })
  };
  activity.applicableEffects = [{ _id: "e1", onSave: false, getEffect: async () => effect }];
  return activity;
};
const has = name => [...hero.effects].some(e => e.name === name);
const strike = () => fake.activity(giveItem(hero, "longsword", { type: "weapon" }), { Flow, d20: 15 });
const breath = () =>
  fake.activity(giveItem(hero, "breath-weapon"), { Flow, type: "damage", damage: "2d6", damageType: "fire" });

for (const [id, name, statuses] of [
  ["invisibility", "Invisible", ["invisible"]],
  ["sanctuary", "Sanctuary", []]
]) {
  test(`${id} cast on oneself stays, and the next spell ends it`, async () => {
    await use(spell(id, name, statuses), hero);
    assert.ok(has(name));
    await use(spell("light", "Light"), foe);
    assert.ok(!has(name));
  });
  test(`${id} ends with an attack, and with damage that needs none`, async () => {
    for (const harm of [strike, breath]) {
      await use(spell(id, name, statuses), hero);
      assert.ok(has(name));
      await use(harm(), foe);
      assert.ok(!has(name), harm.name);
    }
  });
}
test("Psychic Veil ends with damage or a save, not with a miss or a harmless spell", async () => {
  const veil = () => affect(hero, "psychic-veil-unseen", hero, { name: "Psychic Veil", statuses: ["invisible"] });
  await veil();
  await use(fake.activity(giveItem(hero, "longsword", { type: "weapon" }), { Flow, d20: 1 }), foe);
  assert.ok(has("Psychic Veil"), "a miss");
  await use(spell("light", "Light"), foe);
  assert.ok(has("Psychic Veil"), "a harmless spell");
  await use(strike(), foe);
  assert.ok(!has("Psychic Veil"), "a hit");
  await veil();
  await use(breath(), foe);
  assert.ok(!has("Psychic Veil"), "damage without an attack");
});
test("a free cast of a spell takes no slot", async () => {
  const { usesSlot } = await import("../scripts/foundry/facts.mjs"),
    item = { type: "spell", system: { level: 1, method: "spell" } };
  assert.ok(usesSlot({ item, consumption: { spellSlot: true } }));
  assert.ok(usesSlot({ item }));
  assert.ok(!usesSlot({ item, consumption: { spellSlot: false } }));
});
test("Nature's Veil is not ended by an attack", async () => {
  await affect(hero, "natures-veil", hero, { name: "Nature's Veil", statuses: ["invisible"] });
  await use(strike(), foe);
  assert.ok(has("Nature's Veil"));
});
test("a spell cast from a feature takes no slot, and is for its user when the feature says so", async () => {
  const { usesSlot, forItself } = await import("../scripts/foundry/facts.mjs"),
    from = (targets, type) => ({
      item: {
        type: "spell",
        system: {
          level: 1,
          method: "spell",
          linkedActivity: { consumption: { spellSlot: true, targets }, target: { affects: { type } } }
        }
      },
      target: { affects: { type: "creature" } }
    });
  assert.ok(!usesSlot(from([], "self")), "Armor of Shadows");
  assert.ok(!usesSlot(from([{ type: "itemUses" }])), "Divine Intervention");
  assert.ok(usesSlot(from([{ type: "spellSlots" }])), "Wild Companion");
  assert.ok(forItself(from([], "self")), "One with Shadows");
  assert.ok(!forItself(from([], "creature")));
});
test("Dust of Disappearance lasts 2d4 minutes, the same for everybody", async () => {
  const { rolledTime } = await import("../scripts/foundry/traits.mjs"),
    item = text => ({ type: "consumable", system: { description: { value: text } } });
  assert.deepEqual(rolledTime(item("You are Invisible for 2d4 minutes.")), { dice: "2d4", unit: 60 });
  assert.equal(rolledTime(item("You are Invisible for 2d4 minutes."), { value: 1, units: "hours" }), null);
  assert.equal(rolledTime(item("You are Invisible for 10 minutes.")), null);
});
test("Pearl of Power gives back one slot of level 3 or lower, and no more", async () => {
  const { recoverSlots } = await import("../scripts/foundry/recovery.mjs"),
    notes = [],
    log = { did: x => x, note: text => notes.push(text) },
    before = hero.system.spells;
  hero.system.spells = { spell1: { value: 0, max: 4 }, spell3: { value: 1, max: 3 }, spell4: { value: 0, max: 2 } };
  const labels = [],
    wait = foundry.applications.api.DialogV2.wait;
  try {
    foundry.applications.api.DialogV2.wait = async options => (labels.push(JSON.stringify(options)), "spell3");
    await recoverSlots(hero, 3, "Pearl of Power", log, { one: true });
  } finally {
    foundry.applications.api.DialogV2.wait = wait;
    hero.system.spells = before;
  }
  assert.ok(notes.length === 1, notes.join());
  assert.ok(!/Level 4/.test(labels.join()), "nothing above level 3 is offered");
});
