/** Following somebody, the left click on the ground, areas that turn around their creature, and the words on the map. */
import test from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, newScene } = fake;
const { turnedTo } = await import("../scripts/engine/anchor.mjs");
const { follow, leaderOf, registerFollowing, stopFollowing } = await import("../scripts/foundry/follow.mjs");
const { checkName, supplies } = await import("../scripts/ui/words.mjs");

const BOX = { x: 100, y: 100, width: 100, height: 100 };
test("an area starts at the edge on the side of the mouse", () => {
  assert.deepEqual(turnedTo(BOX, { x: 400, y: 150 }), { x: 200, y: 150, rotation: 0 });
  assert.deepEqual(turnedTo(BOX, { x: 150, y: 400 }), { x: 150, y: 200, rotation: 90 });
  assert.deepEqual(turnedTo(BOX, { x: -200, y: -200 }), { x: 100, y: 100, rotation: 225 });
});
test("its start keeps to corners and middles of squares, its direction follows the mouse", () => {
  const { x, y, rotation } = turnedTo(BOX, { x: 400, y: 210 }, 50);
  assert.deepEqual([x, y], [200, 150]);
  assert.ok(rotation > 16 && rotation < 17);
});
test("with the mouse on the creature it still points somewhere", () => {
  for (const to of [
    { x: 150, y: 150 },
    { x: 160, y: 150 }
  ])
    assert.deepEqual(turnedTo(BOX, to, 50), { x: 200, y: 150, rotation: 0 });
});
test("the start never leaves the edge, whatever the size", () => {
  for (const width of [50, 100, 200, 300])
    for (let n = 0; n < 72; n++) {
      const a = (n * Math.PI) / 36,
        box = { x: 0, y: 0, width, height: width },
        at = turnedTo(box, { x: width / 2 + 900 * Math.cos(a), y: width / 2 + 900 * Math.sin(a) }, 50),
        onEdge = [at.x, at.y].some(v => Math.abs(v) < 0.01 || Math.abs(v - width) < 0.01);
      assert.ok(onEdge && at.x >= -0.01 && at.y >= -0.01 && at.x <= width + 0.01 && at.y <= width + 0.01);
    }
});
test("two never follow each other", async () => {
  const tokens = new Map(),
    token = id => {
      const t = { id, flags: {}, parent: { tokens } };
      t.setFlag = async (scope, key, value) => void (t.flags[scope] = { ...t.flags[scope], [key]: value });
      tokens.set(id, t);
      return t;
    };
  const [ana, bo, cid] = ["a", "b", "c"].map(token);
  await follow([bo, cid, ana], ana);
  assert.deepEqual([leaderOf(ana), leaderOf(bo), leaderOf(cid)], [null, ana, ana]);
  await follow([ana], bo);
  assert.deepEqual([leaderOf(ana), leaderOf(bo)], [bo, null]);
  await stopFollowing(ana);
  assert.equal(leaderOf(ana), null);
  // A circle of three.
  await follow([bo], cid);
  await follow([cid], ana);
  await follow([ana], bo);
  assert.deepEqual([leaderOf(ana), leaderOf(bo), leaderOf(cid)], [bo, cid, null]);
});
test("a check from a sheet has a name; Initiative and saves are told elsewhere", () => {
  CONFIG.DND5E.skills = { ...CONFIG.DND5E.skills, ath: { label: "Athletics" } };
  assert.equal(checkName({ type: "check", system: { type: "ability", skill: "ath", ability: "str" } }), "Athletics");
  assert.equal(checkName({ type: "check", system: { type: "initiative", ability: "dex" } }), null);
  assert.equal(checkName({ type: "save", system: {} }), null);
});
test("what a Dash would reach is known with the way", async () => {
  const { moving } = await import("../scripts/foundry/walk.mjs"),
    actor = creature("Walker", { scene: newScene() }),
    token = { id: "walker", actor, movementAction: "walk", movementHistory: [] },
    cells = Array.from({ length: 15 }, (_, j) => ({ i: 0, j })),
    route = { cells, base: cells.map((_, n) => n), map: { wet: () => false, canEnd: () => true } };
  const ends = () => (({ stop, dash }) => [stop, dash])(moving(token, route, "walk"));
  fake.SETTINGS.moveLimit = true;
  fake.newCombat();
  assert.deepEqual(ends(), [14, 14], "outside a fight there is no limit");
  game.combat.combatants = [{ tokenId: "walker" }];
  assert.deepEqual(ends(), [6, 12], "30 ft, and 60 ft with a Dash");
});
test("what was spent and what came back", () => {
  const was = { "Second Wind": 2, "level 3 slot": 1, Rage: 3 };
  assert.deepEqual(supplies(was, { "Second Wind": 1, "level 3 slot": 2, Rage: 3 }), [
    { text: "−1 Second Wind", good: null },
    { text: "+1 level 3 slot", good: true }
  ]);
});
test("every word waits for the next line of the card", async () => {
  const { Log } = await import("../scripts/foundry/log.mjs"),
    { creature: make } = fake,
    actor = make("Told", { scene: newScene() }),
    log = new Log();
  actor.token = { uuid: "Token.told" };
  log.word(actor, "Advantage", true);
  log.note("a line", "check", { mark: [actor, "Miss", true, 9] });
  log.note("another");
  assert.deepEqual(
    log.lines[0].mark.map(m => [m.text, m.good, m.roll]),
    [
      ["Advantage", true, null],
      ["Miss", true, 9]
    ]
  );
  assert.equal(log.lines[1].mark, undefined);
});
test("a follower walks up to its leader, goes on when the leader does, and stops when moved by hand", async () => {
  const scene = Object.assign(canvas.scene, newScene(), { id: "map" }),
    me = fake.player("me"),
    away = Object.assign(fake.player("other GM"), { isGM: true, viewedScene: "elsewhere" });
  fake.usersAre(away, me);
  Object.assign(me, { isGM: true, isSelf: true });
  fake.newCombat();
  fake.SETTINGS.enabled = true;
  const [leader, dog] = [0, 100].map((x, n) => creature(`F${n}`, { owner: me, scene, x }).token);
  canvas.scene.grid = { ...canvas.scene.grid, isSquare: true, size: 100, distance: 5, units: "ft", diagonals: 0 };
  canvas.dimensions = { sceneRect: { contains: () => true } };
  for (const token of [leader, dog]) {
    token.object = { checkCollision: () => false };
    token.update = async changes => void Object.assign(token, changes);
    token.flags ??= {};
    token.setFlag = async (scope, key, value) => {
      token.flags[scope] = { ...token.flags[scope], [key]: value };
      Hooks.callAll("updateToken", token, { flags: { [scope]: { [key]: value } } });
    };
    token.move = async points => {
      Object.assign(token, { x: points.at(-1).x, y: points.at(-1).y });
      Hooks.callAll("moveToken", token, {}, {}, me);
    };
  }
  scene.tokens.get = id => [leader, dog].find(t => t.id === id);
  registerFollowing();
  const settle = () => new Promise(done => setTimeout(done, 60)),
    apart = () => Math.abs(leader.x - dog.x) / 100;
  await follow([dog], leader);
  await settle();
  await leader.move([{ x: 800, y: 0 }]);
  await settle();
  assert.equal(apart(), 1);
  await leader.move([{ x: 300, y: 0 }]);
  await settle();
  assert.equal(apart(), 1);
  assert.equal(leaderOf(dog), leader);
  await dog.move([{ x: 900, y: 0 }]);
  await settle();
  assert.equal(leaderOf(dog), null);
});

