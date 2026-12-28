/** The Player's Handbook blocks, each run through the real engine. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, labels, creature, giveItem, affect, newScene, usersAre, spent, FakeRoll, newCombat, posted } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll, TABLES } = await import("../scripts/content/index.mjs");
const { problems } = await import("../scripts/engine/rules.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { turnMoment } = await import("../scripts/foundry/turns.mjs");
const { threats } = await import("../scripts/foundry/opportunity.mjs");
const { setStatus } = await import("../scripts/foundry/effects.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
fake.SETTINGS.enabled = true;
fake.SETTINGS.opportunity = true;
fake.SETTINGS.npcLegendary = false;

let scene, gm, me;
beforeEach(() => {
  scene = newScene();
  newCombat();
  me = player("me");
  usersAre(me);
  FakeRoll.next = [];
  game.user.targets = new Set();
  posted.length = 0;
});
/** Answer with what matches, and remember what was offered. */
function answer(pattern) {
  me.query = async (query, payload) => {
    if (query.endsWith(".dismiss")) return;
    me.asked.push(payload);
    return payload.sections
      .flatMap(s => s.options)
      .filter(o => pattern.test(o.label))
      .map(o => o.id);
  };
}
const act = (item, options = {}) => fake.activity(item, { Flow, ...options });
const sword = (actor, options = {}) => {
  const item = giveItem(actor, options.id ?? "longsword", {
    type: "weapon",
    system: { equipped: true, properties: new Set(options.properties ?? []), range: {} }
  });
  item.mastery = options.mastery;
  return act(item, options);
};
const fist = (actor, options = {}) =>
  act(giveItem(actor, "unarmed-strike"), {
    classification: "unarmed",
    damage: "1d6",
    damageType: "bludgeoning",
    ...options
  });
const spell = (actor, id, level, options = {}) =>
  act(
    giveItem(actor, id, {
      type: "spell",
      system: { level, method: "spell", prepared: true, school: options.school ?? "evo", activities: [] }
    }),
    { classification: "spell", ...options }
  );
const run = (activity, targets, usage = {}) =>
  new Flow(activity, { usage: { ...usage, arc: { targets: targets.map(t => t.uuid), ...usage.arc } } }).run();
const hp = actor => actor.system.attributes.hp.value;
const text = log => log.lines.map(l => l.text).join("\n");
const hero = (more = {}) => creature("Hero", { x: 0, owner: me, scene, hp: 50, ...more });
const foe = (name = "Foe", more = {}) => creature(name, { x: 100, side: -1, type: "npc", scene, hp: 50, ...more });

test("every rule in every table is valid", () => {
  for (const table of Object.values(TABLES))
    for (const [id, rules] of Object.entries(table))
      for (const rule of [rules].flat()) assert.deepEqual(problems(rule), [], id);
});

test("Rage: kept by an attack, asked about otherwise, and ended without an answer", async () => {
  const h = hero({ features: ["rage"] });
  game.combat.combatants = [{ actor: h }];
  await affect(h, "rage", h, { item: h.items[0].uuid });
  await run(sword(h), [foe()]);
  const next = () =>
    Object.assign(game.combat, { previous: { round: 2, turn: game.combat.turn }, turn: game.combat.turn + 1 });
  next();
  await turnMoment(h, "turnEnd");
  assert.equal(h.effects.length, 1);
  assert.equal(me.asked.length, 0);
  next();
  answer(/Keep raging/);
  await turnMoment(h, "turnEnd");
  assert.equal(h.effects.length, 1);
  answer(/nothing/);
  await turnMoment(h, "turnEnd");
  assert.equal(h.effects.length, 0);
});

