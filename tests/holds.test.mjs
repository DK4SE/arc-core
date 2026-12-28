/** Swallowed, held and let go: what hurts on somebody else's turn, and what ends a hold. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, giveItem, newScene, newCombat, player, usersAre, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { readClauses } = await import("../scripts/engine/clauses.mjs");
const { readRules } = await import("../scripts/engine/reader.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { giveEffect } = await import("../scripts/foundry/effects.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");
const { turnMoment } = await import("../scripts/foundry/turns.mjs");
const { holdsOf, losesGrip, tornAway } = await import("../scripts/foundry/grips.mjs");
const { setOff } = await import("../scripts/foundry/basic-actions.mjs");
const { heldBy } = await import("../scripts/foundry/traits.mjs");
const { strayEffect } = await import("../scripts/foundry/facts.mjs");
registerAll(book);
CONFIG.DND5E.conditionTypes ??= {};
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false });

let worm, foe, scene;
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  usersAre(player("me"));
  FakeRoll.next = [];
  worm = creature("Worm", { scene, hp: 200, type: "npc", side: -1 });
  foe = creature("Foe", { x: 100, scene, hp: 100 });
});
const hold = (statuses, more = {}) =>
  giveEffect(
    foe,
    { name: statuses.join(), status: statuses, ...more },
    { identifier: "bite", name: "Bite", item: giveItem(worm, "bite", {}), actor: worm, rule: { do: {} }, ctx: {} },
    new Log()
  );

const SWALLOW =
  "<p><em>Failure:</em> The target is swallowed by the worm, and the Grappled condition ends. A swallowed creature has the Blinded and Restrained conditions, and takes 17 (5d6 type=acid) damage at the start of each of the worm's turns. If the worm takes 30 damage or more on a single turn from a creature inside it, the worm must succeed on a DC 21 Constitution saving throw or regurgitate the creature, which has the Prone condition. If the worm dies, a swallowed creature is no longer Restrained.</p>";
const failed = text =>
  readClauses(`Strength Saving Throw: DC 19 «abc», one creature. ${text}`).stages.flatMap(s => s.clauses);

test("a stomach: hurt on the worm's turns, no longer grappled, and not Prone until it is spat out", () => {
  const found = failed(SWALLOW),
    marks = Object.assign({}, ...found.map(c => c.marks));
  assert.deepEqual(marks.ongoing, { formula: "5d6", type: "acid", when: "start", theirs: true });
  assert.equal(marks.freed, true);
  assert.deepEqual(found.flatMap(c => c.statuses).sort(), ["blinded", "restrained"]);
});
test("its own turn stays its own, and two kinds of damage are both read", () => {
  const [own] = failed("Failure: The target takes 7 (2d6 type=fire) damage at the start of each of its turns.");
  assert.deepEqual(own.marks.ongoing, { formula: "2d6", type: "fire", when: "start" });
  const both = failed(
    "Failure: A swallowed creature has the Restrained condition and takes (3d6 type=acid) plus (3d6 type=fire) damage at the start of each of the remorhaz's turns."
  );
  assert.deepEqual(both[0].marks.ongoing.more, { formula: "3d6", type: "fire" });
});
test("the damage comes on the turn of the one that swallowed it, and on no other", async () => {
  await hold(["restrained"], {
    rules: [
      {
        when: "otherTurnStart",
        holder: "effect",
        if: { otherIsOrigin: true },
        do: { damageSelf: { formula: "5", type: "acid" } }
      }
    ]
  });
  await turnMoment(foe, "turnStart");
  assert.equal(foe.system.attributes.hp.value, 100);
  const other = creature("Other", { x: 200, scene });
  await turnMoment(other, "turnStart");
  assert.equal(foe.system.attributes.hp.value, 100);
  await turnMoment(worm, "turnStart");
  assert.equal(foe.system.attributes.hp.value, 95);
});
test("a grapple ends when the grappler is Incapacitated; a stomach only when it is dead", async () => {
  await hold(["grappled"]);
  await hold(["coverTotal", "restrained"]);
  assert.equal(holdsOf(worm).length, 2);
  await losesGrip(worm, { statuses: new Set(["prone"]) });
  assert.equal(foe.effects.length, 2);
  await losesGrip(worm, { statuses: new Set(["stunned"]) });
  assert.deepEqual(
    foe.effects.map(e => e.name),
    ["coverTotal,restrained"]
  );
  worm.statuses.add("dead");
  await losesGrip(worm, { statuses: new Set(["dead"]) });
  assert.equal(foe.effects.length, 0);
});
test("pushed out of reach, the grapple is over; inside it, it is not", async () => {
  await hold(["grappled"]);
  await tornAway(foe.token);
  assert.equal(foe.effects.length, 1);
  foe.token.x = 600;
  await tornAway(foe.token);
  assert.equal(foe.effects.length, 0);
});
test("an activity that asks for an effect nobody holds gets the one the item has left", () => {
  const net = { id: "own", statuses: new Set(["restrained"]) },
    item = { type: "consumable", effects: [net], system: {} },
    save = { type: "save", effects: [{ _id: "gone" }] };
  item.system.activities = [save];
  assert.equal(strayEffect(item, save), net);
  assert.deepEqual(heldBy(item, save), [net]);
  // Two that nobody asks for: nobody knows which.
  item.effects.push({ id: "second" });
  assert.equal(strayEffect(item, save), null);
});
test("a potion gives the lasting effect it holds, a book that is read does not", () => {
  const lasting = { id: "bless", duration: { value: 3600 } },
    drink = { type: "heal", effects: [] },
    potion = { type: "consumable", effects: [lasting], system: { activities: [drink] } };
  assert.equal(strayEffect(potion, drink), lasting);
  lasting.duration.value = null;
  assert.equal(strayEffect(potion, drink), null);
});
test("the way out of a net is a check of its own", () => {
  const { stages } = readClauses(
    "The target must succeed on a Dexterity saving throw (DC 8 plus your modifier) or have the Restrained condition until it escapes. To escape, the target must take an action to make a [[/skill ath 10]] check."
  );
  assert.equal(stages[0].clauses[0].escape, 10);
});

/* A round later */

