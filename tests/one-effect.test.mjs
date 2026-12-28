/** Spells of which only one effect counts, and effects whose data say less than their text. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, giveItem, newScene, newCombat, player, usersAre, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { Flow, HANDLED } = await import("../scripts/foundry/flow.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { spellTime } = await import("../scripts/foundry/traits.mjs");
const { effectSource, castLevel } = await import("../scripts/foundry/facts.mjs");
const { formulaFor } = await import("../scripts/foundry/formulas.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false });
CONFIG.DND5E.conditionTypes = { blinded: {}, deafened: {}, stunned: {}, poisoned: {} };

let hero, foe, rolled;
beforeEach(() => {
  const scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  usersAre(player("me"));
  FakeRoll.next = [];
  hero = creature("Hero", { scene, hp: 40 });
  foe = creature("Foe", { side: -1, x: 100, scene, type: "npc", hp: 200 });
  rolled = 1;
  foe.rollSavingThrow = async () => [{ total: rolled, isSuccess: rolled >= 13 }];
});
const effect = (name, { statuses = [], changes = [], duration = { value: 60, units: "seconds" } } = {}) => {
  const data = { name, statuses, duration, system: { changes } };
  return {
    ...data,
    id: name,
    _id: name,
    uuid: `E.${name}`,
    statuses: new Set(statuses),
    toObject: () => structuredClone(data)
  };
};
async function use(id, type, list, more = {}, scaling = 0) {
  const item = giveItem(hero, id, { type: "spell", system: { level: 3, description: { value: "" }, ...more } }),
    activity = fake.activity(item, { Flow, type, damage: "0" });
  activity.damage = { parts: [] };
  if (type === "check") activity.target = { affects: { type: "creature" } };
  activity.applicableEffects = list.map(e => ({ _id: e.id, onSave: false, getEffect: async () => e }));
  const flow = new Flow(activity, { usage: { arc: { targets: [foe.uuid] }, scaling } });
  await (HANDLED.includes(type) ? flow.run() : flow.aside());
  return foe.effects.map(e => e.name);
}

test("Power Word Stun: Stunned up to 150 Hit Points, only slowed to 0 above", async () => {
  const both = () => [effect("Stunned", { statuses: ["stunned"] }), effect("No Movement")];
  assert.deepEqual(await use("power-word-stun", "utility", both()), ["No Movement"]);
  foe.effects.length = 0;
  foe.system.attributes.hp.value = 150;
  assert.deepEqual(await use("power-word-stun", "utility", both()), ["Stunned"]);
});
test("Ray of Enfeeblement and Flesh to Stone: the lesser effect is what a successful save leaves", async () => {
  for (const [id, lesser, greater] of [
    ["ray-of-enfeeblement", "Brief Enfeeblement", "Enervated"],
    ["flesh-to-stone", "Unable to Move", "Turning to Stone"]
  ]) {
    foe.effects.length = 0;
    rolled = 1;
    assert.deepEqual(await use(id, "save", [effect(lesser), effect(greater)]), [greater]);
    foe.effects.length = 0;
    rolled = 20;
    assert.deepEqual(await use(id, "save", [effect(lesser), effect(greater)]), [lesser]);
  }
});
test("Mirror Image gives all its duplicates, without a question", async () => {
  assert.equal(
    (
      await use(
        "mirror-image",
        "utility",
        ["A", "B", "C"].map(n => effect(`Duplicate ${n}`))
      )
    ).length,
    3
  );
});
test("Divine Word: 'Blinded, Deafened' is both, though its data hold neither", async () => {
  foe.system.attributes.hp.value = 35;
  await use("divine-word", "save", [effect("Blinded, Deafened"), effect("Deafened")]);
  assert.deepEqual([...foe.effects[0].statuses], ["blinded", "deafened"]);
});
test("an effect for the user goes to the user", async () => {
  await use("holding-on", "save", [effect("Self: Attack Adv.")]);
  assert.equal(foe.effects.length, 0);
  assert.equal(hero.effects.at(-1).name, "Self: Attack Adv.");
});
test("one round of a spell that lasts a minute is a minute", () => {
  const spell = value => ({
      type: "spell",
      system: { duration: { value: "1", units: "minute" }, description: { value } }
    }),
    round = { value: 1, units: "rounds", expiry: "turnStart" };
  assert.equal(spellTime(spell("For the duration, they have Disadvantage."), round).value, 60);
  assert.equal(spellTime(spell("Blinded for 10 minutes."), round).value, 600);
  assert.equal(spellTime(spell("until the end of your next turn"), round).value, 1);
  assert.equal(spellTime({ type: "feat" }, round), round);
});
test("Contagion: Disadvantage with the ability that was chosen", () => {
  assert.ok(book.get("contagion").some(r => r.when === "save" && r.if.effectNamesAbility && r.do.disadvantage));
});

test("the card says how it ends: only what holds for this effect", async () => {
  const { lasts } = await import("../scripts/engine/lasts.mjs"),
    rules = book.get("eyebite");
  const minute = { value: 60, units: "seconds" };
  assert.match(lasts({ duration: minute, rules, name: "Asleep" }), /ends if it takes damage/);
  assert.equal(lasts({ duration: minute, rules, name: "Panicked" }), "for 1 minute");
  assert.equal(
    lasts({ statuses: ["restrained"], dc: 15, inArea: true, name: "Webbed" }),
    "until it breaks free (DC 15) or leaves the area"
  );
});

test("Arcane Recovery: slots of the wizard's choice, never more than half its level", async () => {
  const { recoverSlots, spentLevels } = await import("../scripts/foundry/recovery.mjs"),
    { Log } = await import("../scripts/foundry/log.mjs");
  hero.system.spells = {
    spell1: { value: 0, max: 4 },
    spell2: { value: 1, max: 3 },
    spell6: { value: 0, max: 1 },
    pact: { value: 0, max: 2, level: 3 }
  };
  assert.deepEqual(
    spentLevels(hero).map(s => s.key),
    ["spell1", "spell2"]
  );
  const answers = ["Level 2", "Level 1"];
  const me = player("me", { wants: { test: label => label.startsWith(answers[0]) && !!answers.shift() } });
  usersAre(me);
  hero.testUserPermission = u => u === me;
  const log = new Log(hero, "Arcane Recovery");
  await recoverSlots(hero, 3, "Arcane Recovery", log);
  assert.equal(hero.system.spells.spell2.value, 2);
  assert.equal(hero.system.spells.spell1.value, 1);
  assert.equal(answers.length, 0);
});
test("Ethereal Jaunt: there, and back again", async () => {
  await use("ethereal-jaunt", "utility", []);
  assert.ok(hero.statuses.has("ethereal"));
  await use("ethereal-jaunt", "utility", []);
  assert.ok(!hero.statuses.has("ethereal"));
});
test("an effect that is only Exhaustion is one level more", async () => {
  await use("tiring", "save", [effect("Exhaustion", { statuses: ["exhaustion"] })]);
  assert.equal(foe.system.attributes.exhaustion, 1);
  assert.equal(foe.effects.length, 0);
});

test("Mirror Image: one die for each duplicate left, and no use against Truesight", async () => {
  const duplicates = () =>
    ["A", "B", "C"].map(n => fake.affect(foe, "mirror-image", foe, { name: `Duplicate ${n}`, id: n, uuid: `D.${n}` }));
  const sword = giveItem(hero, "sword", { type: "weapon" });
  const swing = async () => {
    const attack = fake.activity(sword, { Flow, type: "attack", attack: true, damage: "5" });
    FakeRoll.next = [15];
    await new Flow(attack, { usage: { arc: { targets: [foe.uuid] } } }).run();
  };
  duplicates();
  foe.system.attributes.ac.value = 10;
  const made = [],
    { evaluate } = FakeRoll.prototype;
  FakeRoll.prototype.evaluate = function (...args) {
    made.push(this.formula);
    return evaluate.apply(this, args);
  };
  try {
    await swing();
    assert.deepEqual(
      made.filter(f => /^\dd6$/.test(f)),
      ["3d6"]
    );
    made.length = 0;
    hero.system.attributes.senses = { truesight: 60 };
    await swing();
    assert.ok(!made.some(f => /^\dd6$/.test(f)));
  } finally {
    FakeRoll.prototype.evaluate = evaluate;
  }
});
test("Blur does not trouble who has Blindsight", () => {
  const [rule] = book.get("blur");
  assert.deepEqual(rule.if, { not: { pierced: true } });
});

test("Maze: no save, and nobody reaches whoever is banished", async () => {
  const { apart, away } = await import("../scripts/foundry/planes.mjs");
  await use("maze", "check", []);
  assert.equal(away(foe), true);
  assert.equal(apart(hero, foe), true);
  assert.equal(apart(foe, foe), false, "it can still help itself");
  foe.effects.splice(0);
  assert.equal(apart(hero, foe), false);
});
test("Resurrection: four days of a penalty, and a Long Rest takes one away", async () => {
  await use(
    "resurrection",
    "utility",
    [1, 2, 3, 4].map(n => effect(`Resurrection Sickness (Day ${n})`))
  );
  assert.equal(foe.effects.length, 4);
  const { registerTurns } = await import("../scripts/foundry/turns.mjs"),
    hooks = {},
    { on } = Hooks;
  Hooks.on = (name, fn) => (hooks[name] = fn);
  registerTurns();
  Hooks.on = on;
  hooks["dnd5e.restCompleted"](foe, { longRest: true }, {});
  await fake.sleep(20);
  assert.equal(foe.effects.length, 3);
});
test("A rest ends what had less time left than the rest takes", async () => {
  await foe.createEmbeddedDocuments("ActiveEffect", [{ name: "Blessed" }, { name: "Sheathed" }, { name: "Forever" }]);
  const [short, long] = foe.effects;
  short.duration = { secondsRemaining: 60 };
  long.duration = { secondsRemaining: 24 * 3600 };
  const { registerTurns } = await import("../scripts/foundry/turns.mjs"),
    hooks = {},
    { on } = Hooks;
  Hooks.on = (name, fn) => (hooks[name] = fn);
  registerTurns();
  Hooks.on = on;
  hooks["dnd5e.restCompleted"](foe, { longRest: true }, { duration: 480 });
  await fake.sleep(20);
  assert.deepEqual(
    foe.effects.map(e => e.name),
    ["Sheathed", "Forever"]
  );
});
test("two paladins: the better Aura of Protection counts, and dnd5e's own is not added again", async () => {
  const { auras } = await import("../scripts/foundry/auras.mjs"),
    paladin = (name, mod, effects) => {
      const p = creature(name, {
        x: 100,
        scene: canvas.scene,
        features: ["aura-of-protection"],
        classes: { paladin: 6 }
      });
      p.system.abilities.cha.mod = mod;
      if (effects) p.items.at(-1).effects = effects;
      return p;
    };
  const low = paladin("Low", 2);
  assert.equal(auras(low, {}, "save").length, 1);
  low.items.at(-1).effects = [{ transfer: true, disabled: false, changes: [{ key: "system.bonuses.abilities.save" }] }];
  assert.equal(auras(low, {}, "save").length, 0);
  paladin("High", 5);
  const [one, ...more] = auras(hero, {}, "save");
  assert.equal(more.length, 0);
  assert.equal(one.actor.name, "High");
});
test("an effect remembers the slot it was cast with: Phantasmal Killer, Armor of Agathys, Dispel Magic", async () => {
  await use("phantasmal-killer", "save", [effect("Fears Manifested")], { level: 4 }, 2);
  const [made] = foe.effects,
    src = effectSource(made);
  assert.equal(src.level, 6);
  const c = { actor: foe, item: null, effect: made, src, ctx: {} };
  assert.equal(formulaFor(c, "(@spellLevel)d10"), "6d10");
  // An effect that dnd5e itself put on: its own level, and the levels above it apart.
  const theirs = { name: "Armor of Agathys", flags: { dnd5e: { spellLevel: 1, scaling: 2 } } };
  assert.equal(effectSource(theirs).level, 3);
  assert.equal(effectSource({ name: "Light", flags: { dnd5e: { spellLevel: 0, scaling: 0 } } }).level, 0);
  // A scroll of a 4th-level spell written at the 6th level.
  const scroll = {
    type: "consumable",
    system: {},
    flags: { dnd5e: { scaling: 2, spellLevel: { base: 4, value: 6 } } }
  };
  assert.equal(castLevel(scroll, 2), 6);
  assert.equal(castLevel({ system: { level: 0 } }, 1), 0);
});
test("the spell of a scroll is a spell: resisted as one, and an attack with it is no Attack action", async () => {
  const scroll = giveItem(hero, "fire-bolt", {
      type: "consumable",
      system: { type: { value: "scroll" }, description: { value: "" } }
    }),
    activity = fake.activity(scroll, { Flow, type: "attack", kind: "ranged", classification: "spell" });
  const { activityFacts, isMagic } = await import("../scripts/foundry/facts.mjs");
  assert.ok(
    isMagic(scroll) && !isMagic(giveItem(hero, "potion", { type: "consumable", system: { type: { value: "potion" } } }))
  );
  assert.equal(activityFacts(activity).spell, true);
});
test("the effect of a scroll that is used up is still the effect of a spell", async () => {
  const scroll = giveItem(hero, "hold-monster", {
    type: "consumable",
    system: { type: { value: "scroll" }, description: { value: "" } }
  });
  scroll.flags = { dnd5e: { spellLevel: { base: 5, value: 5 } } };
  const activity = fake.activity(scroll, { Flow, type: "save", damage: "" }),
    held = effect("Paralyzed", { statuses: ["paralyzed"] });
  activity.applicableEffects = [{ _id: held.id, onSave: false, getEffect: async () => held }];
  await new Flow(activity, { usage: { arc: { targets: [foe.uuid] } } }).run();
  const src = effectSource(foe.effects[0]);
  assert.equal(src.level, 5);
  assert.ok(src.spell);
});
test("Guidance: a spell that lists alternatives asks for one, and gives it", async () => {
  const me = player("me", { wants: /Stealth/ });
  usersAre(me);
  hero.testUserPermission = u => u === me;
  const names = await use("guidance", "utility", [effect("Arcana Guidance"), effect("Stealth Guidance")]);
  assert.deepEqual(names, ["Stealth Guidance"]);
});
