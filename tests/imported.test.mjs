/**
 * Monsters that an importer has left as text: no effect on any action, only words. What dnd5e's own monsters do through
 * their data has to happen here too. The texts are written for these tests.
 */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, newScene, usersAre, FakeRoll, newCombat, posted } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { turnMoment } = await import("../scripts/foundry/turns.mjs");
const { afterSave, readClauses, damageOf } = await import("../scripts/engine/clauses.mjs");
const { readRules, strip } = await import("../scripts/engine/reader.mjs");
const { lasts } = await import("../scripts/engine/lasts.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false });
CONFIG.DND5E.conditionTypes = {};

let scene, monster, hero;
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  usersAre(player("me"));
  FakeRoll.next = [];
  posted.length = 0;
  monster = creature("Fiend", { side: -1, scene, type: "npc", hp: 60 });
  hero = creature("Hero", { x: 100, scene, hp: 60 });
});
const write = (name, text, activity = {}) => {
  const item = giveItem(monster, name, { type: "feat", system: { equipped: true, description: { value: text } } });
  item.identifier = name.toLowerCase().replace(/\W+/g, "-");
  return fake.activity(item, { Flow, type: "save", save: ["con"], damage: "", ...activity });
};
const use = activity => new Flow(activity, { usage: { arc: { targets: [hero.uuid] } } }).run();
const hp = actor => actor.system.attributes.hp.value;
const effectOf = status => hero.effects.find(e => e.statuses.has(status));

const STONE =
  "Constitution Saving Throw: DC 13, one creature. First Failure: The target has the Restrained condition and repeats the save at the end of its next turn if it is still Restrained, ending the effect on itself on a success. Second Failure: The target has the Petrified condition instead of the Restrained condition.";
test("a second failure turns to stone who was only held by the first", async () => {
  hero.nextSaves = [1];
  await use(write("Stony Look", STONE));
  assert.ok(hero.statuses.has("restrained") && !hero.statuses.has("petrified"));
  // It waits for that save, however long it takes.
  assert.equal(effectOf("restrained").duration?.value ?? null, null);
  hero.nextSaves = [2];
  await turnMoment(hero, "turnEnd");
  assert.ok(hero.statuses.has("petrified") && !hero.statuses.has("restrained"));
  // And the stone stays: there is no third save.
  hero.nextSaves = [30];
  await turnMoment(hero, "turnEnd");
  assert.ok(hero.statuses.has("petrified"));
});
test("a success the second time ends it", async () => {
  hero.nextSaves = [1];
  await use(write("Stony Look", STONE));
  hero.nextSaves = [30];
  await turnMoment(hero, "turnEnd");
  assert.equal(hero.effects.length, 0);
});
test("the second failure may ask for more saves, and those can end it", async () => {
  const numb =
    "Constitution Saving Throw: DC 13, each creature in a 30-foot Cone. First Failure: The target has the Incapacitated condition until the end of its next turn, when it repeats the save. Second Failure: The target has the Paralyzed condition, and it repeats the save at the end of each of its turns, ending the effect on itself on a success. After 1 minute, it succeeds automatically.";
  hero.nextSaves = [1];
  await use(write("Numbing Breath", numb));
  hero.nextSaves = [1];
  await turnMoment(hero, "turnEnd");
  assert.ok(hero.statuses.has("paralyzed") && !hero.statuses.has("incapacitated"));
  assert.equal(effectOf("paralyzed").duration.value, 60);
  hero.nextSaves = [30];
  await turnMoment(hero, "turnEnd");
  assert.equal(hero.effects.length, 0);
});

const DREAM =
  "Wisdom Saving Throw: DC 13, one creature. Failure: If the target has 20 Hit Points or fewer, it has the Unconscious condition for 1 hour, until it takes damage, or until a creature within 5 feet of it takes an action to wake it. Otherwise, the target takes 9 (2d8) Psychic damage.";
for (const [left, sleeps] of [
  [20, true],
  [21, false]
])
  test(`with ${left} Hit Points it ${sleeps ? "sleeps and is not hurt" : "is hurt and stays awake"}`, async () => {
    hero.system.attributes.hp.value = left;
    hero.nextSaves = [1];
    await use(write("Bad Dream", DREAM, { damage: "2d8", damageType: "psychic" }));
    assert.equal(hero.statuses.has("unconscious"), sleeps);
    assert.equal(hp(hero) === left, sleeps);
  });

