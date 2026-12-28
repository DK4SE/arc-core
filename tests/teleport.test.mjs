/** Where a teleport goes: a right click on the map, and nothing that has to be dragged. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, newScene, newCombat, player, usersAre, sleep } = fake;
const element = () => ({ setAttribute() {}, style: {}, dataset: {}, append() {}, remove() {} });
globalThis.document = Object.assign(new EventTarget(), { createElement: element, body: element() });
const shape = new Proxy(function () {}, {
  get: (t, k) => (k === "destroyed" ? false : () => shape),
  construct: () => shape
});
globalThis.PIXI = { Container: shape, Graphics: shape, LINE_CAP: {}, LINE_JOIN: {} };
const { blink } = await import("../scripts/foundry/blink.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");
const { session } = await import("../scripts/ui/session.mjs");
const { registerPointer } = await import("../scripts/ui/pointer.mjs");
Object.assign(fake.SETTINGS, { enabled: true });
globalThis.requestAnimationFrame ??= fn => setTimeout(fn, 0);
const board = {};
Object.assign(canvas, {
  ready: false,
  app: { view: board },
  controls: { addChild() {} },
  dimensions: { size: 100, sceneRect: { contains: () => true } },
  canvasCoordinatesFromClient: ({ x, y }) => ({ x, y })
});
canvas.tokens = Object.assign(canvas.tokens ?? {}, { controlled: [], isOccupiedGridSpaceBlocking: () => false });
registerPointer();

let hero, foe, log, moves, warned;
beforeEach(() => {
  const scene = newScene();
  canvas.ready = true;
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  canvas.scene.grid = { ...canvas.scene.grid, isSquare: true, size: 100, distance: 5, units: "ft" };
  canvas.grid.size = 100;
  newCombat();
  const me = player("me");
  usersAre(me);
  game.user = me;
  [log, moves, warned] = [new Log(), [], []];
  ui.notifications.warn = text => warned.push(text);
  hero = creature("Hero", { scene, hp: 40, owner: me });
  foe = creature("Foe", { side: -1, x: 200, scene, type: "npc", hp: 40 });
  hero.token.object = {};
  hero.token.isOwner = true;
  hero.token.move = async ([to]) => (moves.push(to), Object.assign(hero.token, { x: to.x, y: to.y }), true);
});
/** A press and a release, as the browser sends them. */
const click = async (x, y, button = 2, more = {}) => {
  for (const type of ["pointerdown", "pointerup"]) {
    const event = Object.assign(new Event(type, { cancelable: true }), { clientX: x, clientY: y, button, ...more });
    Object.defineProperty(event, "target", { value: board });
    document.dispatchEvent(event);
  }
  await sleep(5);
};
const key = async name => {
  document.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: name }));
  await sleep(5);
};
const said = () => log.lines.at(-1).text;

test("a right click on a free square teleports there, and Undo knows where it was", async () => {
  const going = blink(hero.token, 30, log);
  assert.ok(session.place, "it waits for the place");
  await click(450, 350);
  assert.equal(await going, true);
  assert.deepEqual([moves[0].x, moves[0].y, moves[0].action], [400, 300, "blink"]);
  assert.deepEqual([log.journal[0].op, log.journal[0].x, log.journal[0].y], ["move", 0, 0]);
  assert.equal(session.place, null);
});
test("a left click moves nothing; too far or taken is refused, and Shift goes there anyway", async () => {
  const going = blink(hero.token, 30, log);
  await click(450, 350, 0);
  assert.equal(moves.length, 0);
  await click(950, 50);
  assert.match(warned.at(-1), /Too far/);
  await click(250, 50);
  assert.match(warned.at(-1), /Somebody is there/);
  assert.equal(moves.length, 0);
  await click(950, 50, 2, { shiftKey: true });
  assert.equal(await going, true);
  assert.equal(moves[0].x, 900);
});
test("any distance, and Escape: the card says that no place was chosen", async () => {
  let going = blink(hero.token, Infinity, log);
  await click(5050, 50);
  assert.equal(await going, true);
  going = blink(hero.token, 30, log);
  await key("Escape");
  assert.equal(await going, false);
  assert.match(said(), /no place was chosen/);
});
test("a movement that Foundry stops is told apart", async () => {
  hero.token.move = async () => false;
  const going = blink(hero.token, 30, log);
  await click(450, 350);
  assert.equal(await going, false);
  assert.match(said(), /Foundry stopped/);
});

/** A press at one place and a release at another. Foundry lets go of the selected token in between. */
const slide = async (from, to, { button = 0, took = 90, frees = true } = {}) => {
  for (const [type, [x, y], at] of [
    ["pointerdown", from, 1000],
    ["pointerup", to, 1000 + took]
  ]) {
    if (type === "pointerup" && frees) canvas.tokens.controlled = [];
    const event = Object.assign(new Event(type, { cancelable: true }), { clientX: x, clientY: y, button });
    Object.defineProperties(event, { target: { value: board }, timeStamp: { value: at } });
    document.dispatchEvent(event);
  }
  await sleep(5);
};
test("a click that slips still sends the token, and it stays selected", async () => {
  const before = { ...fake.SETTINGS },
    object = { document: hero.token, checkCollision: () => false };
  object.control = () => void (canvas.tokens.controlled = [object]);
  hero.token.object = object;
  hero.token.update = async () => {};
  Object.assign(fake.SETTINGS, { groundWalk: "always" });
  canvas.tokens.active = true;
  game.combat = null;
  const kept = () => canvas.tokens.controlled.includes(object);
  try {
    object.control();
    await slide([450, 350], [450, 350]);
    assert.ok(kept(), "with Foundry's own option to release on a click");
    await slide([450, 350], [462, 358]);
    assert.ok(kept(), "a hand that moves 12 pixels, seen by Foundry as an empty frame");
    assert.ok(moves.length > 0, "and it walks");
    await slide([450, 350], [500, 390]);
    assert.ok(!kept(), "a real frame is a frame");
    object.control();
    await slide([450, 350], [462, 358], { took: 700 });
    assert.ok(!kept(), "and so is a slow one");
  } finally {
    Object.assign(fake.SETTINGS, before);
    canvas.tokens.controlled = [];
    canvas.tokens.active = false;
  }
});