test("Brutal Strike gives up Advantage and adds its die and push", async () => {
  const h = hero({ features: ["brutal-strike"], classes: { barbarian: 9 } }),
    f = foe();
  await affect(h, "reckless-attack", h);
  await affect(f, "faerie-fire", h);
  game.combat.combatants = [{ actor: h }];
  game.combat.combatant = { actor: h };
  answer(/Forceful/);
  const a = sword(h);
  await run(a, [f]);
  assert.equal(a.rolled[0].advantage, false);
  assert.equal(hp(f), 50 - 5 - 6);
  assert.equal(f.token.x, 400);
  assert.ok(!labels(me).some(l => /Staggering/.test(l)), "level 13 options stay hidden");
});

test("Relentless Rage: DC 10, then 15", async () => {
  const h = hero({ hp: 3, classes: { barbarian: 11 } }),
    f = foe();
  h.system.attributes.hp.max = 90;
  giveItem(h, "relentless-rage", { uses: 20 });
  await affect(h, "rage", h);
  h.nextSaves = [12, 12];
  await run(sword(f), [h]);
  assert.equal(hp(h), 22);
  h.system.attributes.hp.value = 3;
  await run(f.items[0].system.activities[0], [h]);
  assert.equal(hp(h), 0);
});

test("Mindless Rage and Aura of Courage keep conditions away", async () => {
  const h = hero({ features: ["mindless-rage"] }),
    log = new Log();
  await setStatus(h, "charmed", log);
  assert.ok(h.statuses.has("charmed"));
  h.statusSet.clear();
  await affect(h, "rage", h);
  await setStatus(h, "charmed", log);
  assert.ok(!h.statuses.has("charmed"));
  creature("Paladin", { x: 200, features: ["aura-of-courage"], classes: { paladin: 10 }, scene });
  await setStatus(h, "frightened", log);
  assert.ok(!h.statuses.has("frightened"));
  h.token.x = 2000;
  h.effects.length = 0;
  await setStatus(h, "frightened", log);
  assert.ok(h.statuses.has("frightened"), "too far from the aura");
});

test("Aura of Warding halves Radiant damage once", async () => {
  const h = hero(),
    f = foe();
  creature("A", { x: 100, features: ["aura-of-warding"], classes: { paladin: 7 }, scene });
  creature("B", { x: 100, features: ["aura-of-warding"], classes: { paladin: 7 }, scene });
  await run(sword(f, { damage: "10", damageType: "radiant" }), [h]);
  assert.equal(hp(h), 45);
});

test("Arcane Ward absorbs first and is recharged by Abjuration", async () => {
  const h = hero(),
    f = foe();
  const ward = giveItem(h, "arcane-ward", { uses: 8 });
  await run(sword(f, { damage: "10" }), [h]);
  assert.equal(hp(h), 48);
  assert.equal(ward.system.uses.value, 0);
  await run(spell(h, "shield-of-faith", 1, { type: "utility", school: "abj", damage: "" }), [h]);
  assert.equal(ward.system.uses.value, 2);
});

test("Countercharm: an ally's reaction rerolls the save with Advantage", async () => {
  const h = hero(),
    bard = creature("Bard", { x: 100, owner: me, features: ["countercharm"], scene }),
    f = foe();
  h.nextSaves = [5, 18];
  answer(/countercharm/);
  const a = spell(f, "fear", 3, { type: "save", damage: "", save: ["wis"] });
  a.applicableEffects = [
    {
      getEffect: async () => ({
        id: "x",
        uuid: "E",
        name: "Fear",
        type: "base",
        statuses: new Set(["frightened"]),
        toObject: () => ({ name: "Fear", statuses: ["frightened"] })
      })
    }
  ];
  await run(a, [h]);
  assert.equal(h.saves[1].advantage, true);
  assert.ok(!h.statuses.has("frightened"));
  assert.equal(spent(bard), true);
});

