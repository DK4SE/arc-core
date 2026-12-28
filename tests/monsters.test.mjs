/** Monsters: a Multiattack carried out, and what stands only in the text of an attack. Texts are written for these tests. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, newScene, usersAre, FakeRoll, newCombat, posted, sleep } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { planOf } = await import("../scripts/foundry/plans.mjs");
const { costOf } = await import("../scripts/foundry/economy.mjs");
const { mayNeed, rangeOf } = await import("../scripts/foundry/aim.mjs");
const { readPlan } = await import("../scripts/engine/plans.mjs");
const { readClauses } = await import("../scripts/engine/clauses.mjs");
const { carryOut } = await import("../scripts/ui/multiattack.mjs");
const { session } = await import("../scripts/ui/session.mjs");
const { pick, cancelAim } = await import("../scripts/ui/aiming.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, {
  enabled: true,
  opportunity: true,
  npcLegendary: false,
  textReader: true,
  economy: true
});
Object.assign(fake.SETTINGS, { aimMode: true, multiattack: "same", hitChance: "all" });
CONFIG.DND5E.conditionTypes = {};
const element = () => ({
  setAttribute() {},
  classList: { add() {}, remove() {}, toggle() {} },
  style: {},
  dataset: {},
  append() {},
  remove() {}
});
globalThis.document = {
  createElement: element,
  body: element(),
  getElementById: () => element(),
  querySelector: () => element()
};

let scene, me, monster, hero;
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  usersAre((me = player("me")));
  FakeRoll.next = [];
  posted.length = 0;
  game.user.targets = new Set();
  monster = creature("Spirit", { side: -1, scene, type: "npc", hp: 40 });
  hero = creature("Hero", { x: 100, scene, hp: 60 });
  for (const t of scene.tokens) t.object = {};
});
const write = (name, text, options = {}) => {
  const { type = "feat", ...rest } = options,
    item = giveItem(monster, name, { type, system: { equipped: true, range: {}, description: { value: text } } });
  item.identifier = name.toLowerCase().replace(/\W+/g, "-");
  return fake.activity(item, { Flow, ...rest });
};
const weapon = (name, text = "", options = {}) =>
  write(name, text, { type: "weapon", ...options, kind: options.kind ?? "melee" });
const attack = (activity, targets = [hero]) =>
  new Flow(activity, { usage: { arc: { targets: targets.map(t => t.uuid) } } }).run();
const names = actor => actor.effects.map(e => e.name);
/** `weapon` items are attacks, features are utilities. */
const feature = (name, text) => {
  const item = giveItem(monster, name, { system: { description: { value: text } } });
  return fake.activity(item, { Flow, type: "utility", damage: null });
};

test("a plan names its items, one way or the other", () => {
  const items = ["Claw", "Bite (Beast Form Only)", "Fire Ray"].map((name, i) => ({ name, ids: [`id${i}`] }));
  const read = text => readPlan(text, items).ways.map(w => w.map(s => [s.count, ...s.items]));
  assert.deepEqual(read("The beast makes two Claw attacks and uses Bite."), [
    [
      [2, 0],
      [1, 1]
    ]
  ]);
  assert.deepEqual(read("It makes three attacks: one with its bite and two with its claws."), [
    [
      [1, 1],
      [2, 0]
    ]
  ]);
  assert.deepEqual(read("It makes one Claw attack and one Bite attack, or it makes two Fire Ray attacks."), [
    [
      [1, 0],
      [1, 1]
    ],
    [[2, 2]]
  ]);
  assert.deepEqual(read("It makes two [[/item .id0]] or [[/item .id2]] attacks."), [[[2, 0, 2]]]);
  const { swap } = readPlan("It makes two Claw attacks. It can replace one attack with a use of Fire Ray.", items);
  assert.deepEqual(swap, { count: 1, items: [2] });
});

test("a summoned spirit attacks half the level of its spell", () => {
  weapon("Claw", "Hit: [[/damage 1d10 + 3 + 4]]{1d10 + 3 + the spell's level} Slashing damage.");
  const many = feature(
    "Multiattack",
    "The spirit makes a number of attacks equal to half this spell's level (round down)."
  );
  const { ways } = planOf(many.item);
  assert.deepEqual(
    ways.map(w => w.map(s => [s.count, s.items[0].name])),
    [[[2, "Claw"]]]
  );
});

test("Multiattack makes all its attacks on the one target chosen", async () => {
  const claw = weapon("Claw");
  const many = feature("Multiattack", "The spirit makes three Claw attacks.");
  const done = carryOut(many);
  await sleep(20);
  assert.ok(session.aim, "it asks for a target");
  pick(hero.token, {});
  await done;
  assert.equal(claw.used, 3);
});

test("a target that falls is not hit again, and giving up the next one ends it", async () => {
  hero.system.attributes.hp.value = 3;
  const claw = weapon("Claw");
  const done = carryOut(feature("Multiattack", "The spirit makes three Claw attacks."));
  await sleep(20);
  pick(hero.token, {});
  await sleep(150);
  assert.ok(session.aim, "it asks for another target");
  cancelAim();
  await done;
  assert.equal(claw.used, 1);
});

test("a feature that says 'makes one Claw attack' makes it, a trait does not", () => {
  weapon("Claw");
  assert.ok(planOf(feature("Pounce", "The spirit moves, and it makes one Claw attack.").item));
  assert.equal(planOf(feature("Keen Smell", "The spirit has Advantage on checks that rely on smell.").item), null);
});