test("what hurts at the start of each turn is no damage of the save itself", async () => {
  const wind =
    "Strength Saving Throw: DC 13 (a creature makes this save only once per turn). Failure: While in the whirlwind, the target has the Restrained condition and moves with the whirlwind. At the start of each of its turns, the Restrained target takes 9 (2d8) Thunder damage. At the end of each of its turns, the target repeats the save, ending the effect on itself on a success.";
  assert.equal(damageOf(wind), null);
  hero.nextSaves = [1];
  await use(write("Spinning Air", wind));
  assert.ok(hero.statuses.has("restrained"));
  assert.equal(hp(hero), 60);
  await turnMoment(hero, "turnStart");
  assert.ok(hp(hero) < 60);
  // dnd5e takes away what depends on an effect that ends.
  const hurt = hero.effects.find(e => !e.statuses.has("restrained"));
  assert.equal(hurt.flags.dnd5e.dependentOn, effectOf("restrained").uuid);
  hero.nextSaves = [30];
  await turnMoment(hero, "turnEnd");
  assert.ok(!hero.statuses.has("restrained"));
});

test("failing by 5 or more takes the place of the milder failure", async () => {
  const fang =
    "Constitution Saving Throw: DC 13, one creature. Failure: The target has the Poisoned condition until the end of the fiend's next turn. Failure by 5 or More: The target has the Poisoned condition for 1 minute. While Poisoned, the target has the Unconscious condition, which ends early if the target takes any damage.";
  hero.nextSaves = [1];
  await use(write("Drowsy Fang", fang));
  assert.equal(hero.effects.filter(e => e.statuses.has("poisoned")).length, 1);
  assert.equal(effectOf("poisoned").duration.value, 60);
  assert.ok(hero.statuses.has("unconscious"));
  // Only the sleep ends with the damage, not the poison.
  const [rule] = readRules(fang).filter(r => r.when === "damagedBy");
  assert.deepEqual(rule.if, { effectName: "unconscious" });
});

test("the reader: until the end of its turn, a broken link, a save after each wound", () => {
  const [stage] = readClauses(
    "Wisdom Saving Throw: DC 13. Failure: The target has the Frightened condition until the end of its turn."
  ).stages;
  assert.equal(stage.clauses[0].until, "turnEnd");
  assert.equal(lasts({ duration: { expiry: "turnEnd" } }), "until the end of this turn");
  assert.match(
    strip("saving throws to maintain &amp;Reference[Concentration} until the end"),
    /maintain Concentration until/
  );
  const wounds = text => readRules(text).filter(r => r.when === "damagedBy" && r.do.repeatSave);
  assert.equal(
    wounds("The target repeats the save whenever it takes damage, ending the effect on a success.").length,
    1
  );
  const [song] = wounds("Whenever it takes damage from a source other than the singer, the target repeats the save.");
  assert.deepEqual(song.if, { not: { otherIsOrigin: true } });
});

/* The monsters of the 2014 rules: other words, and "[[/save]]" where the number should be. */