test("Combat Inspiration: the holder of the die can raise its AC", async () => {
  const bard = creature("Bard", { x: 500, features: ["combat-inspiration"], classes: { bard: 5 }, scene });
  const h = hero({ ac: 12 }),
    f = foe();
  await affect(h, "bardic-inspiration", bard);
  answer(/Defense/);
  await run(sword(f, { d20: 14 }), [h]);
  assert.equal(hp(h), 50);
  assert.equal(h.effects.length, 0);
});

test("Bardic Inspiration turns a failed check around that was rolled in the window of an interface", async () => {
  const { settleCheck } = await import("../scripts/foundry/checks.mjs"),
    bard = creature("Bard", { x: 500, classes: { bard: 5 }, scene }),
    h = hero();
  const check = { skill: "ath", dc: 15, total: 14 };
  assert.equal(await settleCheck(h, check), 14, "nothing to add");
  await affect(h, "bardic-inspiration", bard);
  assert.equal(await settleCheck(h, { ...check, total: 15 }), 15);
  assert.equal(await settleCheck(h, { ...check, dc: NaN }), 14);
  assert.equal(h.effects.length, 1, "nothing is spent on a success, or without a goal");
  answer(/Bardic/i);
  assert.ok((await settleCheck(h, check)) >= 15);
  assert.equal(h.effects.length, 0);
});

test("Riposte attacks back with the Superiority Die, and only within reach", async () => {
  const h = hero({ ac: 20, features: ["riposte"], classes: { fighter: 3 } }),
    f = foe();
  giveItem(h, "combat-superiority", { uses: 4 });
  sword(h);
  answer(/riposte/);
  await run(sword(f), [h]);
  assert.equal(hp(f), 50 - 5 - 5);
  assert.equal(spent(h), true);
  newCombat();
  h.flags = {};
  f.token.x = 200;
  me.asked.length = 0;
  await run(f.items[0].system.activities[0], [h]);
  assert.equal(me.asked.length, 0);
});

test("Cleave hits a second creature without the modifier, once, and can be declined", async () => {
  const h = hero(),
    [a, b] = [foe("A"), foe("B", { x: 100 })];
  const axe = sword(h, { mastery: "cleave" });
  answer(/^B$/);
  await run(axe, [a]);
  assert.equal(hp(b), 45);
  assert.equal(axe.damageMode, "offhand");
  assert.equal(axe.used, 1);
  newCombat().round = 3;
  answer(/no/);
  await run(axe, [a]);
  assert.equal(axe.used, 1);
});

test("Flurry of Blows: two strikes at level 2, three at level 10", async () => {
  for (const [level, times] of [
    [2, 2],
    [10, 3]
  ]) {
    scene = newScene();
    const h = hero({ classes: { monk: level } }),
      f = foe();
    const punch = fist(h);
    game.user.targets = Object.assign(new Set([{ document: f.token, actor: f }]), { first: () => ({ actor: f }) });
    await run(act(giveItem(h, "monks-focus"), { type: "utility", name: "Flurry of Blows", damage: "" }), [h]);
    assert.equal(punch.used, times);
  }
});

test("Sweeping Attack only hurts a neighbour the same roll would hit", async () => {
  const h = hero({ features: ["sweeping-attack"], classes: { fighter: 3 } });
  giveItem(h, "combat-superiority", { uses: 4 });
  const a = foe("A"),
    b = foe("B", { ac: 14 });
  answer(/sweeping/);
  await run(sword(h, { d20: 15 }), [a]);
  assert.equal(hp(b), 45);
  b.system.attributes.ac.value = 18;
  await run(h.items.at(-1).system.activities[0], [a]);
  assert.equal(hp(b), 45);
});

test("Eldritch Strike: Disadvantage on the next save against the fighter's spell only", async () => {
  const h = hero({ features: ["eldritch-strike"] }),
    f = foe();
  await run(sword(h), [f]);
  await run(spell(h, "burning-hands", 1, { type: "save" }), [f]);
  assert.equal(f.saves[0].disadvantage, true);
  await run(h.items.at(-1).system.activities[0], [f]);
  assert.ok(!f.saves[1].disadvantage);
});

