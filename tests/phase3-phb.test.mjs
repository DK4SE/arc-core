/** Third part of the Player's Handbook: smart damage types, maneuvers on checks, focus defenses, longer range. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, labels, creature, giveItem, affect, newScene, usersAre, spent, FakeRoll, newCombat, posted } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { overcome, turnMoment } = await import("../scripts/foundry/turns.mjs");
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

const { hide } = await import("../scripts/foundry/stunts.mjs");
const { rangeOf } = await import("../scripts/foundry/aim.mjs");
const { perceive } = await import("../scripts/engine/senses.mjs");
const starts = (...actors) => {
  game.combat.combatants = actors.map(actor => ({ actor }));
  game.combat.turns = game.combat.combatants;
  game.combat.combatant = game.combat.combatants[0];
};
const shrugs = (actor, ...types) => types.forEach(t => actor.system.traits.dr.value.add(t));
const kinds = log => log.lines.flatMap(l => l.damage ?? []).map(d => d.type);

test("Empowered Strikes turns to force only when it helps", async () => {
  const h = hero({ features: ["empowered-strikes"] }),
    [soft, hard] = [foe("Soft"), foe("Hard")];
  shrugs(hard, "bludgeoning");
  const a = fist(h);
  assert.deepEqual(kinds(await run(a, [soft])), ["bludgeoning"]);
  assert.deepEqual(kinds(await run(a, [hard])), ["force"]);
});
test("Divine Strike and Primal Strike pick a type that works", async () => {
  const cases = [
    [[], "radiant"],
    [["radiant"], "necrotic"],
    [["radiant", "necrotic"], "radiant"]
  ];
  for (const [resisted, wanted] of cases) {
    const h = hero({ features: ["divine-strike"], classes: { cleric: 7 } }),
      f = foe();
    shrugs(f, ...resisted);
    assert.deepEqual(kinds(await run(sword(h), [f])).slice(1), [wanted]);
  }
  const h = hero({ features: ["primal-strike"], classes: { druid: 7 } }),
    f = foe();
  shrugs(f, "cold", "fire");
  assert.deepEqual(kinds(await run(sword(h), [f])).slice(1), ["lightning"]);
});
test("Elemental Affinity follows the chosen type, not any other", async () => {
  const h = hero(),
    item = giveItem(h, "elemental-affinity");
  item.system.advancement = new Map([["a", { value: { chosen: new Set(["dr:cold"]) } }]]);
  shrugs(h, "fire");
  const cast = type => spell(h, `bolt-${type}`, 1, { damage: "1d8", damageType: type });
  const [fire, cold] = [foe("One"), foe("Two")];
  await run(cast("fire"), [fire]);
  await run(cast("cold"), [cold]);
  assert.equal(hp(fire) - hp(cold), 2);
});
test("Agonizing Blast adds Charisma once, and Eldritch Spear reaches farther", async () => {
  const h = hero({ features: ["agonizing-blast", "eldritch-spear"], classes: { warlock: 5 } }),
    blast = spell(h, "eldritch-blast", 0, { kind: "ranged", damage: "1d10", damageType: "force" });
  const data = h.getRollData();
  h.getRollData = () => ({ ...data, details: { level: 5 } });
  blast.range = { value: 120, units: "ft" };
  assert.equal(rangeOf(blast).near, 270);
  const [plain, already] = [foe("One"), foe("Two")];
  await run(blast, [plain]);
  blast.damage.parts[0].bonus = "@mod";
  await run(blast, [already]);
  assert.equal(hp(already) - hp(plain), 2 * 2, "two beams at level 5");
});
test("Superior Defense: three points, everything but force is halved", async () => {
  const h = hero({ features: ["superior-defense"] }),
    focus = giveItem(h, "monks-focus", { uses: 5 }),
    f = foe();
  starts(h, f);
  answer(/superior-defense/i);
  await turnMoment(h, "turnStart");
  assert.equal(focus.system.uses.spent, 3);
  await run(sword(f), [h]);
  const cut = 50 - hp(h);
  await run(sword(f, { id: "force-blade", damageType: "force" }), [h]);
  assert.ok(50 - hp(h) - cut > cut);
  await overcome(h, { statuses: new Set(["incapacitated"]) });
  assert.ok(!h.effects.some(e => e.name === "Superior Defense"));
});
test("Twinkling Constellations changes the form and keeps the time left", async () => {
  const h = hero({ features: ["twinkling-constellations"] }),
    form = giveItem(h, "starry-form"),
    duration = { value: 321, units: "seconds" };
  await affect(h, "starry-form", h, { item: form.uuid, name: "Starry Form: Archer", duration });
  starts(h, foe());
  answer(/Dragon/);
  await turnMoment(h, "turnStart");
  assert.ok(!labels(me).some(l => /Archer/.test(l)));
  assert.deepEqual(
    h.effects.map(e => [e.name, e.duration.value]),
    [["Starry Form: Dragon", 321]]
  );
});
test("Oceanic Gift: the ally uses the druid's numbers", async () => {
  const druid = hero({ features: ["wrath-of-the-sea", "oceanic-gift"], abilities: { wis: { mod: 4 } } }),
    ally = creature("Ally", { x: 100, owner: me, scene, hp: 30 }),
    f = foe("Foe", { x: 200 });
  druid.system.attributes.spell = { dc: 17 };
  await affect(ally, "wrath-of-the-sea", druid, { item: druid.items[1].uuid });
  starts(ally, f);
  answer(/Wrath of the Sea/);
  f.nextSaves = [16];
  await turnMoment(ally, "turnStart");
  assert.ok(hp(f) < 50);
  assert.equal(labels(me).filter(l => /Wrath/.test(l)).length, 1);
});
test("Ambush adds its die to a Stealth check that failed", async () => {
  const h = hero({ features: ["ambush", "commanding-presence"] });
  giveItem(h, "combat-superiority", { uses: 4 });
  h.rollSkill = async () => [{ total: 13 }];
  FakeRoll.next = [6];
  answer(/ambush/i);
  assert.equal(await hide(h.token), true);
  assert.ok(!labels(me).some(l => /commanding/i.test(l)));
});
test("Psionic Sorcery: points instead of the slot, for its own spells only", async () => {
  const h = hero({ features: ["psionic-sorcery"] }),
    points = giveItem(h, "font-of-magic", { uses: 6 });
  h.system.spells = { spell2: { level: 2, value: 1, max: 2 } };
  answer(/Psionic Sorcery/);
  await run(spell(h, "shatter", 2, { type: "save" }), [foe("One")]);
  assert.equal(points.system.uses.spent, 0);
  await run(spell(h, "detect-thoughts", 2, { type: "save" }), [foe("Two")]);
  assert.equal(points.system.uses.spent, 2);
  assert.equal(h.system.spells.spell2.value, 2);
});
test("Versatile Trickster comes only after a Trip", async () => {
  const h = hero({ features: ["sneak-attack", "cunning-strike", "versatile-trickster"], classes: { rogue: 13 } }),
    [one, two] = [foe("One"), foe("Two", { x: 200 })];
  starts(h, one, two);
  creature("Ally", { x: 200, scene });
  one.nextSaves = [1];
  two.nextSaves = [1];
  const a = sword(h, { properties: ["fin"] });
  answer(/^nothing$/);
  await run(a, [one]);
  assert.ok(!labels(me).some(l => /Versatile/.test(l)));
  h.flags = {};
  answer(/Trip|Versatile|^Two$/);
  await run(a, [one]);
  assert.ok(one.statuses.has("prone") && two.statuses.has("prone"));
});
test("Umbral Sight hides from Darkvision in the dark, and from nothing else", () => {
  const eyes = { distance: 30, light: "dark", senses: { darkvision: 60 } };
  assert.equal(perceive(eyes).sees, true);
  assert.equal(perceive({ ...eyes, umbral: true }).sees, false);
  assert.equal(perceive({ ...eyes, umbral: true, light: "dim" }).sees, true);
  assert.equal(perceive({ ...eyes, umbral: true, senses: { darkvision: 60, blindsight: 60 } }).sees, true);
});
test("Hunter's Lore whispers what the prey resists", async () => {
  const h = hero({ features: ["hunters-lore"] }),
    f = foe();
  shrugs(f, "cold");
  CONFIG.DND5E.damageTypes = { cold: { label: "Cold" } };
  const told = [],
    { ChatMessage: before } = globalThis;
  globalThis.ChatMessage = { ...before, implementation: { ...before.implementation, create: async d => told.push(d) } };
  try {
    await run(spell(h, "hunters-mark", 1, { type: "utility", damage: null }), [f]);
  } finally {
    globalThis.ChatMessage = before;
  }
  const note = told.find(d => d.whisper);
  assert.match(note?.content ?? "", /Resistances:<\/strong> cold/i);
});
test("Ray of Sickness poisons, and Blight withers a plant", async () => {
  const h = hero(),
    [f, plant] = [foe(), foe("Shrub")];
  await run(spell(h, "ray-of-sickness", 1, { kind: "ranged", damageType: "poison" }), [f]);
  assert.ok(f.statuses.has("poisoned"));
  plant.system.details = { type: { value: "plant" } };
  plant.nextSaves = [30];
  await run(spell(h, "blight", 4, { type: "save", save: ["con"], damageType: "necrotic" }), [plant]);
  assert.equal(plant.saves.length, 0);
});
