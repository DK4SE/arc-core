/** Magic items: what their rules add to an attack, a save or the armor class. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, newScene, usersAre, FakeRoll, newCombat, posted } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { rollSave } = await import("../scripts/foundry/saves.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");
const { rulesFor } = await import("../scripts/foundry/candidates.mjs");
const { magicNamed } = await import("../scripts/content/magic-items.mjs");
const { nameOf, groupOf } = await import("../scripts/content/groups.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, markDead: true, npcLegendary: false });
CONFIG.DND5E.conditionTypes = {};

let scene, hero, foe;
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  usersAre(player("me"));
  FakeRoll.next = [];
  posted.length = 0;
  game.user.targets = new Set();
  hero = creature("Hero", { scene, hp: 60 });
  foe = creature("Foe", { side: -1, x: 100, scene, type: "npc", hp: 100 });
});
const kindOf = (actor, value) => (actor.system.details = { type: { value } });
const magic = (owner, name, identifier, { type = "equipment", ...system } = {}) => {
  const item = giveItem(owner, name, {
    type,
    system: { equipped: true, attunement: "required", attuned: true, range: {}, description: { value: "" }, ...system }
  });
  item.identifier = identifier;
  return item;
};
const strike = async (item, target, options = {}) => {
  const activity = fake.activity(item, { Flow, ...options });
  activity.crit = options.crit;
  await new Flow(activity, { usage: { arc: { targets: [target.uuid] } } }).run();
  return activity;
};
const parts = activity => activity.rolled.at(-1);

test("an enchanted weapon is known by its name", () => {
  assert.equal(magicNamed({ name: "Holy Avenger Longsword", type: "weapon" }), "holy-avenger");
  assert.equal(magicNamed({ name: "Rapier of Wounding", type: "weapon" }), "sword-of-wounding");
  assert.equal(magicNamed({ name: "Adamantine Dagger", type: "weapon" }), null);
  assert.equal(magicNamed({ name: "Longsword", type: "weapon" }), null);
  assert.equal(rulesFor(magic(hero, "Giant Slayer Greataxe", "greataxe", { type: "weapon" })).from, "rule book");
  assert.equal(groupOf({ id: "holy-avenger", rules: [] }), "Magic items");
  assert.equal(nameOf({ id: "ring-of-evasion" }), "Ring of Evasion");
});

test("a blade that hurts its own enemy more, once it is attuned", async () => {
  kindOf(foe, "dragon");
  const sword = magic(hero, "Dragon Slayer Longsword", "longsword", { type: "weapon", attunement: "" });
  await strike(sword, foe);
  assert.ok(posted.at(-1).why.some(w => w.includes("3d6")));
  const other = magic(hero, "Dragon Slayer Rapier", "rapier", { type: "weapon", attuned: false });
  await strike(other, foe);
  assert.ok(!posted.at(-1).why.some(w => w.includes("3d6")));
});

test("Wounding stops healing until the save is made; Sharpness exhausts on a critical hit", async () => {
  foe.nextSaves = [3];
  await strike(magic(hero, "Longsword of Wounding", "longsword", { type: "weapon" }), foe);
  assert.equal(foe.effects[0].name, "Can't regain Hit Points");
  const sharp = magic(hero, "Longsword of Sharpness", "longsword", { type: "weapon" });
  await strike(sharp, foe);
  assert.equal(foe.system.attributes.exhaustion ?? 0, 0);
  await strike(sharp, foe, { crit: true });
  assert.equal(foe.system.attributes.exhaustion, 1);
});

test("Adamantine Armor turns a critical hit into a normal one", async () => {
  magic(hero, "Adamantine Plate Armor", "plate-armor", { attunement: "" });
  await strike(magic(foe, "Claw", "claw", { type: "weapon", attunement: "" }), hero, { crit: true });
  const { lines } = posted.at(-1);
  assert.ok(lines.some(l => /, hit$/.test(l.text)));
  assert.ok(!lines.some(l => /critical hit$/.test(l.text)));
});

test("a Cloak of Displacement works until its wearer is hurt", async () => {
  magic(hero, "Cloak of Displacement", "cloak-of-displacement");
  const claw = magic(foe, "Claw", "claw", { type: "weapon", attunement: "" });
  assert.equal(parts(await strike(claw, hero)).disadvantage, true);
  assert.equal(hero.effects[0].name, "Displacement suppressed");
  assert.ok(!parts(await strike(claw, hero)).disadvantage);
});

test("spell resistance helps against spells only", async () => {
  magic(hero, "Mantle of Spell Resistance", "mantle-of-spell-resistance");
  const spell = fake.activity(giveItem(foe, "bolt", { type: "spell" }), { Flow, type: "save" }),
    trap = fake.activity(giveItem(foe, "trap"), { Flow, type: "save" });
  const save = activity =>
    rollSave({ target: hero, ability: "wis", dc: 10, source: foe, activity, statuses: [], log: new Log() });
  await save(spell);
  assert.equal(hero.saves.at(-1).advantage, true);
  await save(trap);
  assert.ok(!hero.saves.at(-1).advantage);
});

/* From the Dungeon Master's Guide: items dnd5e leaves to the table. */
test("a Brooch of Shielding stops Magic Missile, and a Ring of Warmth takes some of the cold away", async () => {
  const { applicable } = await import("../scripts/engine/rules.mjs");
  const { candidates } = await import("../scripts/foundry/candidates.mjs");
  magic(foe, "Brooch of Shielding", "brooch-of-shielding");
  magic(foe, "Ring of Warmth", "ring-of-warmth");
  const bolt = name => fake.activity(giveItem(hero, name, { type: "spell", system: { level: 1 } }), { Flow });
  const stops = name =>
    applicable(candidates({ self: foe, other: hero, activity: bolt(name) }), "reached").some(c => c.rule.do.turnToMiss);
  assert.equal(stops("Magic Missile"), true);
  assert.equal(stops("Chromatic Orb"), false);
  const { soften } = await import("../scripts/foundry/wounds.mjs");
  const left = async type => {
    const { amounts: parts } = await soften(foe, [{ value: 20, type }], { source: hero, log: new Log("x") });
    return parts.reduce((n, p) => n + p.value, 0);
  };
  FakeRoll.next = [5, 4];
  assert.ok((await left("cold")) < 20);
  assert.equal(await left("fire"), 20);
});
test("an Executioner's Axe bites Humanoids deeper", async () => {
  const axe = magic(hero, "Executioner's Axe", "greataxe", { type: "weapon" });
  assert.equal(rulesFor(axe).rules.length, 1);
  kindOf(foe, "humanoid");
  FakeRoll.next = [];
  const { applicable } = await import("../scripts/engine/rules.mjs");
  const { candidates } = await import("../scripts/foundry/candidates.mjs");
  const args = { self: hero, other: foe, activity: fake.activity(axe, { Flow }), usedItem: axe };
  assert.equal(applicable(candidates(args), "hit").length, 1);
  kindOf(foe, "beast");
  assert.equal(applicable(candidates(args), "hit").length, 0);
});
test("an Ioun Stone of Absorption cancels a spell and pays its level", async () => {
  usersAre(player("me", { wants: () => true }));
  const stone = magic(foe, "Ioun Stone of Absorption", "absorption-ioun-stone", {
    uses: { max: 20, value: 20, spent: 0 }
  });
  game.combat = newCombat() ?? game.combat;
  const spell = giveItem(hero, "Burning Hands", { type: "spell", system: { level: 3 } });
  const flow = new Flow(fake.activity(spell, { Flow }), { usage: { arc: { targets: [foe.uuid] } } });
  await flow.canceledBy(foe.token, { name: "Ioun Stone", item: stone });
  assert.equal(stone.system.uses.spent, 2);
  assert.ok(flow.log.lines.some(l => /no effect/.test(l.text)));
  const { applicable } = await import("../scripts/engine/rules.mjs");
  const { candidates } = await import("../scripts/foundry/candidates.mjs");
  const offered = level => {
    spell.system.level = level;
    return applicable(candidates({ self: foe, other: hero, activity: fake.activity(spell, { Flow }) }), "cast").length;
  };
  assert.equal(offered(4), 1);
  assert.equal(offered(5), 0);
});

