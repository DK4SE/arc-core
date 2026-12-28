/** Traits of monsters, read from texts written for these tests. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, newScene, usersAre, FakeRoll, newCombat, posted } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { turnMoment } = await import("../scripts/foundry/turns.mjs");
const { refusals } = await import("../scripts/foundry/legality.mjs");
const { readTraits, slips } = await import("../scripts/engine/traits.mjs");
const { problems } = await import("../scripts/engine/rules.mjs");
const { strip } = await import("../scripts/engine/reader.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, markDead: true, legality: true, npcLegendary: false });
CONFIG.DND5E.conditionTypes = {};

let scene, monster, hero;
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  usersAre(player("me"));
  FakeRoll.next = [];
  posted.length = 0;
  game.user.targets = new Set();
  monster = creature("Beast", { side: -1, scene, type: "npc", hp: 40 });
  hero = creature("Hero", { x: 100, scene, hp: 60 });
});
const trait = (name, text, options = null, owner = monster) => {
  const item = giveItem(owner, name, { system: { description: { value: text } } });
  item.identifier = name.toLowerCase().replace(/\W+/g, "-");
  return options ? fake.activity(item, { Flow, cost: "", ...options }) : item;
};
const strike = (from, to, options = {}) => {
  const item = giveItem(from, "Blade", { type: "weapon", system: { equipped: true, range: {} } }),
    activity = fake.activity(item, { Flow, ...options });
  return new Flow(activity, { usage: { arc: { targets: [to.uuid] } } }).run();
};
const hpOf = actor => actor.system.attributes.hp;

test("the engine knows every word the trait reader writes", () => {
  const acts = [{ id: "a", type: "save", cost: "" }];
  const texts = [
    "The beast regains 15 Hit Points at the start of each of its turns. If the beast takes Acid or Fire damage, this trait doesn't function on the beast's next turn. The beast dies only if it starts its turn with 0 Hit Points and doesn't regenerate.",
    "Any creature that starts its turn in a 10-foot Emanation originating from the beast is affected.",
    "At the end of each of the beast's turns, each creature in a 5-foot Emanation takes 5 (1d10) Fire damage.",
    "A creature that hits the beast with a melee attack roll takes 4 (1d8) Acid damage.",
    "Whenever the beast is subjected to Fire damage, it regains a number of Hit Points equal to the Fire damage dealt.",
    "The beast explodes when it dies. Each creature in a 5-foot Emanation is burnt.",
    "The swarm can't regain Hit Points or gain Temporary Hit Points.",
    "Attack rolls against the beast are made with Disadvantage unless the beast has the Incapacitated condition.",
    "While Bloodied, the beast has Advantage on attack rolls and saving throws."
  ];
  for (const text of texts) {
    const rules = readTraits(text, acts, "x");
    assert.ok(rules.length, text);
    assert.deepEqual(rules.flatMap(problems), [], text);
  }
  assert.deepEqual(readTraits("The beast can breathe air and water."), []);
  assert.equal(slips("The beast doesn't provoke an Opportunity Attack when it flies out of an enemy's reach."), "fly");
  assert.equal(
    slips("The beast doesn't provoke an Opportunity Attack when it moves out of an enemy's reach."),
    "always"
  );
  assert.equal(
    strip("a 5-foot @variantrule[Emanation [Area of Effect]|XPHB|Emanation] originates"),
    "a 5-foot Emanation originates"
  );
});

test("Regeneration works, stops after fire, and keeps its owner from dying", async () => {
  trait(
    "Regeneration",
    "The beast regains 15 Hit Points at the start of each of its turns. If the beast takes Acid or Fire damage, this trait doesn't function on the beast's next turn. The beast dies only if it starts its turn with 0 Hit Points and doesn't regenerate."
  );
  hpOf(monster).value = 1;
  await strike(hero, monster, { damage: "2d8" });
  assert.equal(hpOf(monster).value, 0);
  assert.equal(monster.statuses.has("dead"), false);
  await turnMoment(monster, "turnStart");
  assert.equal(hpOf(monster).value, 15);
  hpOf(monster).value = 1;
  await strike(hero, monster, { damage: "2d8", damageType: "fire" });
  assert.equal(hpOf(monster).value, 0);
  await turnMoment(monster, "turnStart");
  assert.equal(hpOf(monster).value, 0);
  assert.equal(monster.statuses.has("dead"), true);
});

test("a fiery aura burns whoever is near, and thorns hurt whoever strikes", async () => {
  const far = creature("Far", { x: 900, scene, hp: 60 });
  trait(
    "Fire Aura",
    "At the end of each of the beast's turns, each creature in a 5-foot Emanation originating from the beast takes 5 (1d10) Fire damage.",
    { type: "damage", damage: "1d10", damageType: "fire" }
  );
  await turnMoment(monster, "turnEnd");
  assert.ok(hpOf(hero).value < 60);
  assert.equal(hpOf(far).value, 60);
  const before = hpOf(hero).value;
  trait("Barbs", "A creature that hits the beast with a melee attack roll takes 4 (1d8) Piercing damage.");
  await strike(hero, monster);
  assert.ok(hpOf(hero).value < before);
});

test("a stench that spares for a day whoever resisted it", async () => {
  const stench = trait(
    "Stench",
    "Constitution Saving Throw: DC 13, any creature that starts its turn in a 5-foot Emanation originating from the beast. Failure: The target has the Poisoned condition until the start of its next turn. Success: The target is immune to this beast's Stench for 24 hours.",
    { type: "save", damage: null }
  );
  hero.nextSaves = [18, 2];
  await turnMoment(hero, "turnStart");
  assert.equal(stench.used, 1);
  await turnMoment(hero, "turnStart");
  assert.equal(stench.used, 1);
  assert.equal(hero.statuses.has("poisoned"), false);
});

test("fire that heals, and a burst at the end", async () => {
  hpOf(monster).value = 10;
  trait(
    "Fire Absorption",
    "Whenever the beast is subjected to Fire damage, it regains a number of Hit Points equal to the Fire damage dealt."
  );
  await strike(hero, monster, { damageType: "fire" });
  assert.ok(hpOf(monster).value > 10);
  trait(
    "Death Burst",
    "The beast explodes when it dies. Dexterity Saving Throw: DC 12, each creature in a 5-foot Emanation originating from the beast.",
    { type: "save", damage: "2d6", cost: "special" }
  );
  hpOf(monster).value = 1;
  const before = hpOf(hero).value;
  await strike(hero, monster);
  assert.equal(monster.statuses.has("dead"), true);
  assert.ok(hpOf(hero).value < before);
});

test("an order that protects its allies, and an action that waits for the next turn", async () => {
  const friend = creature("Friend", { side: -1, x: 200, scene, type: "npc" });
  game.combat.id = "c1";
  game.combat.round = 1;
  game.combat.turn = 1;
  game.combat.turns = [{ actor: monster }, { actor: hero }];
  game.combat.combatants = game.combat.turns;
  const order = trait(
    "Royal Order",
    "Each of the beast's allies within 60 feet of it can't be Charmed or Frightened until the end of its next turn. The beast can't take this action again until the start of its next turn.",
    { type: "utility", damage: null, cost: "legendary" }
  );
  assert.equal(refusals(order).length, 0);
  await new Flow(order, { usage: { arc: { targets: [monster.uuid] } } }).run();
  assert.equal(friend.effects.length, 1);
  assert.ok(refusals(order).some(r => r.includes("not again")));
  game.combat.round = 2;
  game.combat.turn = 0;
  assert.equal(refusals(order).filter(r => r.includes("not again")).length, 0);
  const scare = trait(
    "Scare",
    "Wisdom Saving Throw: DC 12. Failure: The target has the Frightened condition.",
    {
      type: "save",
      damage: null
    },
    hero
  );
  friend.nextSaves = [1];
  await new Flow(scare, { usage: { arc: { targets: [friend.uuid] } } }).run();
  assert.equal(friend.statuses.has("frightened"), false);
});