const sorcerer = (...features) => {
  const h = hero({ features, abilities: { cha: { mod: 3 } } });
  const points = giveItem(h, "font-of-magic", { uses: 10 });
  return { h, points };
};
test("Careful Spell spares allies; Heightened Spell burdens one enemy", async () => {
  const { h, points } = sorcerer("careful-spell", "heightened-spell"),
    friend = creature("Friend", { x: 100, scene, hp: 50 }),
    [a, b] = [foe("A"), foe("B")];
  const fireball = spell(h, "fireball", 3, { type: "save", damage: "8d6" });
  answer(/careful/);
  await run(fireball, [friend, a]);
  assert.equal(hp(friend), 50);
  assert.ok(hp(a) < 50);
  assert.equal(points.system.uses.spent, 1);
  answer(/heightened/);
  await run(fireball, [friend, a, b]);
  assert.deepEqual(
    [friend, a, b].map(t => !!t.saves.at(-1).disadvantage),
    [false, true, false]
  );
  assert.equal(points.system.uses.spent, 3);
  answer(/careful|heightened/);
  await run(fireball, [a]);
  assert.equal(points.system.uses.spent, 4, "one Metamagic for each spell");
});

test("Metamagic is not offered for a use that is not a spell, nor when points are short", async () => {
  const { h, points } = sorcerer("heightened-spell"),
    f = foe();
  await run(sword(h), [f]);
  points.system.uses.spent = 9;
  await run(spell(h, "fireball", 3, { type: "save" }), [f]);
  assert.equal(me.asked.length, 0);
});

test("Quickened Spell gives the action back and takes the Bonus Action", async () => {
  const { h } = sorcerer("quickened-spell"),
    f = foe();
  game.combat.combatants = [{ actor: h }];
  game.combat.combatant = { actor: h };
  h.flags = { "arc-core": { spent: { action: "c:2:0" } } };
  answer(/quickened/);
  await run(spell(h, "fire-bolt", 0, {}), [f]);
  assert.equal(spent(h, "action"), false);
  assert.equal(spent(h, "bonus"), true);
});

test("Subtle Spell cannot be countered", async () => {
  const { h } = sorcerer("subtle-spell"),
    f = foe("Mage", { owner: me });
  game.combat.combatants = [{ actor: h }];
  const counter = giveItem(f, "counterspell", { type: "spell", system: { level: 3, method: "spell", prepared: true } });
  f.system.spells = { spell3: { value: 1, level: 3 } };
  answer(/subtle|counterspell/);
  await run(spell(h, "fireball", 3, { type: "save" }), [f]);
  assert.ok(counter && !labels(me).includes("counterspell"));
});

test("Empowered Spell rerolls only low dice, and is not offered when there are none", async () => {
  const { h, points } = sorcerer("empowered-spell"),
    f = foe();
  answer(/empowered/);
  FakeRoll.next = [1, 6, 2, 5, 6, 6];
  await run(spell(h, "fireball", 3, { type: "save", damage: "4d6" }), [f]);
  assert.equal(hp(f), 50 - 23);
  assert.equal(points.system.uses.spent, 1);
  FakeRoll.next = [6, 6, 6, 6];
  await run(h.items.at(-1).system.activities[0], [f]);
  assert.equal(points.system.uses.spent, 1);
});

test("Overchannel deals maximum damage, up to level 5", async () => {
  const h = hero({ features: ["overchannel"] }),
    f = foe();
  answer(/overchannel/);
  await run(spell(h, "fireball", 3, { type: "save", damage: "4d6" }), [f]);
  assert.equal(hp(f), 26);
  me.asked.length = 0;
  await run(spell(h, "sunburst", 8, { type: "save", damage: "1d6" }), [f]);
  assert.equal(me.asked.length, 0);
});