const strike = (name, text, { save = {}, damage = "1d6" } = {}) => {
  const item = giveItem(monster, name, { type: "weapon", system: { equipped: true, description: { value: text } } });
  item.identifier = name.toLowerCase().replace(/\W+/g, "-");
  const hit = fake.activity(item, { Flow, damage });
  fake.activity(item, { Flow, type: "save", save: ["con"], damage: "", ...save });
  return hit;
};
test("'must succeed on a [[/save]] saving throw or be Paralyzed' asks for that save before anything happens", async () => {
  const text = "The target must succeed on a [[/save]] saving throw or be &amp;reference[paralyzed] for 1 minute.";
  hero.nextSaves = [30];
  await use(strike("Cold Claws", text));
  assert.ok(!hero.statuses.has("paralyzed"));
  hero.nextSaves = [1];
  await use(strike("Colder Claws", text));
  assert.ok(hero.statuses.has("paralyzed"));
});
test("the older second failure: it must repeat the save, and on a failure it is stone", async () => {
  const text =
    "The target must succeed on a [[/save]] saving throw against being magically petrified. On a failed save, the creature begins to turn to stone and is restrained. It must repeat the saving throw at the end of its next turn. On a success, the effect ends. On a failure, the creature is petrified for 24 hours.";
  hero.nextSaves = [1];
  await use(strike("Stony Beak", text));
  assert.ok(hero.statuses.has("restrained") && !hero.statuses.has("petrified"));
  hero.nextSaves = [1];
  await turnMoment(hero, "turnEnd");
  assert.ok(hero.statuses.has("petrified") && !hero.statuses.has("restrained"));
});
test("a gaze that is worse by 5 gives the one or the other, never both", () => {
  const text =
    "It can force it to make a DC 14 Constitution saving throw. If the saving throw fails by 5 or more, the creature is instantly petrified. Otherwise, a creature that fails the save begins to turn to stone and is restrained. The restrained creature must repeat the saving throw at the end of its next turn, becoming petrified on a failure or ending the effect on a success.";
  const { stages } = readClauses(text),
    due = margin =>
      ["petrified", "restrained"].filter(s => afterSave(stages, { statuses: [s] }, { success: false, margin }).due);
  assert.deepEqual(due(-6), ["petrified"]);
  assert.deepEqual(due(-2), ["restrained"]);
  assert.ok(stages.some(s => s.kind === "second"));
});
test("two breaths in one text: each save brings its own", async () => {
  const text =
    "It uses one of the following breath weapons. Cold Breath. It exhales ice. Each creature in that area must make a DC 15 Constitution saving throw, taking 9 (2d8) cold damage on a failed save. Numbing Breath. It exhales gas. Each creature in that area must succeed on a DC 15 Constitution saving throw or be paralyzed for 1 minute. A creature can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success.";
  const cold = write("Breath Weapons", text, { name: "Cold Breath" }),
    numb = fake.activity(cold.item, { Flow, type: "save", name: "Numbing Breath", save: ["con"], damage: "" });
  hero.nextSaves = [1];
  await use(cold);
  assert.ok(!hero.statuses.has("paralyzed"));
  hero.nextSaves = [1];
  await use(numb);
  assert.ok(hero.statuses.has("paralyzed"));
});
test("what the monster itself has to save against is not asked of the target", () => {
  const { hit, save } = readClauses(
    "The target is swallowed. While swallowed, the creature is blinded and restrained. If the worm takes 30 damage or more on a single turn from a creature inside it, the worm must succeed on a DC 21 Constitution saving throw at the end of that turn or regurgitate all swallowed creatures, which fall prone."
  );
  assert.equal(save, null);
  assert.ok(hit.some(c => c.statuses.includes("blinded")));
  assert.ok(!hit.some(c => c.statuses.includes("prone")));
});
test("a creature without any Hit Point maximum left is dead", async () => {
  hero.system.attributes.hp.max = 5;
  hero.system.attributes.hp.value = 5;
  const text =
    "The target must succeed on a [[/save]] saving throw or its hit point maximum is reduced by an amount equal to the damage taken. The target dies if this effect reduces its hit point maximum to 0.";
  hero.nextSaves = [1];
  await use(strike("Grave Touch", text, { damage: "9d8" }));
  assert.ok(hero.statuses.has("dead"));
});
test("older words: in this way, for the same duration, more than one kind of roll", () => {
  const stages = text => readClauses(text).stages;
  const [, asleep] = stages(
    "The target must succeed on a DC 13 Constitution saving throw or be poisoned for 1 hour. If the saving throw fails by 5 or more, the target is also unconscious while poisoned in this way."
  );
  assert.equal(asleep.clauses[0].along, "poisoned");
  const [, still] = stages(
    "It must succeed on a DC 11 Wisdom saving throw or become frightened until the end of the mummy's next turn. If the target fails the saving throw by 5 or more, it is also paralyzed for the same duration."
  );
  assert.equal(still.clauses[0].until, "sourceEnd");
  const [weak] = stages(
    "Each creature must succeed on a DC 15 Strength saving throw or have disadvantage on Strength-based attack rolls, Strength checks, and Strength saving throws for 1 minute."
  );
  assert.deepEqual(weak.clauses[0].marks.burden, { kinds: ["save", "check", "attack"], abilities: ["str"] });
});
test("failed by 5: stone at once, with no second save to escape it", async () => {
  const text =
    "It can force it to make a DC 14 Constitution saving throw. If the saving throw fails by 5 or more, the creature is instantly petrified. Otherwise, a creature that fails the save begins to turn to stone and is restrained. The restrained creature must repeat the saving throw at the end of its next turn, becoming petrified on a failure or ending the effect on a success.";
  hero.nextSaves = [1];
  await use(write("Stare", text));
  assert.ok(hero.statuses.has("petrified") && !hero.statuses.has("restrained"));
  hero.nextSaves = [20];
  await turnMoment(hero, "turnEnd");
  assert.ok(hero.statuses.has("petrified"));
});
test("a condition that ends, or belongs to the item itself, is not given to the target", () => {
  const given = text => readClauses(text).hit.flatMap(c => c.statuses);
  assert.deepEqual(
    given("The creature regains 2d8 + 2 hit points, ceases to be poisoned, and is cured of any disease."),
    []
  );
  assert.deepEqual(given("This axe is cursed, and becoming attuned to it extends the curse to you."), []);
});
/** A spell as some importers leave it: a save, a duration and words. */
const spell = (name, text, { duration = { value: 1, units: "minute" }, ...activity } = {}) => {
  const item = giveItem(monster, name, { type: "spell", system: { level: 2, duration, description: { value: text } } });
  item.identifier = name.toLowerCase().replace(/\W+/g, "-");
  return fake.activity(item, { Flow, type: "save", save: ["wis"], damage: "", ...activity });
};
test("a spell without effects does what its text says, for as long as the spell lasts", async () => {
  hero.nextSaves = [1];
  await use(
    spell(
      "Hold Person",
      "The target must succeed on a Wisdom saving throw or have the Paralyzed condition for the duration. At the end of each of its turns, the target repeats the save, ending the spell on itself on a success."
    )
  );
  assert.ok(hero.statuses.has("paralyzed"));
  assert.equal(effectOf("paralyzed").duration.value, 60);
  hero.nextSaves = [20];
  await turnMoment(hero, "turnEnd");
  assert.ok(!hero.statuses.has("paralyzed"));
});
test("Sleep without effects: drowsy first, asleep after a second failure", async () => {
  hero.nextSaves = [1];
  await use(
    spell(
      "Sleep",
      "Each creature must succeed on a Wisdom saving throw or have the Incapacitated condition until the end of its next turn, at which point it must repeat the save. If the target fails the second save, the target has the Unconscious condition for the duration."
    )
  );
  assert.ok(hero.statuses.has("incapacitated") && !hero.statuses.has("unconscious"));
  hero.nextSaves = [1];
  await turnMoment(hero, "turnEnd");
  assert.ok(hero.statuses.has("unconscious"));
});
test("what a spell says about objects, immunity or somebody Invisible gives nobody a condition", () => {
  const given = text => readClauses(text).hit.flatMap(c => c.statuses);
  assert.deepEqual(given("A flammable object hit by this spell starts burning if it isn't being worn or carried."), []);
  assert.deepEqual(given("Until then, the target can't benefit from the Invisible condition."), []);
  assert.deepEqual(given("The hound is invisible to all creatures except you."), []);
  assert.deepEqual(given("A creature that eats has Immunity to the Frightened and Poisoned conditions."), []);
});
test("a spell that brings an effect of its own is left to it", async () => {
  const cast = spell(
    "Drowse",
    "The target must succeed on a Wisdom saving throw or have the Stunned condition for the duration."
  );
  cast.item.effects = fake.collection([
    { id: "x", name: "Drowsy", transfer: false, statuses: new Set(), toObject: () => ({ name: "Drowsy" }) }
  ]);
  hero.nextSaves = [1];
  await use(cast);
  assert.ok(!hero.statuses.has("stunned"));
});
test("what a spell's text gives ends with the caster's Concentration, on the second failure too", async () => {
  const cast = spell(
    "Sleep",
    "Each creature must succeed on a Wisdom saving throw or have the Incapacitated condition until the end of its next turn, at which point it must repeat the save. If the target fails the second save, the target has the Unconscious condition for the duration."
  );
  const [held] = await monster.createEmbeddedDocuments("ActiveEffect", [
    { name: "Concentrating", statuses: ["concentrating"], flags: { dnd5e: { item: { uuid: cast.item.uuid } } } }
  ]);
  hero.nextSaves = [1];
  await use(cast);
  assert.equal(effectOf("incapacitated").flags.dnd5e?.dependentOn, held.uuid);
  hero.nextSaves = [1];
  await turnMoment(hero, "turnEnd");
  assert.equal(effectOf("unconscious").flags.dnd5e?.dependentOn, held.uuid);
});
test("spells in the words of 2014: until your next turn, becoming, this target", () => {
  const [bolt] = readClauses(
    "On a hit, the target takes 4d6 radiant damage, and the next attack roll made against this target before the end of your next turn has advantage."
  ).hit;
  assert.ok(bolt.marks.advantage && bolt.until === "sourceEnd");
  const failed = text => readClauses(text).stages.flatMap(s => s.clauses);
  assert.equal(
    failed("The target must make a Constitution saving throw. On a failed save, it is blinded until your next turn.")[0]
      .until,
    "sourceStart"
  );
  assert.deepEqual(
    failed("The target must succeed on a Wisdom saving throw or fall prone, becoming incapacitated.").flatMap(
      c => c.statuses
    ),
    ["prone", "incapacitated"]
  );
});
test("a spell with a second save for the end of a turn gives its condition at the first one", async () => {
  const cast = spell(
    "Night Terror",
    "The target must make a Wisdom saving throw. On a failed save, the target becomes Frightened for the duration."
  );
  fake.activity(cast.item, { Flow, type: "save", save: ["wis"], damage: "" });
  hero.nextSaves = [1];
  await use(cast);
  assert.ok(hero.statuses.has("frightened"));
  assert.equal(effectOf("frightened").duration.value, 60);
});