test("inside a worm it hurts once a turn, and in its claws not at all", async () => {
  const belly = { when: "turnStart", holder: "item", do: { use: { id: "acid", who: "held", belly: true } } },
    item = giveItem(worm, "swallow", { type: "feat", flags: { "arc-core": { rules: [belly] } } }),
    acid = fake.activity(item, { type: "damage", damage: "10", damageType: "acid", Flow });
  acid.id = "acid";
  const by = (from, spec) =>
    giveEffect(
      foe,
      spec,
      { identifier: "x", name: "x", item: from, actor: worm, rule: { do: {} }, ctx: {} },
      new Log()
    );
  const lost = async () => {
    const before = foe.system.attributes.hp.value;
    await turnMoment(worm, "turnStart");
    return before - foe.system.attributes.hp.value;
  };
  await by(giveItem(worm, "constrict", {}), { name: "Held", status: ["grappled", "restrained"] });
  assert.equal(await lost(), 0, "only grappled");
  await by(item, { name: "Spat out", status: ["prone"] });
  assert.equal(await lost(), 0, "spat out");
  await by(item, { name: "Swallowed", status: ["blinded", "restrained"] });
  assert.equal(await lost(), 10, "swallowed");
  const hurts = { when: "otherTurnStart", holder: "effect", if: { otherIsOrigin: true } };
  await by(item, { name: "Acid", rules: [{ ...hurts, do: { damageSelf: { formula: "7", type: "acid" } } }] });
  assert.equal(await lost(), 7, "its own effect does it, so the item does not");
});
test("two effects of one breath are saved against once, and end together", async () => {
  const item = giveItem(worm, "breath", { type: "feat" }),
    c = { identifier: "breath", name: "Breath", item, actor: worm, rule: { do: {} }, ctx: {} };
  for (const name of ["Weakened", "Less damage"])
    await giveEffect(foe, { name, source: name, repeat: "turnEnd" }, c, new Log(), { dc: 15, ability: "str" });
  foe.nextSaves = [1, 1];
  await turnMoment(foe, "turnEnd");
  assert.equal(foe.saves.length, 1);
  assert.equal(foe.effects.length, 2);
  foe.nextSaves = [30, 1];
  await turnMoment(foe, "turnEnd");
  assert.equal(foe.saves.length, 2);
  assert.equal(foe.effects.length, 0);
});
test("how long: a song, a bite that festers for days, three roars in one text", () => {
  const [song] = failed(
    "Failure: The target has the Charmed condition until the song ends and repeats the save at the end of each of its turns."
  );
  assert.deepEqual([song.endless, song.seconds], [true, undefined]);
  const [dog] = failed(
    "Failure: The target has the Poisoned condition. While Poisoned, it repeats the save every 24 hours that elapse, ending the effect on itself on a success."
  );
  assert.deepEqual([dog.endless, dog.seconds], [true, undefined]);
  const [again] = readRules(
    "First Roar. Wisdom Saving Throw: DC 16. Failure: The target has the Frightened condition for 1 minute. Second Roar. Wisdom Saving Throw: DC 16. Failure: The target has the Paralyzed condition, and it repeats the save at the end of each of its turns, ending the effect on itself on a success. Third Roar. Constitution Saving Throw: DC 16. Failure: The target has the Prone condition."
  );
  assert.deepEqual(again.if, { any: [{ effectName: "paralyzed" }] });
  const [pipes] = readRules(
    "A creature that fails the save repeats it at the end of each of its turns, ending the effect on itself on a success."
  );
  assert.deepEqual([pipes.when, pipes.if], ["turnEnd", undefined]);
});