test("Elemental Adept ignores Resistance to its own type", async () => {
  const h = hero({ features: ["elemental-adept-fire"] }),
    f = foe();
  for (const type of ["fire", "cold"]) f.system.traits.dr.value.add(type);
  await run(spell(h, "fire-bolt", 0, { damage: "8", damageType: "fire" }), [f]);
  assert.equal(hp(f), 42);
  await run(spell(h, "ray-of-frost", 0, { damage: "8", damageType: "cold" }), [f]);
  assert.equal(hp(f), 38);
});

test("Piercer: one more weapon die on a critical hit", async () => {
  const h = hero({ features: ["piercer"] }),
    f = foe();
  const a = sword(h, { damageType: "piercing" });
  a.item.system.damage = { base: { denomination: 8, types: new Set(["piercing"]) } };
  a.crit = true;
  await run(a, [f]);
  assert.equal(hp(f), 40);
});

test("Dueling is skipped when dnd5e already counts it", async () => {
  const h = hero(),
    f = foe(),
    feat = giveItem(h, "dueling"),
    a = sword(h);
  await run(a, [f]);
  assert.equal(hp(f), 43);
  feat.effects = [{ transfer: true, disabled: false, changes: [{ key: "x" }] }];
  await run(a, [f]);
  assert.equal(hp(f), 38);
});

test("Sentinel answers after the hit has been resolved", async () => {
  const h = hero(),
    guard = creature("Guard", { x: 100, owner: me, features: ["sentinel"], scene }),
    f = foe("Foe", { x: 100 });
  sword(guard);
  answer(/Guardian/);
  await run(sword(f), [h]);
  assert.equal(hp(h), 45);
  assert.equal(hp(f), 45);
  assert.equal(spent(guard), true);
});

test("Chill Touch blocks healing; Toll the Dead uses d12s on the wounded", async () => {
  const h = hero(),
    f = foe();
  h.system.attributes.hp.value = 10;
  await affect(h, "chill-touch", f);
  const cure = spell(h, "cure-wounds", 1, { type: "heal", damage: "2d8" });
  await run(cure, [h]);
  assert.equal(hp(h), 10);
  h.effects.length = 0;
  await run(cure, [h]);
  assert.equal(hp(h), 20);
  const toll = spell(h, "toll-the-dead", 0, { type: "save", save: ["wis"] });
  await run(toll, [f]);
  assert.equal(hp(f), 45);
  await run(toll, [f]);
  assert.equal(hp(f), 38);
});

test("Disciple of Life adds 2 plus the level of the slot", async () => {
  const h = hero({ features: ["disciple-of-life"] });
  h.system.attributes.hp.value = 10;
  await run(spell(h, "cure-wounds", 1, { type: "heal", damage: "2d8" }), [h], { scaling: 1 });
  assert.equal(hp(h), 10 + 10 + 4);
});

test("Ice Knife bursts on a miss too; Hail of Thorns spends slot and Bonus Action", async () => {
  const h = hero({ features: [] }),
    a = foe("A", { ac: 30 }),
    b = foe("B", { x: 200 });
  a.nextSaves = [20];
  await run(spell(h, "ice-knife", 1, { kind: "ranged", d20: 12, damage: "1d10" }), [a]);
  assert.deepEqual([hp(a), hp(b)], [50, 42]);
  giveItem(h, "hail-of-thorns", { type: "spell", system: { level: 1, method: "spell", prepared: true } });
  h.system.spells = { spell1: { value: 1, level: 1 } };
  a.system.attributes.ac.value = 10;
  answer(/hail-of-thorns/);
  await run(sword(h, { id: "longbow", kind: "ranged" }), [a]);
  assert.equal(h.system.spells.spell1.value, 0);
  assert.equal(spent(h, "bonus"), true);
  assert.equal(hp(b), 36);
});