/* Spells that came without the effect they have in the book */
const cast = async (id, { effects = [], wants = null, save = ["wis"] } = {}) => {
  const me = player("me", { wants });
  usersAre(me);
  monster.testUserPermission = u => u === me;
  const item = giveItem(monster, id, { type: "spell", system: { level: 1 } }),
    spell = fake.activity(item, { Flow, type: "save", save, damage: "" });
  spell.effects = effects;
  hero.nextSaves = [1];
  await use(spell);
  return hero.effects.map(e => e.name);
};
const valueOf = key => hero.effects[0].system.changes.find(c => c.key.endsWith(key))?.value;
test("Bane, Slow, Faerie Fire and Banishment work without an effect of their own", async () => {
  assert.deepEqual(await cast("bane"), ["Bane"]);
  assert.deepEqual([valueOf("mwak.bonus"), valueOf("save.bonus")], ["-1d4", "-1d4"]);
  await hero.effects[0].delete();
  assert.deepEqual(await cast("slow"), ["Slow"]);
  assert.deepEqual(
    [valueOf("ac.bonus"), valueOf("movement.multiplier"), valueOf("dex.save.roll.bonus")],
    ["-2", "0.5", "-2"]
  );
  // It saves again at the end of its turn.
  hero.nextSaves = [30];
  await turnMoment(hero, "turnEnd");
  assert.equal(hero.effects.length, 0);
  assert.deepEqual(await cast("faerie-fire"), ["Faerie Fire"]);
  await hero.effects[0].delete();
  await cast("banishment");
  assert.ok(hero.statuses.has("incapacitated"));
});
test("a spell that brings its own effect gets no second one", async () => {
  assert.deepEqual(await cast("bane", { effects: [{ _id: "x" }] }), []);
});
test("Blindness or Deafness: the caster picks one", async () => {
  await cast("blindness-deafness", { wants: /deafened/, save: ["con"] });
  assert.ok(hero.statuses.has("deafened") && !hero.statuses.has("blinded"));
});
test("Flesh to Stone: three failures more, and it is stone", async () => {
  await cast("flesh-to-stone", { save: ["con"] });
  assert.ok(hero.statuses.has("restrained"));
  for (let n = 0; n < 3; n++) {
    hero.nextSaves = [1];
    await turnMoment(hero, "turnEnd");
  }
  assert.ok(hero.statuses.has("petrified"));
});
