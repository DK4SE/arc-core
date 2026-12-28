/** Actions of a turn, cover, jumps, hiding and terrain. First the pure rules, then the same through the engine. */
import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, affect, newScene, usersAre, FakeRoll, newCombat, SETTINGS, docs, posted } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { turnMoment } = await import("../scripts/foundry/turns.mjs");
const { costOf, costOfAction, actionsLeft, charge } = await import("../scripts/foundry/economy.mjs");
const { coverBetween } = await import("../scripts/foundry/cover.mjs");
const { act, OPS, handleAct } = await import("../scripts/foundry/authority.mjs");
const { hide, search } = await import("../scripts/foundry/stunts.mjs");
const { terrain, burnOut } = await import("../scripts/foundry/environment.mjs");
const { distance } = await import("../scripts/foundry/facts.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");
const { attacksPerAction, readMultiattack, payment } = await import("../scripts/engine/economy.mjs");
const cover = await import("../scripts/engine/cover.mjs");
const { jumpsOf, judgeJump, readLeap, levelsApart } = await import("../scripts/engine/jumps.mjs");
const { canHideFrom, isFaint, passiveIn } = await import("../scripts/engine/senses.mjs");
const { burnsUntil, isOut, standsIn, hazardOf, waterCosts } = await import("../scripts/engine/terrain.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);

const ON = ["enabled", "economy", "legality", "cover", "coverCreatures", "environment", "light", "plainView"],
  before = { ...SETTINGS },
  plainScene = canvas.scene;
let scene, me, walls;
beforeEach(() => {
  for (const key of ON) SETTINGS[key] = true;
  scene = Object.assign(newScene(), { walls: [] });
  canvas.scene = scene;
  // Walls that stop sight: [x1, y1, x2, y2].
  walls = [];
  const blocks = (a, b) => walls.some(([x1, y1, x2, y2]) => cover.crosses(a, b, { x: x1, y: y1 }, { x: x2, y: y2 }));
  CONFIG.Canvas.polygonBackends = { sight: { testCollision: blocks } };
  newCombat();
  me = player("me");
  usersAre(me);
  FakeRoll.next = [];
  posted.length = 0;
});
afterEach(() => {
  for (const key of ON) delete SETTINGS[key];
  Object.assign(SETTINGS, before);
  canvas.scene = plainScene;
  CONFIG.Canvas.polygonBackends = undefined;
});
const hero = (more = {}) => creature("Hero", { x: 0, owner: me, scene, hp: 50, ...more });
const foe = (name = "Foe", more = {}) => creature(name, { x: 100, side: -1, type: "npc", scene, hp: 50, ...more });
const fight = (...actors) => {
  game.combat.combatants = actors.map(actor => ({ actor, tokenId: actor.token.id }));
  game.combat.turns = game.combat.combatants;
  game.combat.combatant = game.combat.combatants[0];
};
const weapon = (actor, id, { properties = [], ...options } = {}) =>
  fake.activity(
    giveItem(actor, id, {
      type: "weapon",
      system: { equipped: true, properties: new Set(properties), range: {}, description: { value: "" } }
    }),
    { Flow, ...options }
  );
const run = (activity, ...targets) =>
  new Flow(activity, { usage: { arc: { targets: targets.map(t => t.uuid) } } }).run();
const text = log => log.lines.map(l => l.text).join("\n");
const hp = actor => actor.system.attributes.hp.value;
/** An area on the ground, in squares from (0, 0). */
function area(name, inside, more = {}) {
  const region = {
    id: name,
    uuid: `Region.${name}`,
    name,
    documentName: "Region",
    parent: scene,
    flags: {},
    shapes: [{ type: "rectangle", x: 0, y: 0, width: 100, height: 100 }],
    testPoint: ({ x, y }) => inside(Math.floor(y / 100), Math.floor(x / 100)),
    toObject: () => ({ color: "#123456", shapes: region.shapes }),
    async update(data) {
      for (const [path, value] of Object.entries(data)) {
        const keys = path.split("."),
          last = keys.pop();
        keys.reduce((o, k) => (o[k] ??= {}), region)[last] = value;
      }
    },
    async delete() {
      scene.regions.splice(scene.regions.indexOf(region), 1);
      docs.delete(region.uuid);
    },
    ...more
  };
  scene.regions.push(region);
  docs.set(region.uuid, region);
  for (const t of scene.tokens)
    t.testInsideRegion = (r, at = t) => r.testPoint({ x: (at.x ?? t.x) + 50, y: (at.y ?? t.y) + 50 });
  return region;
}

/* Actions of a turn */

test("attacks in one Attack action", () => {
  assert.equal(attacksPerAction(), 1);
  assert.equal(attacksPerAction({ features: new Set(["extra-attack"]), classes: { barbarian: 5 } }), 2);
  assert.equal(attacksPerAction({ features: new Set(["extra-attack"]), classes: { fighter: 11 } }), 3);
  assert.equal(attacksPerAction({ features: new Set(["extra-attack"]), classes: { fighter: 20 } }), 4);
});
test("a monster's Multiattack is read from its text", () => {
  assert.equal(readMultiattack("The bear makes one Bite attack and one Claw attack.").attacks, 2);
  assert.equal(readMultiattack("The dragon makes three Rend attacks.").attacks, 3);
  assert.equal(readMultiattack(""), null);
});
test("one action is all of its attacks and nothing else", () => {
  const spent = [],
    who = () => ({ spent, attacks: 2 }),
    pay = use => {
      const p = payment(use, who());
      spent.push(...p.marks);
      return p;
    };
  assert.equal(pay({ attack: true }).how, "action");
  assert.equal(pay({ attack: true }).how, "attack");
  assert.match(pay({ attack: true }).refusal, /2 attacks/);
  assert.match(pay({}).refusal, /already spent/);
});
test("Light weapons: the other hand takes the Bonus Action, Nick does not", () => {
  const spent = ["action", "attackaction1", "attack1", "light-a"];
  assert.equal(payment({ attack: true, light: "b" }, { spent }).how, "offhand");
  assert.equal(payment({ attack: true, light: "b" }, { spent }).noModifier, true);
  assert.equal(payment({ attack: true, light: "b", nick: true }, { spent }).how, "nick");
  assert.ok(payment({ attack: true, light: "a" }, { spent }).refusal, "the same weapon twice");
});
test("Action Surge gives an action, but not the Magic action; off its turn only a readied one", () => {
  const spent = ["action", "surge"];
  assert.equal(payment({ attack: true }, { spent }).how, "surge");
  assert.ok(payment({ spell: true }, { spent }).refusal);
  assert.match(payment({}, { ownTurn: false }).refusal, /not its turn/);
  assert.equal(payment({}, { ownTurn: false, readied: true }).how, "readied");
});
test("attacks of a turn are counted on the sheet, and Undo gives them back", async () => {
  const a = hero({ features: ["extra-attack"] }),
    b = foe(),
    sword = weapon(a, "longsword");
  fight(a, b);
  assert.deepEqual(actionsLeft(a), { action: true, attacks: 0, of: 2 });
  const first = await run(sword, b);
  assert.deepEqual(actionsLeft(a), { action: false, attacks: 1, of: 2 });
  await run(sword, b);
  assert.equal(actionsLeft(a).attacks, 0);
  assert.match(costOf(sword).refusal, /2 attacks/);
  assert.ok(first.journal.some(e => e.cost));
});
test("Cunning Action hides as a Bonus Action once the action is gone", async () => {
  const a = hero({ features: ["cunning-action"] });
  fight(a);
  await charge(a, costOfAction(a, "search"));
  assert.ok(costOfAction(a, "search").refusal);
  assert.equal(costOfAction(a, "hide").how, "bonus");
});

/* Cover */

test("degrees of cover", () => {
  const corners = cover.cornersOf({ x: 100, y: 0, w: 100, h: 100 }),
    from = [{ x: 0, y: 0 }],
    hides = n => (a, b) => corners.indexOf(b) < n;
  assert.deepEqual(
    [0, 1, 2, 3, 4].map(n => cover.coverFromWalls(from, corners, hides(n))),
    ["none", "half", "half", "threeQuarters", "total"]
  );
  assert.equal(cover.bestOf("half", "threeQuarters", "none"), "threeQuarters");
  // The bonus on the sheet is not counted twice.
  assert.equal(cover.coverBonus("threeQuarters", 2), 3);
  assert.equal(cover.coverBonus("half", 5), 0);
  assert.equal(cover.coverBonus("half", 2, true), -2);
});
test("a creature in between gives Half Cover, a much smaller or a flying one does not", () => {
  const from = { x: 50, y: 50, z: 2.5 },
    to = { x: 450, y: 50, z: 2.5 },
    body = { x: 200, y: 0, w: 100, h: 100, bottom: 0, top: 5, size: 2 };
  assert.ok(cover.creatureBetween(from, to, [body], 2));
  assert.equal(cover.creatureBetween(from, to, [{ ...body, size: 0 }], 2), null);
  assert.equal(cover.creatureBetween(from, to, [{ ...body, bottom: 20, top: 25 }], 2), null);
  assert.equal(cover.creatureBetween(from, to, [{ ...body, y: 100 }], 2), null);
});
test("cover on the map raises the Armor Class; Sharpshooter does not care", async () => {
  const a = hero(),
    b = foe("Archer", { x: 400 }),
    between = foe("Shield", { x: 200 });
  const bow = weapon(a, "longbow", { kind: "ranged", d20: b.system.attributes.ac.value });
  assert.equal(coverBetween(a.token, b.token).degree, "half");
  await run(bow, b);
  assert.equal(hp(b), 50, "it would have hit without the creature in between");
  giveItem(a, "sharpshooter");
  await run(bow, b);
  assert.ok(hp(b) < 50);
  between.statusSet.add("dead");
  assert.equal(coverBetween(a.token, b.token).degree, "none");
});
test("a wall that hides half of the target, and a low wall the GM marked", () => {
  const a = hero(),
    b = foe("Foe", { x: 400 });
  walls.push([300, -100, 300, 50]);
  assert.equal(coverBetween(a.token, b.token).degree, "half");
  walls.length = 0;
  scene.walls.push({ c: [300, -300, 300, 300], flags: { "arc-core": { cover: "threeQuarters" } } });
  assert.equal(coverBetween(a.token, b.token).degree, "threeQuarters");
  SETTINGS.cover = false;
  assert.equal(coverBetween(a.token, b.token).degree, "none");
});

/* Jumps and height */

test("how far and how high", () => {
  assert.deepEqual(jumpsOf({ strength: 16, ran: 10 }), { long: 16, high: 6, running: true, spell: false });
  assert.deepEqual(jumpsOf({ strength: 16 }), { long: 8, high: 3, running: false, spell: false });
  assert.equal(jumpsOf({ strength: 16, ran: 5, runUp: 5 }).long, 16);
  assert.equal(jumpsOf({ strength: 8, dexterity: 18, ran: 10, byDexterity: true }).long, 18);
  assert.deepEqual(readLeap("The frog's Long Jump is up to 10 feet and its High Jump is up to 5 feet."), {
    long: 10,
    high: 5
  });
  assert.equal(readLeap("It swims."), null);
});
test("a jump costs what it measures, the spell Jump only 10 feet", () => {
  const can = jumpsOf({ strength: 16, ran: 10 });
  assert.deepEqual(judgeJump({ across: 15, up: 5 }, can), { cost: 20, refusal: null });
  assert.match(judgeJump({ across: 20, up: 0 }, can).refusal, /16 ft far/);
  assert.deepEqual(judgeJump({ across: 30, up: 0 }, jumpsOf({ spell: true })), { cost: 10, refusal: null });
});
test("a big creature reaches higher", () => {
  assert.equal(levelsApart({ z: 0 }, { z: 2 }), 2);
  assert.equal(levelsApart({ z: 0, tall: 2 }, { z: 2 }), 1);
  assert.equal(levelsApart({ z: 0, tall: 3 }, { z: 1 }), 0);
  const giant = foe("Giant", { x: 100 }),
    bird = hero();
  Object.assign(giant.token, { width: 3, height: 3 });
  bird.token.elevation = 3 * canvas.scene.grid.distance;
  assert.equal(Math.round(distance(giant.token, bird.token)), 5);
});

/* Hiding and light */

test("where one can hide, and what is hard to notice", () => {
  assert.equal(canHideFrom({ sees: true }), false);
  assert.equal(canHideFrom({ sees: true, cover: "half" }), false);
  assert.equal(canHideFrom({ sees: true, cover: "threeQuarters" }), true);
  assert.equal(canHideFrom({ sees: false }), true);
  assert.equal(isFaint({ light: "dim" }), true);
  assert.equal(isFaint({ light: "dim", darkvision: true }), false);
  assert.equal(isFaint({ light: "bright", veiled: true }), true);
  assert.equal(passiveIn(12, "dark", true), 7);
});
test("hide behind a low wall, be found in the open at the end of the turn", async () => {
  const a = hero(),
    b = foe("Guard", { x: 400 });
  fight(a, b);
  for (const actor of [a, b])
    actor.rollSkill = async ({ skill }) => [{ total: skill === "ste" ? 18 : (actor.search ?? 10) }];
  assert.equal(await hide(a.token), false, "in plain view");
  scene.walls.push({ c: [300, -300, 300, 300], flags: { "arc-core": { cover: "threeQuarters" } } });
  assert.equal(await hide(a.token), true);
  await turnMoment(a, "turnEnd");
  assert.equal(a.effects.length, 1, "the wall still hides it");
  scene.walls.length = 0;
  await turnMoment(a, "turnEnd");
  assert.equal(a.effects.length, 0);
});
test("Search finds what is hidden, and takes the action", async () => {
  const a = hero(),
    b = foe("Thief", { x: 400 });
  fight(a, b);
  let total = 12;
  a.rollSkill = async () => [{ total }];
  await affect(b, "hide", b, { name: "Hidden", statuses: ["invisible"] });
  b.effects[0].flags["arc-core"].effect.dc = 15;
  assert.deepEqual(await search(a.token, { paid: true }), []);
  total = 15;
  assert.equal((await search(a.token)).length, 1);
  assert.equal(b.effects.length, 0);
  assert.equal(actionsLeft(a).action, false);
});

/* Terrain */

test("how long things burn", () => {
  const lit = { round: 2, turn: 1 },
    oil = burnsUntil("oil", lit),
    web = burnsUntil("web", lit);
  // Oil: to the end of the turn two rounds later. Webs: one round.
  assert.equal(isOut(oil, { round: 4, turn: 1 }), false);
  assert.equal(isOut(oil, { round: 4, turn: 2 }), true);
  assert.equal(isOut(web, { round: 3, turn: 0 }), false);
  assert.equal(isOut(web, { round: 3, turn: 1 }), true);
  assert.equal(burnsUntil("oil", null), null);
  assert.equal(standsIn({ i: 0, j: 0, h: 2, w: 2 }, ["1,1"]), true);
  assert.equal(standsIn({ i: 0, j: 0 }, ["1,1"]), false);
  assert.deepEqual(waterCosts([false, true, true, false], true), [0, 1, 2, 2]);
  assert.deepEqual(waterCosts([false, true], false), [0, 0]);
});
test("a hazard hurts at the moments the GM ticked, once a turn", async () => {
  const a = hero();
  fight(a);
  const environment = { kind: "hazard", formula: "10", type: "acid", enter: "true", turnStart: null };
  area("Acid", (i, j) => i === 0 && j === 0, { flags: { "arc-core": { environment } } });
  assert.equal(hazardOf(environment, "turnStart"), null);
  await terrain(a, "turnStart", new Log());
  assert.equal(hp(a), 50);
  await terrain(a, "enter", new Log());
  await terrain(a, "enter", new Log());
  assert.equal(hp(a), 40);
});
test("oil on the ground: lit, it burns those who end their turn there, and then it is gone", async () => {
  const a = hero();
  fight(a);
  const oil = area("Oil", (i, j) => i === 0 && j === 0, { flags: { dnd5e: { activity: "x" } } });
  await act("fuel", { uuid: oil.uuid, fuel: "oil" });
  await act("ignite", { uuid: oil.uuid, cells: ["0,0"], until: burnsUntil("oil", { round: 2, turn: 0 }) });
  await terrain(a, "turnStart", new Log());
  assert.equal(hp(a), 50);
  await terrain(a, "turnEnd", new Log());
  assert.equal(hp(a), 45);
  game.combat.round = 4;
  await burnOut(game.combat);
  assert.equal(scene.regions.length, 1);
  game.combat.turn = 1;
  await burnOut(game.combat);
  assert.equal(scene.regions.length, 0);
});
test("a creature covered in oil takes 5 more from fire, once", async () => {
  const a = hero(),
    b = foe(),
    oil = giveItem(a, "oil", { type: "consumable" }),
    torch = weapon(a, "torch", { damage: "1", damageType: "fire" });
  await affect(b, "oil", a, { name: "Oiled", item: oil.uuid });
  await run(torch, b);
  assert.equal(hp(b), 44);
  assert.equal(b.effects.length, 0);
  await run(torch, b);
  assert.equal(hp(b), 43);
});
test("underwater: Disadvantage without a Swim Speed, unless it pierces; half of the fire", async () => {
  const a = hero(),
    b = foe();
  area("Lake", () => true, { flags: { "arc-core": { environment: { kind: "water" } } } });
  const sword = weapon(a, "longsword"),
    spear = weapon(a, "spear", { damageType: "piercing" }),
    flame = weapon(a, "flame-tongue", { damage: "10", damageType: "fire" });
  await run(sword, b);
  assert.equal(!!sword.rolled[0].disadvantage, true);
  await run(spear, b);
  assert.equal(!!spear.rolled[0].disadvantage, false);
  const left = hp(b);
  await run(flame, b);
  assert.equal(hp(b), left - 5);
});
test("a light in the hand, and back to what the token had", async () => {
  const a = hero(),
    { token } = a,
    own = { bright: 0, dim: 0, angle: 360 };
  Object.assign(token, {
    documentName: "Token",
    light: own,
    flags: {},
    toObject: () => ({ light: { ...token.light } }),
    async update(data) {
      token.light = data.light;
      token.flags["arc-core"] = { light: data["flags.arc-core.light"] };
    }
  });
  await act("light", { token: token.uuid, light: { item: "torch", bright: 20, dim: 40, angle: 360 } });
  assert.equal(token.light.dim, 40);
  await act("light", { token: token.uuid, light: null });
  assert.deepEqual(token.light, own);
});
test("what players may not do to doors and areas", async () => {
  const wall = { uuid: "Wall.w", documentName: "Wall", parent: scene, door: 2, ds: 0, flags: {} };
  docs.set(wall.uuid, wall);
  CONST.WALL_DOOR_TYPES = { DOOR: 1, SECRET: 2 };
  CONST.WALL_DOOR_STATES = { CLOSED: 0, OPEN: 1, LOCKED: 2 };
  wall.update = async data => Object.assign(wall, data);
  // Without a DC from the GM nobody finds it, however well they roll.
  assert.equal(await OPS.door({ wall: wall.uuid, way: "find", total: 40 }), false);
  wall.flags["arc-core"] = { lock: { secret: 15 } };
  assert.equal(await OPS.door({ wall: wall.uuid, way: "find", total: 15 }), true);
  assert.equal(wall.door, 1);
  // A region that is no spell's or item's area is the GM's own.
  const lake = area("Lake", () => true);
  assert.equal(await handleAct({ op: "fuel", payload: { uuid: lake.uuid, fuel: "oil" } }, { user: me }), null);
});
test("the Scimitar of Speed attacks once more as a Bonus Action, and a Tinderbox lights a lamp as one", async () => {
  const a = hero(),
    b = foe(),
    blade = weapon(a, "scimitar-of-speed");
  blade.activation = { type: "special" };
  fight(a, b);
  const { priceOf } = await import("../scripts/foundry/facts.mjs");
  assert.equal(priceOf(blade), "action");
  await run(blade, b);
  assert.equal(costOf(blade).how, "bonus");
  await charge(a, costOf(blade));
  assert.ok(costOf(blade).refusal, "only once on each turn");

  const lamp = { type: "utility", actor: a, item: fake.giveItem(a, "lamp", {}), activation: { type: "action" } };
  assert.equal(priceOf(lamp), "action");
  fake.giveItem(a, "tinderbox", {});
  assert.equal(priceOf(lamp), "bonus");
});