test("Shocking Grasp stops Opportunity Attacks", async () => {
  const h = hero(),
    f = foe();
  sword(f);
  game.combat.combatants = [h, f].map(actor => ({ actor, tokenId: actor.token.id }));
  Object.assign(canvas.scene, { tokens: scene.tokens });
  const path = [
    { i: 0, j: 0 },
    { i: 0, j: -1 },
    { i: 0, j: -2 }
  ];
  assert.equal(threats(h.token, path).length, 1);
  await affect(f, "shocking-grasp", h);
  assert.equal(threats(h.token, path).length, 0);
});

test("Sharpshooter does not cover spells, nor Spell Sniper bows", async () => {
  const h = hero({ features: ["spell-sniper"] }),
    f = foe();
  const bow = sword(h, { id: "longbow", kind: "ranged" }),
    bolt = spell(h, "fire-bolt", 0, { kind: "ranged" });
  await run(bow, [f]);
  await run(bolt, [f]);
  assert.equal(bow.rolled[0].disadvantage, true);
  assert.equal(bolt.rolled[0].disadvantage, undefined);
});

test("Heroic Warrior, Action Surge and Undo of Inspiration", async () => {
  const h = hero({ features: ["heroic-warrior"] });
  game.combat.combatants = [{ actor: h }];
  await turnMoment(h, "turnStart");
  assert.equal(h.system.attributes.inspiration, true);
  assert.equal(posted[0].journal[0].was, false);
  h.flags = { "arc-core": { spent: { action: "c:2:0" } } };
  await run(act(giveItem(h, "action-surge"), { type: "utility", damage: "" }), [h]);
  assert.equal(spent(h, "action"), false);
});

test("Lucky is decided before the d20: Advantage for its own rolls, Disadvantage for whoever attacks it", async () => {
  const h = hero(),
    f = foe(),
    luck = giveItem(h, "lucky", { uses: 3 });
  answer(/lucky/i);
  const mine = sword(h);
  await run(mine, [f]);
  assert.equal(mine.rolled[0].advantage, true);
  const theirs = sword(f);
  await run(theirs, [h]);
  assert.equal(theirs.rolled[0].disadvantage, true);
  h.saves.length = 0;
  await run(act(giveItem(f, "breath"), { type: "save" }), [h]);
  assert.equal(h.saves[0].advantage, true);
  assert.equal(luck.system.uses.spent, 3);
  await run(theirs, [h]);
  assert.ok(!theirs.rolled[1].disadvantage, "no luck is left");
});
test("Lucky costs nothing when nobody wants it", async () => {
  const h = hero(),
    luck = giveItem(h, "lucky", { uses: 3 });
  answer(/nothing at all/);
  const mine = sword(h);
  await run(mine, [foe()]);
  assert.ok(!mine.rolled[0].advantage);
  assert.equal(luck.system.uses.spent, 0);
});
test("Dodge protects nobody whose Speed is 0", async () => {
  const h = hero(),
    f = foe(),
    against = async () => {
      const a = sword(h);
      await run(a, [f]);
      return !!a.rolled[0].disadvantage;
    };
  f.statusSet.add("dodging");
  assert.equal(await against(), true);
  f.statusSet.add("grappled");
  assert.equal(await against(), false);
  f.statusSet.delete("grappled");
  f.system.attributes.movement = { walk: 0, fly: 30 };
  assert.equal(await against(), true, "it can still fly");
  f.system.attributes.movement = { walk: 0, fly: 0 };
  assert.equal(await against(), false);
});
test("Push and Topple are asked about when the table wants that", async () => {
  const h = hero(),
    f = foe();
  fake.SETTINGS.askMasteries = true;
  try {
    answer(/nothing at all/);
    await run(sword(h, { mastery: "push" }), [f]);
    assert.equal(f.token.x, 100);
    answer(/push/i);
    await run(sword(h, { mastery: "push" }), [f]);
    assert.equal(f.token.x, 300);
  } finally {
    delete fake.SETTINGS.askMasteries;
  }
});
test("Conjure Minor Elementals: the type is chosen once for each use, and is Fire without an answer", async () => {
  const h = hero(),
    f = foe("Foe", { hp: 200 });
  await affect(h, "conjure-minor-elementals", h, {
    flags: {
      "arc-core": { effect: { source: "conjure-minor-elementals", origin: h.uuid, level: 4, concentration: true } }
    }
  });
  answer(/nothing at all/);
  await run(sword(h), [f, f]);
  assert.equal(me.asked.length, 1);
  assert.match(text(posted.at(-1)), /\d+ fire/);
  answer(/acid/i);
  await run(sword(h), [f]);
  assert.match(text(posted.at(-1)), /\d+ acid/);
});
test("Dodge does not help against an attacker that cannot be seen", async () => {
  const h = hero(),
    f = foe(),
    a = sword(h);
  f.statusSet.add("dodging");
  h.statusSet.add("invisible");
  await run(a, [f]);
  assert.ok(a.rolled[0].advantage && !a.rolled[0].disadvantage);
});