test("a 20 on the die is not any Critical Hit: a sleeping target loses no head", async () => {
  const sharp = magic(hero, "Longsword of Sharpness", "longsword", { type: "weapon" });
  await foe.toggleStatusEffect("unconscious", { active: true });
  await strike(sharp, foe);
  assert.ok(posted.at(-1).lines.some(l => /critical hit$/.test(l.text)));
  assert.equal(foe.system.attributes.exhaustion ?? 0, 0);
});
test("Mace of Smiting: 14 more against a Construct, and 25 Hit Points or fewer are the end of it", async () => {
  const mace = magic(hero, "Mace of Smiting", "mace-of-smiting", { type: "weapon", attunement: "" }),
    hp = foe.system.attributes.hp;
  kindOf(foe, "construct");
  hp.value = 60;
  await strike(mace, foe, { crit: true, damageType: "bludgeoning" });
  assert.ok(hp.value > 25);
  hp.value = 45;
  await strike(mace, foe, { damageType: "bludgeoning" });
  assert.ok(hp.value > 25);
  await strike(mace, foe, { crit: true, damageType: "bludgeoning" });
  assert.equal(hp.value, 0);
  assert.ok(foe.statuses.has("dead"));
});
test("Executioner's Axe: its extra damage comes back as Temporary Hit Points", async () => {
  const axe = magic(hero, "Executioner's Axe", "greataxe", { type: "weapon", attunement: "" });
  await strike(axe, foe);
  assert.equal(hero.system.attributes.hp.temp || 0, 0);
  kindOf(foe, "humanoid");
  await strike(axe, foe);
  assert.equal(hero.system.attributes.hp.temp, 8);
});