test("the Multiattack itself takes no action: its first attack does", () => {
  game.combat.combatants = [{ actor: monster, token: monster.token }];
  game.combat.combatant = { actor: monster };
  const claw = weapon("Claw");
  assert.equal(costOf(feature("Multiattack", "The spirit makes two Claw attacks.")), null);
  assert.deepEqual(costOf(claw).marks, ["action", "attackaction1", "attack1", "by-Claw-1"]);
});

test("a hit that forbids healing, as Plutonium writes it", async () => {
  await attack(
    weapon(
      "Claw",
      "Hit: 12 Slashing damage, and the target can't regain @variantrule[Hit Points|XPHB] until the start of the spirit's next turn."
    )
  );
  assert.deepEqual(names(hero), ["Can't regain Hit Points"]);
  const before = hero.system.attributes.hp.value;
  await new Flow(feature("Cure", "The target regains Hit Points equal to [[/r 2d8 + 5]]{2d8 + the spell's level}."), {
    usage: { arc: { targets: [hero.uuid] } }
  }).run();
  assert.equal(hero.system.attributes.hp.value, before);
});

test("a hit that stops the target, and one that does nothing on a miss", async () => {
  const text =
    "Hit: 9 Bludgeoning damage, and the target's @variantrule[Speed|XPHB] is reduced to 0 until the start of the insect's next turn.";
  await attack(weapon("Web Bolt", text, { d20: 2 }));
  assert.deepEqual(names(hero), []);
  await attack(weapon("Web Bolt", text));
  assert.deepEqual(names(hero), ["Speed 0"]);
  assert.equal(hero.effects[0].system.changes[0].value, "0");
});

test("a save that the import left as mere text", async () => {
  game.user.character = { system: { attributes: { spell: { dc: 15 } } } };
  const spew = feature(
    "Venomous Spew",
    "Constitution Saving Throw: Your spell save DC, one creature within 10 feet. Failure: The target has the &amp;Reference[condition=Poisoned] condition until the start of the insect's next turn."
  );
  assert.ok(mayNeed(spew), "it needs a target");
  hero.nextSaves = [18, 5];
  await attack(spew);
  assert.equal(hero.statuses.has("poisoned"), false);
  await attack(spew);
  assert.equal(hero.statuses.has("poisoned"), true);
  assert.equal(monster.statuses.has("poisoned"), false);
  delete game.user.character;
});

test("healing that the import left as mere text", async () => {
  hero.system.attributes.hp.value = 10;
  await attack(
    feature(
      "Healing Touch",
      "The target regains @variantrule[Hit Points|XPHB] equal to [[/r 2d8 + 5]]{2d8 + the spell's level}."
    )
  );
  assert.equal(hero.system.attributes.hp.value, 25);
});

test("a save activity without an effect gives the condition in its text", async () => {
  hero.nextSaves = [3];
  await attack(
    write(
      "Dread",
      "The creature must succeed on a [[/save ability=wis dc=22]] saving throw or be &amp;Reference[condition=frightened] until the start of its next turn.",
      {
        type: "feat",
        ...{ save: ["wis"], damage: null }
      }
    ).item.system.activities.map(a => Object.assign(a, { type: "save" }))[0]
  );
  assert.equal(hero.statuses.has("frightened"), true);
});

test("what the text does not end is left alone", () => {
  assert.deepEqual(readClauses("Hit: 5 damage. Its Speed becomes 0, and it moves with the target.").hit, []);
});

/* What an action gives, read from its text */

test("a condition that comes with another one, and goes with it", async () => {
  const sting = weapon(
    "Sting",
    "Hit: 5 Piercing damage, and the target has the Poisoned condition for 1 hour. While Poisoned, the target has the Paralyzed condition."
  );
  await attack(sting);
  assert.deepEqual([...hero.statuses].sort(), ["paralyzed", "poisoned"]);
  const [first, second] = hero.effects;
  assert.equal(second.flags.dnd5e.dependentOn, first.uuid);
  hero.effects.length = 0;
  hero.system.traits.ci.value.add("poisoned");
  await attack(sting);
  assert.deepEqual([...hero.statuses], []);
});

test("what lasts until the grapple ends goes with the grapple that the item itself brings", async () => {
  const text =
      "Hit: The target has the Grappled condition (escape DC 14), and it has the Poisoned condition until the grapple ends.",
    whip = weapon("Whip", text);
  whip.item.effects = [{ id: "held", name: "Grappled", statuses: new Set(["grappled"]) }];
  await attack(whip);
  assert.deepEqual([...hero.statuses].sort(), ["grappled", "poisoned"]);
  const grip = hero.effects.find(e => e.statuses.has("grappled")),
    sick = hero.effects.find(e => e.statuses.has("poisoned"));
  if (grip !== sick) assert.equal(sick.flags.dnd5e.dependentOn, grip.uuid);
});
test("an effect that no activity applies does not silence the text", async () => {
  const claw = weapon("Claw", "Hit: 5 damage. The target is Grappled (escape DC 14) and Restrained.");
  claw.item.effects = [{ id: "loose", name: "Grappled", statuses: new Set(["grappled"]) }];
  await attack(claw);
  assert.deepEqual([...hero.statuses].sort(), ["grappled", "restrained"]);
});