test("a roc drops what it carries, only if it wants to, and only if it carries somebody", async () => {
  const swoop = giveItem(worm, "swoop", { type: "feat", name: "Swoop" }),
    trip = { kind: "move", half: true, mode: "fly", safe: true, then: "drops that creature" };
  worm.system.attributes.movement = { fly: 120, walk: 20, units: "ft" };
  await hold(["grappled"]);
  const answers = wants => {
    const me = player("me", { wants });
    worm.owner = me;
    worm.testUserPermission = u => u === me;
    usersAre(me);
  };
  answers(/nothing at all/);
  await setOff(worm.token, swoop, trip);
  assert.equal(foe.effects.length, 1, "it holds on");
  answers(/drop/i);
  await setOff(worm.token, swoop, trip);
  assert.equal(foe.effects.length, 0);
});
test("the curse that costs an action: a save each turn, or it Dodges until its next turn", async () => {
  const curse = giveItem(worm, "bestow-curse", { type: "spell" });
  const save = fake.activity(curse, { name: "Curse Actions", type: "save", save: ["wis"], dc: 14, Flow });
  await giveEffect(
    foe,
    { name: "Cursed Actions", source: "bestow-curse", rules: book.get("bestow-curse") },
    {
      identifier: "bestow-curse",
      name: "Bestow Curse",
      item: curse,
      activity: save,
      actor: worm,
      rule: { do: {} },
      ctx: {}
    },
    new Log()
  );
  const dodging = () => foe.effects.some(e => e.statuses.has("dodging"));
  foe.nextSaves = [30];
  await turnMoment(foe, "turnStart");
  assert.equal(dodging(), false);
  foe.nextSaves = [1];
  await turnMoment(foe, "turnStart");
  assert.equal(dodging(), true);
});
test("grafted to a body, or swallowed by a grave: held, and nothing is left to do by hand", () => {
  const read = text => readClauses(`Strength Saving Throw: DC 17, one creature. Failure: ${text}`).stages[0];
  const grafted = read(
      "The target is pulled into the hulk's space and becomes grafted to its body. While grafted, the target has the Restrained condition."
    ),
    buried = read(
      "The target is teleported inside the revenant's space and swallowed. A swallowed creature has the Blinded and Restrained conditions."
    );
  assert.deepEqual([grafted.clauses[0].statuses, grafted.unread], [["restrained"], []]);
  assert.deepEqual([buried.clauses[0].statuses, buried.unread], [["blinded", "restrained"], []]);
});

test("a frog keeps what it swallowed until the end of its next turn, then spits it out hurt", async () => {
  const text =
      "The frog swallows a Small or smaller target it is grappling. While swallowed, the target has the Blinded and Restrained conditions. At the end of the frog's next turn, the swallowed target takes 5 (2d4) Acid damage. If that damage doesn't kill it, the frog disgorges it, causing it to exit Prone.",
    item = giveItem(worm, "swallow", { system: { description: { value: text } } });
  fake.activity(item, { type: "damage", damage: "2d4", damageType: "acid", Flow });
  await giveEffect(
    foe,
    { name: "Swallowed", status: ["blinded", "restrained", "coverTotal"] },
    { identifier: "swallow", name: "Swallow", item, actor: worm, rule: { do: {} }, ctx: {} },
    new Log()
  );
  foe.effects[0].start = { round: 2, turn: 0 };
  // As in Foundry: at the end of a turn the tracker already stands on the next one.
  Object.assign(game.combat, { round: 2, turn: 1, combatant: { actor: foe }, previous: { round: 2, turn: 0 } });
  await turnMoment(worm, "turnEnd");
  assert.equal(foe.system.attributes.hp.value, 100);
  Object.assign(game.combat, { round: 3, previous: { round: 3, turn: 0 } });
  await turnMoment(worm, "turnEnd");
  assert.equal(foe.system.attributes.hp.value, 94);
  assert.deepEqual([...foe.statuses], ["prone"]);
});

test("who gets out of the corpse falls Prone, not the dead monster", async () => {
  const item = giveItem(worm, "swallow", { system: { description: { value: SWALLOW } } }),
    out = fake.activity(item, { type: "utility", name: "Escape from Corpse", Flow });
  out.range = { units: "self" };
  out.effects = [];
  const go = targets => {
    game.user.targets = new Set(targets.map(a => ({ document: a.token })));
    return new Flow(out, { usage: { arc: {} } }).run();
  };
  await go([]);
  assert.match(
    fake.posted
      .at(-1)
      .lines.map(l => l.text)
      .join(),
    /Target the creature that gets out/
  );
  await go([foe]);
  assert.equal(worm.statuses.size, 0);
});