test("Counterspell answers Divine Smite: the attack stays, the slot comes back, the Bonus Action is wasted", async () => {
  for (const made of [false, true]) {
    const scene = newScene(),
      a = hero({ owner: me, scene }),
      f = foe("Mage", { owner: me, scene });
    game.combat.combatants = [{ actor: a }, { actor: f }];
    game.combat.combatant = { actor: a };
    giveItem(a, "divine-smite", { type: "spell", system: { level: 1, method: "spell", prepared: true } });
    giveItem(f, "counterspell", { type: "spell", system: { level: 3, method: "spell", prepared: true } });
    a.system.spells = { spell1: { value: 2, max: 2, level: 1 } };
    f.system.spells = { spell3: { value: 1, max: 1, level: 3 } };
    f.system.attributes.spell = { dc: made ? 1 : 60 };
    answer(/smite|counterspell/);
    const flow = new Flow(sword(a), { usage: { arc: { targets: [f.uuid] } } });
    await flow.run();
    assert.match(
      flow.log.lines.map(l => l.text).join(" / "),
      made ? /casts Counterspell/ : /divine-smite is countered/
    );
    assert.deepEqual(
      [a.system.spells.spell1.value, f.system.spells.spell3.value, spent(a, "bonus"), spent(a, "slot")],
      [made ? 1 : 2, 0, true, made]
    );
  }
});

test("Quivering Palm: one creature at a time, over once it is ended, and nothing without vibrations", async () => {
  const monk = hero({ hp: 100 }),
    first = foe("First"),
    second = foe("Second", { x: 100, y: 100 });
  monk.system.classes = { monk: { levels: 17 } };
  giveItem(monk, "monks-focus", { system: { uses: { max: 17, spent: 0, value: 17 } } });
  const palm = giveItem(monk, "quivering-palm");
  answer(/quivering/i);
  const strikes = act(giveItem(monk, "unarmed-strike"), {
    classification: "unarmed",
    damage: "1",
    damageType: "bludgeoning"
  });
  const shaken = actor => [...actor.effects].filter(e => e.name === "Lethal Vibrations").length;
  const end = act(palm, {
    type: "save",
    save: ["con"],
    dc: 60,
    damage: "10",
    damageType: "force"
  });
  await run(end, [first]);
  assert.equal(hp(first), 50);
  FakeRoll.next = [15];
  await run(strikes, [first]);
  assert.deepEqual([shaken(first), shaken(second)], [1, 0]);
  FakeRoll.next = [15];
  await run(strikes, [second]);
  assert.deepEqual([shaken(first), shaken(second)], [0, 1]);
  const before = hp(second);
  await run(end, [second]);
  assert.deepEqual([before - hp(second), shaken(second)], [10, 0]);
  await run(end, [second]);
  assert.equal(before - hp(second), 10);
});