test("a drained maximum, and the drainer that feeds on it", async () => {
  monster.system.attributes.hp.value = 10;
  const text =
    "Hit: 5 Necrotic damage. The target's Hit Point maximum decreases by an amount equal to the Necrotic damage taken, and the spirit regains Hit Points equal to that amount.";
  await attack(weapon("Drain", text, { damageType: "necrotic", damage: "1d8" }));
  const { hp } = hero.system.attributes,
    lost = 60 - hp.value;
  assert.ok(lost > 0);
  assert.equal(hp.tempmax, -lost);
  assert.equal(monster.system.attributes.hp.value, 10 + lost);
});

test("a weakness that the target saves against each turn", async () => {
  hero.nextSaves = [2];
  const breath = write(
    "Weakening Breath",
    "Strength Saving Throw: DC 13, each creature in a Cone. Failure: The target has Disadvantage on Strength-based D20 Tests and subtracts 2 (1d4) from its damage rolls. It repeats the save at the end of each of its turns, ending the effect on itself on a success. After 1 minute, it succeeds automatically.",
    { save: ["str"], damage: null }
  );
  breath.type = "save";
  await attack(breath);
  assert.equal(hero.effects.length, 2);
  const [first, second] = hero.effects;
  assert.ok(first.flags["arc-core"].effect.rules.some(r => r.do.repeatSave));
  assert.equal(second.flags.dnd5e.dependentOn, first.uuid);
  const changes = hero.effects.flatMap(e => e.system.changes);
  assert.ok(changes.some(c => c.key === "system.rolls.damage.mwak.bonus" && c.value === "-1d4"));
});

test("damage at the start of each turn, Exhaustion, and a creature that is nearly dead", async () => {
  await attack(weapon("Barb", "Hit: 5 damage. It takes 5 (1d10) Fire damage at the start of each of its turns."));
  const [rule] = hero.effects[0].flags["arc-core"].effect.rules;
  assert.deepEqual(rule, {
    when: "turnStart",
    holder: "effect",
    do: { damageSelf: { formula: "1d10", type: "fire" } }
  });
  await attack(weapon("Weight", "Hit: 5 damage, and the target gains 1 Exhaustion level."));
  assert.equal(hero.system.attributes.exhaustion, 1);
  const glare = weapon("Glare", "Hit: 5 damage. If the target has 20 Hit Points or fewer, it drops to 0 Hit Points.");
  await attack(glare);
  assert.ok(hero.system.attributes.hp.value > 0);
  hero.system.attributes.hp.value = 18;
  await attack(glare);
  assert.equal(hero.system.attributes.hp.value, 0);
});

test("the older way of writing a save, with its damage", async () => {
  const bite = weapon(
    "Old Bite",
    "Hit: 5 piercing damage, and the target must make a DC 15 Constitution saving throw, taking 24 (7d6) poison damage on a failed save, or half as much damage on a successful one. If the saving throw fails by 5 or more, the target is poisoned and paralyzed for 1 minute."
  );
  hero.nextSaves = [12, 3];
  await attack(bite);
  assert.deepEqual([...hero.statuses], []);
  hero.system.attributes.hp.value = 60;
  await attack(bite);
  assert.deepEqual([...hero.statuses].sort(), ["paralyzed", "poisoned"]);
});

test("what cannot be done for you is said on the card", async () => {
  await attack(weapon("Grab", "Hit: 5 damage. The target is swallowed and loses its shield."));
  const { lines } = posted.at(-1);
  assert.ok(lines.some(l => l.text.startsWith("By hand: ")));
});

test("what a creature cannot get is not given", () => {
  const read = text => readClauses(text).hit.flatMap(c => c.statuses);
  assert.deepEqual(read("Each ally can't be Charmed or Frightened until the end of its next turn."), []);
  assert.deepEqual(read("The spirit doesn't have the Incapacitated condition."), []);
  assert.deepEqual(read("Any creature that is Poisoned takes more damage."), []);
  assert.deepEqual(read("It fails if the spirit wishes it or if it is Incapacitated."), []);
});

