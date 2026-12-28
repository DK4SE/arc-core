/** Monsters that pass through things, ground that is hard to cross, and items of the Dungeon Master's Guide. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, giveItem, newScene, newCombat, player, usersAre, posted, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { doubleHitDie, dying } = await import("../scripts/foundry/hazards.mjs");
const { plan, movementOf, grant } = await import("../scripts/foundry/walk.mjs");
const { check } = await import("../scripts/engine/conditions.mjs");
const { standing } = await import("../scripts/foundry/auras.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false, moveLimit: true, deathSaves: true });
CONFIG.DND5E.conditionTypes = {};

let scene, hero, foe;
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  usersAre(player("me"));
  FakeRoll.next = [];
  posted.length = 0;
  hero = creature("Hero", { scene, hp: 40 });
  foe = creature("Foe", { side: -1, x: 100, scene, type: "npc", hp: 40 });
});
const wear = (id, more = {}) =>
  giveItem(hero, id, { type: "equipment", system: { equipped: true, attuned: true, ...more } });
const rules = (actor, args, when) => standing(actor, args, when).map(c => c.rule.do);

test("a Shield of Missile Attraction resists arrows, not swords", () => {
  const [rule] = book.get("shield-of-missile-attraction");
  assert.deepEqual(rule.if, { attack: true, weapon: true, ranged: true });
  assert.ok(rule.do.resist.includes("piercing"));
});
test("a Ring of Elemental Command: Advantage against Elementals, only once it is attuned", () => {
  const ring = wear("ring-of-elemental-command", { attunement: "required" });
  foe.system.details = { type: { value: "elemental" } };
  assert.deepEqual(rules(hero, { other: foe }, "attack"), [{ advantage: true }]);
  assert.deepEqual(rules(hero, { other: foe }, "attacked"), [{ disadvantage: true }]);
  ring.system.attuned = false;
  assert.deepEqual(rules(hero, { other: foe }, "attack"), []);
});
test("a Periapt of Wound Closure: no death save under 10, and Hit Point Dice twice", async () => {
  wear("periapt-of-wound-closure");
  hero.system.attributes.hp.value = 0;
  hero.system.attributes.death = { success: 0, failure: 0 };
  let asked = null;
  hero.rollDeathSave = async config => ((asked = config.rolls[0].options), [{ total: 10, d20: { total: 10 } }]);
  await dying(hero, new Log());
  assert.equal(asked.minimum, 10);
  const config = { subject: hero, rolls: [{ parts: ["max(1, 1d8 + 2)"] }] };
  doubleHitDie(config);
  assert.deepEqual(config.rolls[0].parts, ["2 * (max(1, 1d8 + 2))"]);
  hero.items[0].system.equipped = false;
  const plain = { subject: hero, rolls: [{ parts: ["1d8"] }] };
  doubleHitDie(plain);
  assert.deepEqual(plain.rolls[0].parts, ["1d8"]);
});
test("Resourceful: Heroic Inspiration after a Long Rest", () => {
  giveItem(hero, "resourceful");
  assert.deepEqual(rules(hero, {}, "rested"), [{ inspire: true }]);
  assert.deepEqual(rules(hero, {}, "shortRested"), []);
});
test("Burst of Ingenuity is only offered when 2 points are enough", () => {
  const rule = book.get("burst-of-ingenuity").find(r => r.when === "selfSaveFailed"),
    offered = margin => check(rule.if, { roll: { margin } });
  assert.deepEqual([offered(-2), offered(-3)], [true, false]);
});

test("Life Bond: the steed gets the healing of its rider, when it is near and the spell is not a cantrip", async () => {
  const steed = creature("Steed", { x: 100, y: 100, scene, type: "npc", hp: 30 });
  giveItem(steed, "life-bond");
  steed.system.attributes.hp.value = 5;
  hero.system.attributes.hp.value = 5;
  const summon = { uuid: "summon", actor: hero };
  steed.flags = { dnd5e: { summon: { origin: "summon" } } };
  const before = globalThis.fromUuidSync;
  globalThis.fromUuidSync = (id, o) => (id === "summon" ? summon : before(id, o));
  try {
    const spell = giveItem(hero, "cure-wounds", { type: "spell", system: { level: 1 } });
    const cure = fake.activity(spell, { Flow, type: "heal", damage: "1d8" });
    const use = () => new Flow(cure, { usage: { arc: { targets: [hero.uuid] } } }).run();
    await use();
    const got = hero.system.attributes.hp.value - 5;
    assert.ok(got > 0);
    assert.equal(steed.system.attributes.hp.value, 5 + got);
    steed.token.x = 900;
    await use();
    assert.equal(steed.system.attributes.hp.value, 5 + got, "too far away");
  } finally {
    globalThis.fromUuidSync = before;
  }
});

/* On the map */

const mapped = token => {
  token.object = { checkCollision: () => false };
  canvas.tokens = {
    ...canvas.tokens,
    isOccupiedGridSpaceBlocking: () => false,
    isOccupiedGridSpaceDifficult: () => false
  };
  canvas.scene.grid = { ...canvas.scene.grid, isSquare: true, size: 100, distance: 5, units: "ft", diagonals: 0 };
  canvas.scene.regions ??= [];
  canvas.dimensions = { sceneRect: { contains: () => true } };
};
test("a ghost goes through a wall and a creature, as over Difficult Terrain", () => {
  giveItem(foe, "Incorporeal", {
    system: {
      description: {
        value:
          "The ghost can move through other creatures and objects as if they were &amp;Reference[DifficultTerrain]."
      }
    }
  });
  foe.token.x = 0;
  hero.token.x = 100;
  hero.token.y = 0;
  mapped(foe.token);
  // A wall on every side of the third column.
  foe.token.object.checkCollision = (to, { origin }) => to.x > 300 !== origin.x > 300;
  const route = plan(foe.token, { cell: { i: 0, j: 4 } });
  assert.equal(route.arrives, true);
  assert.equal(route.feet, 25, "20 ft, and 5 more for the wall: it walks around the creature");
  hero.token.x = 100;
  mapped(hero.token);
  hero.token.object.checkCollision = foe.token.object.checkCollision;
  assert.equal(plan(hero.token, { cell: { i: 0, j: 4 } })?.arrives ?? false, false, "nobody else does");
});
test("the ground around a gibbering mouther is Difficult Terrain for the others", () => {
  giveItem(foe, "Aberrant Ground", {
    system: {
      description: { value: "The ground in a 10-foot Emanation originating from the mouther is Difficult Terrain." }
    }
  });
  hero.token.x = 0;
  foe.token.x = 600;
  mapped(hero.token);
  const route = plan(hero.token, { cell: { i: 0, j: 5 } });
  assert.equal(route.feet, 35, "25 ft, 10 of them twice");
});
test("two leaps in one turn both count", async () => {
  mapped(hero.token);
  const { left } = movementOf(hero.token);
  await grant(hero.token, 20);
  await grant(hero.token, 20);
  assert.equal(movementOf(hero.token).left, left + 40);
});
