/** More of what a monster's text says, one test for each kind of sentence. The texts are written for these tests. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, newScene, usersAre, FakeRoll, newCombat, posted } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { planOf } = await import("../scripts/foundry/plans.mjs");
const { tripOf } = await import("../scripts/foundry/basic-actions.mjs");
const { blink } = await import("../scripts/foundry/blink.mjs");
const { turnMoment } = await import("../scripts/foundry/turns.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");
const { markUsed, reactionReady, canStrikeBack, payStrikeBack } = await import("../scripts/foundry/authority.mjs");
const { travel } = await import("../scripts/engine/plans.mjs");
const { readClauses } = await import("../scripts/engine/clauses.mjs");
const { rulesFor } = await import("../scripts/foundry/candidates.mjs");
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
  game.user.targets = new Set();
  monster = creature("Fiend", { side: -1, scene, type: "npc", hp: 60 });
  hero = creature("Hero", { x: 100, scene, hp: 60 });
});
const write = (name, text, { type = "feat", activity = {} } = {}) => {
  const item = giveItem(monster, name, { type, system: { equipped: true, description: { value: text } } });
  item.identifier = name.toLowerCase().replace(/\W+/g, "-");
  return fake.activity(item, { Flow, ...activity });
};
const use = (activity, targets = [hero]) =>
  new Flow(activity, { usage: { arc: { targets: targets.map(t => t.uuid) } } }).run();
const hp = actor => actor.system.attributes.hp.value;
const names = actor => actor.effects.map(e => e.name);

test("a wound bleeds at the start of the turn, and healing by a spell closes it", async () => {
  const tail = write(
    "Barbed Tail",
    "<p>Dexterity Saving Throw: DC 13, one creature. Failure: 7 Necrotic damage, and the target receives a wound. While wounded, the target loses 5 (1d10) Hit Points at the start of each of its turns. The wound closes after 1 minute.</p>",
    { activity: { type: "save", damage: "1d8" } }
  );
  hero.nextSaves = [1];
  await use(tail);
  assert.equal(names(hero).length, 1);
  assert.equal(hero.effects[0].duration.value, 60);
  const before = hp(hero);
  await turnMoment(hero, "turnStart");
  assert.equal(hp(hero), before - 6);
  const spell = giveItem(hero, "cure-wounds", { type: "spell", system: { level: 1 } });
  await use(fake.activity(spell, { Flow, type: "heal", damage: "1d8" }), [hero]);
  assert.deepEqual(names(hero), []);
});

test("a wound ignores Resistance, and can bring a creature down", async () => {
  hero.system.attributes.hp.value = 4;
  await use(
    write("Bleed", "Hit: 1 damage. The target loses 5 (1d10) Hit Points at the start of each of its turns.", {
      type: "weapon",
      activity: { damage: "1" }
    })
  );
  await turnMoment(hero, "turnStart");
  assert.equal(hp(hero), 0);
  assert.ok(hero.statuses.has("unconscious"));
});

const BOW =
  "Dexterity Saving Throw: DC 15, one creature. Failure: If the creature has 50 Hit Points or fewer, it dies. It otherwise takes 9 (2d8) Force damage.";
test("'if it has 50 Hit Points or fewer, it dies' goes by what it had before the damage", async () => {
  const bow = write("Bow", BOW, { activity: { type: "save", damage: "2d8" } });
  // 60 before, 50 after: it lives.
  hero.nextSaves = [1];
  await use(bow);
  assert.equal(hp(hero), 50);
  assert.ok(!hero.statuses.has("dead"));
  hero.nextSaves = [1];
  await use(bow);
  assert.equal(hp(hero), 0);
  assert.ok(hero.statuses.has("dead"));
});
test("a success against it changes nothing", async () => {
  const bow = write("Bow", BOW, { activity: { type: "save", damage: "2d8" } });
  hero.system.attributes.hp.value = 20;
  hero.nextSaves = [30];
  bow.damage.onSave = "none";
  await use(bow);
  assert.equal(hp(hero), 20);
});

test("who is reduced to 0 by it dies at once, whether the save was made or not", async () => {
  const ray = write(
    "Ray",
    "Constitution Saving Throw: DC 15, one creature. Failure: 9 (2d8) Necrotic damage. Success: Half damage. Failure or Success: The target dies if the ray reduces it to 0 Hit Points.",
    { activity: { type: "save", damage: "2d8" } }
  );
  hero.system.attributes.hp.value = 5;
  hero.nextSaves = [30];
  await use(ray);
  assert.ok(hero.statuses.has("dead"));
});

test("a drained Strength adds up, and kills at 0", async () => {
  const swipe = write(
    "Drain",
    "Hit: 5 (1d6 + 2) Necrotic damage, and the target's Strength score decreases by 1d4. The target dies if this reduces that score to 0.",
    { type: "weapon", activity: { damage: "1" } }
  );
  hero.system.abilities.str.value = 5;
  await use(swipe);
  assert.deepEqual(names(hero), ["STR -3"]);
  assert.ok(!hero.statuses.has("dead"));
  hero.system.abilities.str.value = 2;
  await use(swipe);
  assert.equal(hero.effects.length, 2, "each one counts");
  assert.ok(hero.statuses.has("dead"));
});

test("acid eats armor that is not magical, and nothing else", async () => {
  const pod = write(
    "Pseudopod",
    "Hit: 9 Acid damage. Nonmagical armor worn by the target takes a −1 penalty to the AC it offers. The armor is destroyed if the penalty reduces its AC to 10.",
    { type: "weapon", activity: { damage: "1" } }
  );
  await use(pod);
  assert.deepEqual(names(hero), [], "no armor");
  const mail = giveItem(hero, "Leather", {
    type: "equipment",
    system: { equipped: true, type: { value: "light" }, armor: { value: 12 }, properties: new Set() }
  });
  await use(pod);
  await use(pod);
  assert.deepEqual(names(hero), ["Leather: AC -1", "Leather: AC -1"]);
  assert.ok(posted.at(-1).lines.some(l => /destroyed/.test(l.text)));
  mail.system.properties.add("mgc");
  await use(pod);
  assert.equal(hero.effects.length, 2);
});

test("an order gives Advantage to whoever it is aimed at, a hit never does", async () => {
  const text =
    "The giant or one creature of its choice gains 10 (1d20) Temporary Hit Points and has Advantage on attack rolls until the start of the giant's next turn.";
  const cry = write("Battle Shout", text, { activity: { type: "utility", damage: null } });
  cry.target = { affects: { type: "creature" } };
  await use(cry);
  assert.deepEqual(names(hero), ["Advantage on attacks"]);
  assert.deepEqual(
    readClauses(`Hit: 5 damage. ${text}`).hit.filter(c => c.marks?.favoured),
    []
  );
});

test("an action or a Bonus Action, not both", () => {
  const { stages } = readClauses(
    "Constitution Saving Throw: DC 15. Failure: Until the end of its next turn, the target can't take Reactions, its Speed is halved, and it can take either an action or a Bonus Action on its turn, not both."
  );
  assert.deepEqual(stages[0].clauses[0].marks, { halved: true, noReactions: true, oneAction: true });
});

test("a pull toward the monster", () => {
  const { hit } = readClauses(
    "The spider pulls one creature within 30 feet of itself up to 25 feet straight toward itself."
  );
  assert.equal(hit[0].marks.push, -25);
});

test("what is attached hurts at the monster's turn, while it is near", async () => {
  const beak = write(
    "Beak",
    "Hit: 4 damage, and the monster attaches to the target. While attached, the target takes 5 (2d4) Necrotic damage at the start of each of the fly's turns.",
    { type: "weapon", activity: { damage: "1" } }
  );
  const drain = fake.activity(beak.item, { Flow, type: "damage", damage: "2d4" });
  await use(beak);
  const [rule] = rulesFor(beak.item).rules,
    hp = () => hero.system.attributes.hp.value;
  assert.deepEqual([rule.when, rule.do.use.id, rule.do.use.around], ["turnStart", drain.id, 5]);
  // The effect on its victim does it. Using the item as well would hurt twice.
  const before = hp();
  await turnMoment(monster, "turnStart");
  assert.deepEqual([drain.used, hp()], [0, before - 6]);
});

test("where a use takes its owner", () => {
  const safe = "without provoking Opportunity Attacks";
  assert.deepEqual(travel("The dragon moves up to half its Speed, and it makes one Rend attack."), {
    kind: "move",
    half: true,
    mode: "walk",
    safe: false,
    then: null
  });
  assert.equal(travel(`The cat moves up to its Speed ${safe}. At the end, it can take the Hide action.`).safe, true);
  assert.deepEqual(travel("The dog teleports up to 40 feet to an unoccupied space it can see."), {
    kind: "teleport",
    feet: 40
  });
  assert.deepEqual(travel("The frog jumps up to 30 feet by spending 10 feet of movement."), {
    kind: "leap",
    feet: 30,
    cost: 10
  });
  assert.equal(travel("The target moves up to its Speed away from it."), null);
  assert.equal(travel("It fails if the target teleports up to 30 feet."), null);
  assert.equal(travel("The spider teleports from the Material Plane to the Ethereal Plane."), null);
});

test("a use that is another item, by name or by a link with dots in it", () => {
  const bite = write("Bite", "", { type: "weapon" }).item,
    plan = (name, text) => planOf(write(name, text, { activity: { type: "utility", damage: null } }).item);
  bite.id = "mmBite0000000000";
  const made = p => p?.ways.map(w => w.map(s => s.items.map(i => i.name)));
  assert.deepEqual(
    made(plan("Rampage", "It moves up to half its Speed, and it makes one [[/item .mmBite0000000000]] attack.")),
    [[["Bite"]]]
  );
  assert.deepEqual(
    made(plan("Snap", "Trigger: Something. Response: The rust monster uses [[/item .mmBite0000000000]].")),
    [[["Bite"]]]
  );
  assert.equal(plan("Swallow", "While swallowing the target, the frog can't use Bite."), null);
  assert.equal(plan("Vanish", "This ends after the wisp makes an attack roll or uses Bite."), null);
});
test("a legendary action that casts a spell casts that spell", () => {
  giveItem(monster, "Spellcasting").system.activities = [{ id: "x", type: "cast" }];
  const fear = giveItem(monster, "Fear", { type: "spell" });
  fear.system.activities = [{ id: "y", type: "save" }];
  const { item } = write("Dread", "The dragon uses Spellcasting to cast @UUID[Compendium.x.Item.y]{Fear}.", {
    activity: { type: "utility", damage: null }
  });
  assert.deepEqual(
    planOf(item).ways[0].map(s => s.items),
    [[fear]]
  );
});

test("a teleport asks for the place, and Undo brings it back", async () => {
  const asked = [],
    { token } = monster;
  token.object = {
    planMovement: async options => (asked.push(options), { id: "p" })
  };
  token.isOwner = true;
  token.startMovement = async () => (Object.assign(token, { x: 500 }), true);
  const log = new Log();
  assert.equal(await blink(token, 60, log), true);
  assert.deepEqual([asked[0].maxDistance, asked[0].allowedActions], [12 * canvas.scene.grid.distance, ["blink"]]);
  assert.deepEqual([log.journal[0].op, log.journal[0].x], ["move", 0]);
  token.object.planMovement = async () => null;
  assert.equal(await blink(token, 60, log), false);
  assert.match(log.lines.at(-1).text, /does not teleport/);
});
test("a character's teleport is known by its first sentence", () => {
  const step = giveItem(hero, "Jaunt", {
    system: {
      description: { value: "<p>As a Bonus Action, you magically teleport up to 30 feet to a space you can see.</p>" }
    }
  });
  assert.deepEqual(tripOf({ actor: hero, item: step }), { kind: "teleport", feet: 30 });
  step.system.description.value = "<p>While raging you are fast. You teleport up to 30 feet later.</p>";
  assert.equal(tripOf({ actor: hero, item: step }), null);
});

test("Reactive: one Reaction on every turn", async () => {
  const mind = giveItem(monster, "Reactive", {
    system: { description: { value: "The marilith can take one Reaction on every turn of combat." } }
  });
  await markUsed(monster, "reaction");
  assert.equal(reactionReady(monster), false, "not twice in one turn");
  game.combat.turn = 1;
  assert.equal(reactionReady(monster), true);
  mind.system.description.value = "";
  assert.equal(reactionReady(monster), false);
});
test("a hydra strikes back once for each head", async () => {
  giveItem(monster, "Multiple Heads", { system: { description: { value: "The hydra has three heads." } } });
  giveItem(monster, "Reactive Heads", {
    system: {
      description: {
        value:
          "For each head the hydra has beyond one, it gets an extra Reaction that can be used only for Opportunity Attacks."
      }
    }
  });
  for (let n = 0; n < 2; n++) await payStrikeBack(monster);
  assert.equal(reactionReady(monster), true, "its own Reaction is still there");
  await payStrikeBack(monster);
  assert.equal(canStrikeBack(monster), false);
});

test("a success halves the damage only when the text says so", async () => {
  const { onSaveOf } = await import("../scripts/foundry/traits.mjs");
  const says = (text, onSave = "half") => {
    const save = write("Text", text, { activity: { type: "save", damage: "2d8" } });
    save.damage.onSave = onSave;
    return onSaveOf(save);
  };
  // What dnd5e's own Holy Water and Caltrops get wrong.
  assert.equal(says("The target must succeed on a Dexterity saving throw (DC 8) or take 2d8 Radiant damage."), "none");
  assert.equal(
    says("Dexterity Saving Throw: DC 15. Failure: 9 (2d8) Fire damage. Failure or Success: It waits."),
    "none"
  );
  assert.equal(says("On a failed save, a creature takes 2d8 damage or half as much on a successful one."), "half");
  assert.equal(says("Dexterity Saving Throw: DC 15. Failure: 9 Fire damage. Success: Half damage."), "half");
  assert.equal(
    says("Dexterity Saving Throw: DC 12. Failure: 9 Acid damage. Success: Half damage, and it moves.", "none"),
    "half"
  );
  assert.equal(says("Fire everywhere."), "half", "nothing said: dnd5e's data stay");
});
test("a use that only goes somewhere gets its movement once: Rampage, and not Trampling Charge", async () => {
  const { readTraits } = await import("../scripts/engine/traits.mjs");
  const strides = (text, type) => readTraits(text, [{ id: "a", type, cost: "bonus" }]).filter(r => r.do?.stride).length;
  const rampage =
    "Immediately after dealing damage, the hyena moves up to half its Speed, and it makes one Bite attack.";
  assert.equal(strides(rampage, "utility"), 0, "basic-actions.mjs carries it out");
  assert.equal(strides("The centaur moves up to its Speed without provoking Opportunity Attacks.", "save"), 1);
});
test("whom a saving throw is for: at 0 Hit Points, in its grip, or anybody", async () => {
  const { onlyFor } = await import("../scripts/engine/plans.mjs");
  const save = who => `Constitution Saving Throw: DC 10, ${who}. Failure: The target dies.`;
  assert.deepEqual(onlyFor(save("one living creature within 5 feet that has 0 Hit Points")), { down: true });
  assert.deepEqual(onlyFor(save("one creature Grappled by the chuul")), { statuses: ["grappled"] });
  assert.deepEqual(onlyFor(save("one creature that is Charmed or Grappled")), { statuses: ["charmed", "grappled"] });
  assert.deepEqual(onlyFor(save("one creature that is willing or that has the Grappled or Restrained condition")), {
    statuses: ["grappled", "restrained"],
    willing: true
  });
  assert.equal(onlyFor(save("each creature in a 30-foot Cone")), null);
  assert.equal(onlyFor("Hit: 5 damage, and the target is Grappled by the crab."), null);
});