/* Texts written for these tests. */
const { readTraits } = await import("../scripts/engine/traits.mjs");
const { namedActions } = await import("../scripts/engine/plans.mjs");
const { problems, unheard } = await import("../scripts/engine/rules.mjs");
const { actionOf } = await import("../scripts/foundry/basic-actions.mjs");
const trait = (name, text, activities = []) => {
  const item = giveItem(monster, name, { system: { description: { value: text } } });
  item.type = "feat";
  if (activities.length) item.system.activities = activities;
  return item;
};
test("traits about light, magic and allies become rules the engine accepts", () => {
  const reaction = [{ id: "a", type: "utility", cost: "reaction" }];
  const texts = [
    [
      "While in a 10-foot Emanation originating from the chief, the chief and its allies have Advantage on attack rolls and saving throws, provided the chief can act.",
      2
    ],
    ["While in sunlight, the bat has Disadvantage on ability checks and attack rolls.", 1],
    ["While in sunlight, the wisp has Disadvantage on D20 Tests.", 2],
    ["While in Bright Light, the bat has Disadvantage on attack rolls.", 1],
    [
      "The count takes 20 Radiant damage if it starts its turn in sunlight. While in sunlight, it has Disadvantage on attack rolls and ability checks.",
      2
    ],
    [
      "If the brute takes Fire damage, it has Disadvantage on attack rolls and ability checks until the end of its next turn.",
      1
    ],
    [
      "The cat automatically succeeds on saving throws against spells and other magical effects, and the attack rolls of spells automatically miss it.",
      2
    ],
    ["If the beast is targeted by a Magic Missile spell or a spell that requires a ranged attack roll, roll 1d6.", 1],
    [
      "Trigger: The lord is hit by an attack roll. Response: The lord adds 2 to its AC against the attack, possibly causing the attack to miss, and the lord teleports up to 60 feet.",
      1,
      reaction
    ]
  ];
  for (const [text, count, activities] of texts) {
    const rules = readTraits(text, activities, "x");
    assert.equal(rules.length, count, text);
    for (const rule of rules) assert.deepEqual([...problems(rule), ...unheard(rule)], [], text);
  }
});
test("the actions a text names", () => {
  assert.deepEqual(namedActions("The goblin takes the Disengage or Hide action."), {
    ids: ["disengage", "hide"],
    choice: true
  });
  assert.deepEqual(namedActions("The golem takes the Dash and Disengage actions."), {
    ids: ["dash", "disengage"],
    choice: false
  });
  assert.deepEqual(namedActions("The spy takes the Dash, the Disengage, or Hide action.").ids, [
    "dash",
    "disengage",
    "hide"
  ]);
  assert.equal(namedActions("While in Dim Light or Darkness, the shadow takes the Hide action.").ids[0], "hide");
  assert.equal(namedActions("The dragon takes the Attack action."), null);
});
test("a monster's Disengage from its text really disengages", async () => {
  const item = trait("Scurry", "The rat takes the Disengage action.", [{ id: "a", type: "utility" }]);
  const [activity] = item.system.activities;
  const action = actionOf({ ...activity, actor: monster, item, type: "utility" });
  assert.equal(action.instead, true);
  await action.run(monster.token, {});
  assert.ok(monster.flags["arc-core"].spent.disengage);
  assert.ok(posted.at(-1).lines.some(l => /Disengage/.test(l.text)));
});
test("spells do not reach who shrugs them off, and an aura helps an ally's attack", async () => {
  const { applicable } = await import("../scripts/engine/rules.mjs");
  const { candidates } = await import("../scripts/foundry/candidates.mjs");
  const { auras } = await import("../scripts/foundry/auras.mjs");
  trait(
    "Proof",
    "The cat automatically succeeds on saving throws against spells and other magical effects, and the attack rolls of spells automatically miss it."
  );
  const bolt = fake.activity(giveItem(hero, "bolt", { type: "spell", system: { level: 1 } }), { Flow });
  const args = { self: monster, other: hero, activity: bolt };
  assert.ok(applicable(candidates(args), "hitBy").some(c => c.rule.do.turnToMiss));
  assert.ok(applicable(candidates(args), "save").some(c => c.rule.do.autoSucceed));
  trait(
    "Lead",
    "While in a 10-foot Emanation originating from the chief, the chief and its allies have Advantage on attack rolls."
  );
  assert.ok(auras(monster, { other: hero }, "attack").some(c => c.rule.do.advantage));
  assert.equal(auras(hero, { other: monster }, "attack").length, 0);
});
test("sunlight counts only where the GM says so", async () => {
  const { creature: facts } = await import("../scripts/foundry/facts.mjs");
  fake.SETTINGS.light = true;
  assert.equal(facts(monster).light, null);
  monster.token.parent.flags = { "arc-core": { sunlight: true } };
  assert.equal(facts(monster).light, "sun");
  delete monster.token.parent.flags;
  delete fake.SETTINGS.light;
});

/* Extra movement, read from the text. */
test("feet that provoke nothing are counted: the ones after them do", async () => {
  const { provoked } = await import("../scripts/engine/path.mjs");
  const foot = i => ({ i, j: 0, w: 1, h: 1, z: 0, tall: 1 }),
    steps = [1, 2, 3, 4].map(foot),
    foe = reach => [{ id: "f", foot: foot(0), reach }];
  const first = n => n < 2;
  assert.equal(provoked(steps, foe(1)).length, 1);
  assert.equal(provoked(steps, foe(1), { disengaged: first }).length, 0);
  assert.equal(provoked(steps, foe(3), { disengaged: first }).length, 1);
});
test("a monster's own movement is added to its turn, and its first feet are safe", async () => {
  const { unprovoking, movementOf } = await import("../scripts/foundry/walk.mjs"),
    { canvasFeet } = await import("../scripts/foundry/units.mjs");
  const item = trait("Slink", "The rat moves up to half its Speed without provoking Opportunity Attacks.", [
    { id: "a", type: "utility" }
  ]);
  const [activity] = item.system.activities,
    { token } = monster;
  monster.system.attributes.movement = { walk: 30, units: "ft" };
  game.combat.combatants = [{ actor: monster, tokenId: token.id }];
  token.movementHistory = [];
  const before = movementOf(token).left;
  await actionOf({ ...activity, actor: monster, item, type: "utility" }).run(token, {});
  assert.equal(movementOf(token).left, before + canvasFeet(15));
  assert.deepEqual([0, 10, 15].map(canvasFeet).map(unprovoking(token)), [true, true, false]);
  token.movementHistory = [{ cost: canvasFeet(10) }];
  assert.deepEqual([0, 5].map(canvasFeet).map(unprovoking(token)), [true, false]);
});
test("one creature within 30 feet is a target to choose, not an area to place", async () => {
  const gaze = {
    type: "save",
    actor: null,
    item: { type: "feat", system: {}, flags: {} },
    range: { units: "self" },
    target: { template: { type: "radius", size: 30, units: "ft" }, affects: { type: "creature", count: 1 } }
  };
  assert.ok(mayNeed(gaze));
  assert.equal(rangeOf(gaze).near, 30);
  gaze.target.affects.count = null;
  assert.ok(!mayNeed(gaze), "everybody in it: an area");
});
test("an area that dnd5e does not put on the map: picked by hand, or everyone around", async () => {
  const { hasArea, handPicked, reachesAround } = await import("../scripts/foundry/facts.mjs");
  const use = (type, template, units, affects = "creature") => ({
    type,
    actor: null,
    item: { type: "feat", system: {}, flags: {} },
    range: { units },
    target: { prompt: false, template: { units: "ft", ...template }, affects: { type: affects } }
  });
  const leap = use("save", { type: "line", size: 15 }, "self");
  assert.ok(handPicked(leap) && mayNeed(leap) && !hasArea(leap), "Deadly Leap");
  assert.equal(rangeOf(leap).near, 15);
  const roar = use("save", { type: "radius", size: 300 }, "self");
  assert.equal(reachesAround(roar), 300);
  assert.ok(!mayNeed(roar), "Roar: nobody has to be chosen");
  const oil = use("damage", { type: "square", size: 5 }, "ft", "space");
  assert.ok(hasArea(oil) && !handPicked(oil), "oil has its square");
});