test("a follower never stands on its leader, nor on another follower", async () => {
  const { plan } = await import("../scripts/foundry/walk.mjs"),
    scene = Object.assign(canvas.scene, newScene(), { id: "map" }),
    me = game.user;
  const [leader, one, two] = [0, 100, 200].map((x, n) => creature(`P${n}`, { owner: me, scene, x }).token);
  canvas.scene.grid = { ...canvas.scene.grid, isSquare: true, size: 100, distance: 5, units: "ft", diagonals: 0 };
  const seen = [];
  for (const token of [leader, one, two]) {
    token.object = { checkCollision: () => false };
    token.flags = {};
    token.update = async changes => void Object.assign(token, changes);
    token.setFlag = async (scope, key, value) => {
      token.flags[scope] = { ...token.flags[scope], [key]: value };
      Hooks.callAll("updateToken", token, { flags: { [scope]: { [key]: value } } });
    };
  }
  scene.tokens.get = id => [leader, one, two].find(t => t.id === id);
  const at = t => t._source ?? t,
    wait = ms => new Promise(done => setTimeout(done, ms));
  // Between two squares: neither of them is free.
  Object.assign(leader, { x: 540, y: 0 });
  const { cells } = plan(one, { near: leader }),
    end = cells.at(-1);
  assert.ok(end.i !== 0 || end.j <= 4, JSON.stringify(end));

  // A slow server: the place of a follower is known only after the other one has chosen.
  for (const token of [one, two])
    token.move = async points => {
      seen.push([token.id, leader.x]);
      await wait(250);
      Object.assign(token, { x: points.at(-1).x, y: points.at(-1).y });
    };
  Object.assign(leader, { x: 0, y: 0 });
  await follow([one, two], leader);
  await wait(50);
  seen.length = 0;
  // The leader comes past both of them. On the screen it is still where it was.
  leader._source = { x: 600, y: 0, width: 1, height: 1, elevation: 0 };
  Hooks.callAll("moveToken", leader, { passed: { waypoints: [{ x: 600, y: 0 }] } }, {}, me);
  await wait(400);
  assert.deepEqual(seen, [], "they wait while it is not by");
  leader.x = 600;
  await wait(700);
  assert.equal(seen.length, 2);
  const places = [leader, one, two].map(t => `${at(t).x},${at(t).y}`);
  assert.equal(new Set(places).size, 3, places.join(" "));
});