test("Venomous Spew is a Bonus Action, whatever dnd5e says, and the card says whose DC it is", async () => {
  const text = "Constitution Saving Throw: Your spell save DC, one creature the insect can see within 10 feet.",
    spew = write("Venomous Spew (Centipede Only)", text, {
      type: "feat"
    });
  spew.type = "save";
  spew.activation = { type: "action" };
  game.combat.started = true;
  assert.equal(costOf(spew), null, "it does not take the action");
  const { priceOf } = await import("../scripts/foundry/facts.mjs");
  assert.equal(priceOf(spew), "bonus");
  assert.equal(priceOf({ ...spew, item: spew.item, actor: hero, activation: { type: "action" } }), "action");
  const { doubtDC } = await import("../scripts/foundry/demands.mjs"),
    said = [],
    log = { note: line => said.push(line) };
  doubtDC({ actor: monster, item: spew.item, log }, 8);
  assert.match(said[0], /DC 8 is Spirit's own/);
  monster.flags = { ...monster.flags, dnd5e: { summon: { origin: "Actor.x.Item.y" } } };
  doubtDC({ actor: monster, item: spew.item, log }, 13);
  assert.equal(said.length, 1, "whoever was summoned has the DC of the caster");
});

test("whom a feature is for is read from its text when an import only wrote self", async () => {
  const { whomSaid } = await import("../scripts/engine/plans.mjs");
  const save = who => whomSaid(`Constitution Saving Throw: DC 14 , ${who}. Failure: 7 (2d6) Poison damage.`);
  assert.deepEqual(save("one creature the insect can see within 10 feet"), { count: 1, feet: 10 });
  assert.deepEqual(save("one Medium or smaller creature in the elemental's space"), { count: 1, feet: 5 });
  assert.deepEqual(save("up to two creatures the imp can see within 60 feet"), { count: 2, feet: 60 });
  assert.deepEqual(save("one creature Grappled by the chuul"), { count: 1, feet: Infinity });
  assert.deepEqual(save("the triggering creature"), { count: 1, feet: Infinity });
  assert.deepEqual(save("each enemy in a 20-foot Emanation originating from the archpriest"), {
    around: 20,
    foes: true
  });
  assert.deepEqual(save("each creature within 30 feet that can hear the wail"), { around: 30, foes: false });
  assert.equal(save("each creature in a 60-foot Cone"), null, "an area has its own place");
  const aura =
    "At the end of each of its turns, each creature of the azer's choice in a 5-foot Emanation takes 5 damage.";
  assert.deepEqual(whomSaid(aura), { around: 5, foes: true });
  const reel = "The ettercap pulls one creature within 30 feet of itself that is Restrained by its Web Strand.";
  assert.deepEqual(whomSaid(reel), { count: 1, feet: 30 });
  assert.equal(whomSaid("The cyclops has Advantage on attack rolls."), null);

  const text = "Constitution Saving Throw: Your spell save DC, one creature the insect can see within 10 feet.",
    spew = write("Imported Spew", text, { type: "feat" });
  Object.assign(spew, {
    type: "utility",
    attack: null,
    range: { units: "self" },
    target: { template: {}, affects: {} }
  });
  spew.item.system.activities = [spew];
  assert.ok(mayNeed(spew), "it asks for a target");
  assert.equal(rangeOf(spew).far, 10);
  spew.range = { units: "ft", value: 60 };
  spew.type = "save";
  assert.equal(rangeOf(spew).far, 60, "what the data says stays");
});

test("each limb holds one creature: from one of two pincers", async () => {
  const { readClauses, unmet } = await import("../scripts/engine/clauses.mjs");
  const hit = text => readClauses(`<p>Melee Attack Roll: +6. Hit: 9 damage. ${text}</p>`).hit;
  const held = "it has the Grappled condition (escape DC 14) from one of two pincers.";
  const [{ demand }] = hit(`If the target is a Large or smaller creature, ${held}`);
  assert.deepEqual(demand.limbs, { count: 2, name: "pincers" });
  assert.equal(unmet(demand, { size: 2, held: 1 }), null);
  assert.match(unmet(demand, { size: 2, held: 2 }), /all of its pincers/);
  const [both] = hit("The target has the Grappled condition (escape DC 14) from both of the griffon's front claws.");
  assert.equal(both.demand.limbs.count, 1);
  const [plain] = hit("The target has the Grappled condition (escape DC 14).");
  assert.equal(plain.demand, null, "nothing counted when the text counts nothing");
});
test("no Reactions until the curse ends goes with the curse", async () => {
  const { readClauses } = await import("../scripts/engine/clauses.mjs");
  const { stages } = readClauses(
    "<p>Dexterity Saving Throw: DC 22, each creature in a 60-foot Cone. Failure or Success: The target is cursed until the end of the hag's next turn. The target can't take Reactions until the curse ends.</p>"
  );
  const mark = stages.flatMap(s => s.clauses).find(c => c.marks?.noReactions);
  assert.equal(mark?.along, "cursed");
});
test("where two areas of one spell overlap, the stronger one acts", async () => {
  const { strongest } = await import("../scripts/foundry/areas.mjs");
  const zone = (name, level, dc) => ({
    item: { type: "spell", name, system: { identifier: name, level: 2 }, flags: {} },
    activity: { save: { dc: { value: dc } } },
    level,
    region: { id: `${name}${level}${dc}` }
  });
  const [a, b, c, other] = [
    zone("moonbeam", 2, 15),
    zone("moonbeam", 3, 13),
    zone("moonbeam", 3, 14),
    zone("web", 2, 10)
  ];
  assert.equal(strongest([a, b, c, other], a.item), c);
  assert.equal(strongest([a, b, c, other], other.item), other, "another spell acts beside it");
});

test("dnd5e's wrong numbers are set right while a monster is brought in, and nobody's own are touched", async () => {
  const { corrections, setRight } = await import("../scripts/foundry/errata.mjs");
  const behir = (denomination = 6) => ({
    name: "Behir",
    items: [
      {
        _id: "a",
        name: "Lightning Breath",
        system: { activities: { x: { type: "save", damage: { parts: [{ number: 12, denomination }] } } } }
      }
    ]
  });
  assert.deepEqual(corrections(behir())[0].change.at(-1), ["damage.parts.0.denomination", 10]);
  assert.equal(corrections(behir(8)).length, 0, "somebody typed another die");
  const bring = (source, compendiumSource) => {
    const actor = { type: "npc", name: "Behir", _stats: { compendiumSource }, toObject: () => source };
    actor.updateSource = change => (actor.changed = change);
    return [setRight(actor, {}), actor.changed];
  };
  const [items, changed] = bring(behir(), "Compendium.dnd5e.actors24.Actor.x");
  assert.deepEqual(items, ["Lightning Breath"]);
  assert.equal(changed.items[0].system.activities.x.damage.parts[0].denomination, 10);
  assert.deepEqual(bring(behir(), "Compendium.world.mine.Actor.x")[0], [], "a monster of the table's own");
  const tree = { name: "Awakened Tree", items: [{ _id: "s", name: "Slam", system: {} }] };
  tree.items[0].system = { damage: { base: { number: 3, denomination: 6 } }, activities: { y: { type: "attack" } } };
  assert.equal(bring({ ...tree, name: "Awakened Tree" }, "Compendium.dnd5e.actors24.Actor.y")[0].length, 1);
  assert.deepEqual(tree.items[0].system.damage.base, { number: 2, denomination: 8 });
});

test("an import's one effect with every condition of the text gives way to the text", async () => {
  const text =
    "Constitution Saving Throw: DC 12, each creature in a 30-foot Cone. First Failure: The target has the Restrained condition and repeats the save at the end of its next turn if it is still Restrained. Second Failure: The target has the Petrified condition instead of the Restrained condition.";
  const gaze = write("Petrifying Gaze", text, { type: "feat", save: ["con"], damage: null });
  Object.assign(gaze, { type: "save" });
  const lump = {
    id: "lump",
    _id: "lump",
    name: "Petrifying Gaze (Recharge 4-6)",
    statuses: new Set(["petrified", "restrained"])
  };
  gaze.item.effects = Object.assign([lump], { get: id => (id === "lump" ? lump : undefined) });
  gaze.effects = [{ _id: "lump", effect: lump }];
  gaze.applicableEffects = gaze.effects;
  hero.nextSaves = [2];
  await attack(gaze);
  assert.equal(hero.statuses.has("restrained"), true);
  assert.equal(hero.statuses.has("petrified"), false, "that takes a second failure");
});

test("a condition that only comes with Advantage, and a maximum that drops by dice", async () => {
  const { readClauses, unmet } = await import("../scripts/engine/clauses.mjs");
  const covers = readClauses(
    "<p>Melee Attack Roll: +5. Hit: 6 damage. If the target is a Medium or smaller creature and the darkmantle had Advantage on the attack roll, it has the Blinded condition until the end of its next turn.</p>"
  ).hit.find(c => c.statuses.includes("blinded"));
  assert.match(unmet(covers.demand, { size: 2 }), /no Advantage/);
  assert.equal(unmet(covers.demand, { size: 2, advantage: true }), null);

  const drain = write(
    "Energy Drain",
    "Constitution Saving Throw: DC 19, one creature within 120 feet. Failure: The target's Hit Point maximum decreases by 14 ([[/r 4d6]]).",
    { type: "feat", save: ["con"], damage: null }
  );
  Object.assign(drain, { type: "save", effects: [] });
  hero.nextSaves = [2];
  await attack(drain);
  assert.ok(hero.system.attributes.hp.tempmax < 0, "less than before");
});

test("whoever it holds, who passes without a roll, and one of two conditions", async () => {
  const { whomSaid, passesAlways } = await import("../scripts/engine/plans.mjs"),
    { readClauses } = await import("../scripts/engine/clauses.mjs"),
    { readRules } = await import("../scripts/engine/reader.mjs");
  assert.deepEqual(
    whomSaid("Constitution Saving Throw: DC 14, each creature Grappled by the otyugh. Failure: 16 damage."),
    {
      held: true
    }
  );
  assert.equal(
    whomSaid("Charisma Saving Throw: DC 13 , one Humanoid the ghost can see within 5 feet. Failure: …").feet,
    5
  );
  assert.deepEqual(passesAlways("DC 16 (the target succeeds automatically if it is a Construct or an Undead)."), [
    "construct",
    "undead"
  ]);
  assert.deepEqual(passesAlways("within 30 feet (Constructs and Undead succeed automatically)."), [
    "construct",
    "undead"
  ]);
  assert.deepEqual(passesAlways("(the target succeeds automatically if it is Gargantuan)"), ["gargantuan"]);
  assert.deepEqual(passesAlways("Failure: The target is Poisoned."), []);

  const warp =
    "Hit: 26 damage, and the target has the githzerai's choice of (A) the Charmed condition until the start of the githzerai's next turn or (B) the Prone condition, provided the target is a Large or smaller creature.";
  const two = readClauses(`<p>${warp}</p>`).hit;
  assert.deepEqual(
    two.map(c => [c.option, c.statuses.join(), c.until ?? null, c.demand?.maxSize ?? null]),
    [
      ["A", "charmed", "sourceStart", null],
      ["B", "prone", null, two[1].demand.maxSize]
    ]
  );
  assert.ok(two[1].demand.maxSize);

  const grell =
    "Hit: 7 damage. It has the Grappled condition (escape DC 12) from two of ten tentacles. Constitution Saving Throw: DC 11. Failure: The target has the Poisoned condition and repeats the save at the end of each of its turns, ending the effect on itself on a success.";
  assert.deepEqual(readRules(grell).find(r => r.do.repeatSave).if, { not: { effectName: "grappled" } });
});

test("one condition or another, by choice, and what is taken otherwise", async () => {
  const { readClauses, otherwiseDamage } = await import("../scripts/engine/clauses.mjs"),
    { strip } = await import("../scripts/engine/reader.mjs");
  const dust =
    "<p>Hit: 1 Radiant damage, and the target has the Charmed or Poisoned condition (pixie's choice) until the start of the pixie's next turn.</p>";
  assert.deepEqual(
    readClauses(dust).hit.map(c => [c.option, c.statuses.join(), c.until]),
    [
      ["A", "charmed", "sourceStart"],
      ["B", "poisoned", "sourceStart"]
    ]
  );
  const bow = strip(
    "<p>Dexterity Saving Throw: DC 21. Failure: If the creature has 100 Hit Points or fewer, it dies. It otherwise takes 24 ([[/damage 4d8 + 6 type=piercing]]) damage plus 36 ([[/damage 8d8 type=radiant]]) damage.</p>"
  );
  assert.deepEqual(otherwiseDamage(bow), [
    { formula: "4d8 + 6", type: "piercing" },
    { formula: "8d8", type: "radiant" }
  ]);
  assert.deepEqual(otherwiseDamage("Otherwise, the target takes 10 (3d6) Psychic damage."), [
    { formula: "3d6", type: "psychic" }
  ]);
});

test("one of several named effects, each with its own conditions and damage", async () => {
  const { readClauses, choicesOf } = await import("../scripts/engine/clauses.mjs"),
    { strip } = await import("../scripts/engine/reader.mjs"),
    { lasts } = await import("../scripts/engine/lasts.mjs");
  const song =
    "<p>Wisdom Saving Throw: DC 14, each enemy in a 60-foot Emanation originating from the satyr. Failure: The target is subjected to the song's effect:</p><p>Charming. The target has the Charmed condition for 1 minute. While Charmed, the target has the Incapacitated condition.</p><p>Frightening. 10 ([[/damage 2d6 + 3 type=psychic]]) damage, and the target has the Frightened condition for 1 minute.</p>";
  assert.deepEqual(choicesOf(strip(song)), [
    { name: "Charming", damage: null },
    { name: "Frightening", damage: { formula: "2d6 + 3", type: "psychic" } }
  ]);
  const [fail] = readClauses(song).stages;
  assert.deepEqual(
    fail.clauses.map(c => [c.option, c.statuses.join()]),
    [
      ["Charming", "charmed"],
      ["Charming", "incapacitated"],
      ["Frightening", "frightened"]
    ]
  );
  assert.deepEqual(choicesOf("Failure: The target has the Prone condition. Success: Half damage."), []);
  // The tentacles of a grell: the save that repeats is said for the poison, not for the hold.
  const rules = [
    { holder: "effect", when: "turnEnd", if: { not: { effectName: "grappled" } }, do: { repeatSave: {} } }
  ];
  assert.match(lasts({ rules, name: "Poisoned", statuses: ["poisoned"] }), /saves again at the end/);
  assert.doesNotMatch(lasts({ rules, name: "Grappled", statuses: ["grappled"], dc: 12 }), /saves again/);
});

test("a Multiattack has only as many attacks with each weapon as it says", async () => {
  const { fits, payment } = await import("../scripts/engine/economy.mjs");
  const otyugh = [
    [
      { count: 1, items: ["bite"] },
      { count: 2, items: ["tentacle"] }
    ]
  ];
  assert.ok(fits(otyugh, ["tentacle", "bite", "tentacle"]));
  assert.ok(!fits(otyugh, ["bite", "bite"]));
  const { readMultiattack } = await import("../scripts/engine/economy.mjs");
  assert.equal(readMultiattack("The dao makes three Earthen Maul attacks or two Earth Burst attacks.").attacks, 3);
  // "Two attacks, using Scimitar or Pistol in any combination", and a choice between two ways.
  const mixed = [[{ count: 2, items: ["scimitar", "pistol"] }]];
  assert.ok(fits(mixed, ["pistol", "pistol"]));
  assert.ok(!fits(mixed, ["pistol", "pistol", "scimitar"]));
  const either = [[{ count: 1, items: ["a"] }], [{ count: 3, items: ["b"] }]];
  assert.ok(fits(either, ["b", "b"]) && !fits(either, ["a", "b"]));
  // One step may hold what another one needs.
  const shared = [
    [
      { count: 1, items: ["a", "b"] },
      { count: 1, items: ["a"] }
    ]
  ];
  assert.ok(fits(shared, ["a", "b"]));

  const use = id => ({ attack: true, with: { id, name: id, ways: otyugh } }),
    first = payment(use("bite"), { attacks: 3 });
  assert.deepEqual(first.marks, ["action", "attackaction1", "attack1", "by-bite-1"]);
  assert.match(payment(use("bite"), { attacks: 3, spent: first.marks }).refusal, /no attack with bite left/);
  const second = payment(use("tentacle"), { attacks: 3, spent: first.marks });
  assert.deepEqual(second.marks, ["attack2", "by-tentacle-1"]);
});

test("a part of the damage that always counts, after the one with an if", async () => {
  const { versions } = await import("../scripts/engine/versions.mjs");
  const bite =
    "Hit: 7 (damage 1d8 + 3 type=piercing) damage—or 12 (damage 2d8 + 3 type=piercing) damage if the target is Grappled by the mimic—plus 4 (damage 1d8 type=acid) damage.";
  const [instead, always, ...rest] = versions(bite).filter(r => r.when === "hit");
  assert.equal(rest.length, 0);
  assert.deepEqual(instead.do, { replaceDamage: { formula: "2d8 + 3", type: "piercing" } });
  assert.deepEqual(always.do, { addDamage: [{ formula: "1d8", type: "acid" }] });
  assert.deepEqual(always.if, { not: { damageType: ["acid"] } });
  const rats =
    "Hit: 5 (damage 2d4 type=piercing) damage, or 2 (damage 1d4 type=piercing) damage if the swarm is Bloodied.";
  assert.equal(versions(rats).filter(r => r.when === "hit").length, 1);
});
test("errata: a recharge, a type of damage, damage that is missing, and the creature itself", async () => {
  const { corrections, setRight } = await import("../scripts/foundry/errata.mjs");
  const one = (name, item, system, own) => ({ name, system: own, items: [{ _id: "i", name: item, system }] });
  const breath = one("Young Red Dragon", "Fire Breath", {
    uses: { recovery: [{ period: "recharge" }] },
    activities: { a: { type: "save" } }
  });
  assert.deepEqual(
    corrections(breath)[0].change,
    [["uses.recovery.0.formula", "5"]].map(([p, v]) => [`^${p}`, v])
  );
  const crab = types =>
    one("Giant Crab", "Claw", { damage: { base: { types } }, activities: { a: { type: "attack" } } });
  assert.equal(corrections(crab(["slashing"])).length, 1);
  assert.equal(corrections(crab(["fire"])).length, 0, "somebody chose another type");
  const snakes = one("Swarm of Venomous Snakes", "Bites", {
    activities: {
      a: { type: "attack", damage: { parts: [] } },
      b: { type: "attack", damage: { parts: [{ number: 1, denomination: 4 }] } }
    }
  });
  assert.deepEqual(
    corrections(snakes).map(f => [f.id, f.change.at(-1)[0]]),
    [
      ["a", "damage.parts.0"],
      ["b", "damage.parts.1"]
    ]
  );
  const cockatrice = one("Cockatrice", "Petrifying Bite", {
    activities: { a: { type: "attack" }, b: { type: "save" } }
  });
  cockatrice.items[0].effects = [{ name: "Restrained" }, { name: "Petrified", duration: { value: null } }];
  const stone = { type: "npc", _stats: { compendiumSource: "Compendium.dnd5e.x.Actor.y" }, toObject: () => cockatrice };
  stone.updateSource = () => {};
  setRight(stone, {});
  assert.deepEqual(cockatrice.items[0].effects[1].duration, { value: 24, units: "hours" });
  const elk = one("Elk", "Ram", {}, { attributes: { ac: { flat: 11 } } }),
    actor = {
      type: "npc",
      name: "Elk",
      _stats: { compendiumSource: "Compendium.dnd5e.x.Actor.y" },
      toObject: () => elk
    };
  actor.updateSource = change => (actor.changed = change);
  assert.deepEqual(setRight(actor, {}), ["Elk"]);
  assert.equal(actor.changed.system.attributes.ac.flat, 10);
  assert.equal(actor.changed.items, undefined);
});