/** A walk over these squares, for engine/convoy.mjs. */
const over = (squares, since = 0) => ({
  points: squares.map(([x, y]) => ({ x: x * 100 + 50, y: y * 100 + 50 })),
  since,
  speed: 0.6,
  half: 50
});
/** How near two walks come, in squares, and when the second begins. */
async function nearest(leader, follower) {
  const { bestWait, overAt, placeAt } = await import("../scripts/engine/convoy.mjs"),
    first = over(leader),
    wait = bestWait(over(follower), [first]),
    second = over(follower, wait);
  let least = Infinity;
  for (let time = 0; time < overAt(second); time += 20) {
    const [a, b] = [placeAt(first, time), placeAt(second, time)];
    least = Math.min(least, Math.hypot(a.x - b.x, a.y - b.y) / 100);
  }
  return { wait, least };
}
test("who follows sets out when the way is clear, and no later", async () => {
  const straight = await nearest(
    [
      [16, 15],
      [24, 15]
    ],
    [
      [15, 15],
      [23, 15]
    ]
  );
  assert.deepEqual(
    [straight.wait, straight.least > 0.95],
    [0, true],
    "straight behind it there is nothing to wait for"
  );
  // The leader turns in front of it: seen in Foundry, half on top of each other for most of the way.
  const turn = await nearest(
    [
      [16, 15],
      [16, 12],
      [20, 8]
    ],
    [
      [17, 15],
      [17, 11],
      [19, 9]
    ]
  );
  assert.ok(turn.least > 0.7 && turn.wait > 0 && turn.wait < 500, JSON.stringify(turn));
});
test("a token that is drawn late is where it is seen", async () => {
  const { overAt, seenAt } = await import("../scripts/engine/convoy.mjs"),
    walk = over([
      [0, 0],
      [6, 0]
    ]);
  assert.equal(overAt(walk), 1000);
  assert.equal(overAt(seenAt(walk, { x: 170, y: 50 }, 500)), 1300, "a fifth of the way after half the time");
  assert.equal(seenAt(walk, { x: 900, y: 900 }, 500), walk, "somewhere else: no conclusion");
});
test("in a passage a band stands in a row, and nobody behind the wall", async () => {
  const { planBehind } = await import("../scripts/foundry/walk.mjs"),
    scene = Object.assign(canvas.scene, newScene(), { id: "map" }),
    [leader, one, two] = [500, 100, 0].map((x, n) => creature(`R${n}`, { owner: game.user, scene, x }).token);
  canvas.scene.grid = { ...canvas.scene.grid, isSquare: true, size: 100, distance: 5, units: "ft", diagonals: 0 };
  // Walls along the top and the bottom of the first row.
  const crosses = (to, { origin }) => Math.floor(to.y / 100) !== Math.floor(origin.y / 100);
  for (const token of [leader, one, two]) token.object = { checkCollision: crosses };
  const headed = new Map(),
    end = token => {
      const route = planBehind(token, leader, headed),
        cell = route.cells[route.stop];
      headed.set(token.id, { ...cell, w: 1, h: 1 });
      return [cell.i, cell.j];
    };
  assert.deepEqual(
    [end(one), end(two)],
    [
      [0, 4],
      [0, 3]
    ]
  );
});
test("rules ask where a token is, not where the screen shows it", async () => {
  const { distance } = await import("../scripts/foundry/facts.mjs"),
    { act } = await import("../scripts/foundry/authority.mjs"),
    scene = Object.assign(canvas.scene, newScene(), { id: "map" }),
    [me, other] = [0, 1500].map((x, n) => creature(`W${n}`, { owner: game.user, scene, x }).token);
  // Seen in Foundry: it has come to stand beside the other one, and is still drawn at the start of its way.
  me._source = { x: 1400, y: 0, elevation: 0, width: 1, height: 1 };
  assert.equal(distance(me, other), 5);
  let to = null;
  other._source = { x: 1500, y: 0, elevation: 0, width: 1, height: 1 };
  other.x = 300;
  other.move = async ([place]) => void Object.assign(other._source, (to = { x: place.x, y: place.y }));
  const done = await act("push", { token: other.uuid, from: me.uuid, feet: 10 });
  assert.deepEqual([to.x, to.y], [1700, 0]);
  assert.deepEqual([done.x, done.feet], [1500, 10], "and Undo knows where it was");
});
test("a melee attack goes around a wall, and is refused when there is no way", async () => {
  const { approach } = await import("../scripts/ui/moves.mjs"),
    scene = Object.assign(canvas.scene, newScene(), { id: "map" }),
    [me, foe] = [400, 500].map((x, n) => creature(`M${n}`, { owner: game.user, scene, x }).token),
    melee = { attack: { type: { value: "melee" } }, item: { type: "feat", system: {} }, range: {} },
    before = CONFIG.Canvas.polygonBackends;
  canvas.scene.grid = { ...canvas.scene.grid, isSquare: true, size: 100, distance: 5, units: "ft", diagonals: 0 };
  game.combat = null;
  // A wall between the two, from the top down to `end`.
  let end = 300;
  const crosses = (from, to) => {
    if (from.x < 500 === to.x < 500) return false;
    const y = from.y + ((to.y - from.y) * (500 - from.x)) / (to.x - from.x);
    return y < end;
  };
  CONFIG.Canvas.polygonBackends = { sight: { testCollision: crosses } };
  for (const token of [me, foe]) token.object = { checkCollision: (to, { origin }) => crosses(origin, to) };
  try {
    const { route, reason } = approach(me, foe, melee),
      { j } = route.cells[route.stop];
    assert.equal(reason, undefined);
    assert.ok(j >= 5, "it stands on the side of its enemy");
    end = Infinity;
    assert.equal(approach(me, foe, melee).route, undefined, "no way: it stays where it is");
  } finally {
    CONFIG.Canvas.polygonBackends = before;
  }
});
test("a big creature pulls its target up to itself, not into its own space", async () => {
  const { act } = await import("../scripts/foundry/authority.mjs"),
    scene = Object.assign(canvas.scene, newScene(), { id: "map" }),
    [giant, prey] = [0, 400].map((x, n) => creature(`G${n}`, { owner: game.user, scene, x }).token);
  Object.assign(giant, { width: 2, height: 2 });
  prey.move = async ([place]) => void Object.assign(prey, { x: place.x, y: place.y });
  await act("push", { token: prey.uuid, from: giant.uuid, feet: -20 });
  assert.equal(prey.x, 200, "beside its two squares");
});
