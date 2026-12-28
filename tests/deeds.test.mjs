/** Actions from a bar that are done to someone: who, and is it allowed. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, newScene, newCombat, player, usersAre, posted } = fake;
const element = () => ({ setAttribute() {}, style: {}, dataset: {}, append() {}, remove() {} });
globalThis.document = Object.assign(new EventTarget(), { createElement: element, body: element() });
const shape = new Proxy(function () {}, {
  get: (t, k) => (k === "destroyed" ? false : () => shape),
  construct: () => shape
});
globalThis.PIXI = { Container: shape, Graphics: shape, LINE_CAP: {}, LINE_JOIN: {} };
const { registerAll } = await import("../scripts/content/index.mjs");
const { book } = await import("../scripts/shared.mjs");
registerAll(book);
CONFIG.DND5E.conditionTypes ??= {};
CONFIG.DND5E.skills ??= { med: { label: "Medicine" } };
const { uiApi, state } = await import("../scripts/ui/api.mjs");
Object.assign(fake.SETTINGS, { enabled: true });
Object.assign(canvas, {
  ready: false,
  controls: { addChild() {} },
  dimensions: { size: 100, sceneRect: { contains: () => true } }
});

let hero, foe, friend, fallen, warned;
beforeEach(() => {
  const scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  const me = player("me");
  usersAre(me);
  game.user = me;
  warned = [];
  ui.notifications.warn = text => warned.push(text);
  uiApi.cancel();
  hero = creature("Hero", { scene, owner: me });
  foe = creature("Foe", { side: -1, x: 100, scene, type: "npc" });
  friend = creature("Friend", { x: 100, scene });
  fallen = creature("Fallen", { x: 100, scene, hp: 0 });
  hero.token.object = { checkCollision: () => false };
  game.combat.combatants = [{ tokenId: hero.token.id }];
  [game.combat.combatant] = game.combat.combatants;
});
/** Choose this one, and give up when it is refused. */
const doTo = async (id, other, more) => {
  const doing = uiApi.actOn(id, hero.token);
  assert.equal(state(hero.token).aiming?.activity.uuid, `arc-core.${id}`);
  assert.equal(uiApi.pick(other.token, more), true);
  uiApi.cancel();
  return doing;
};
const has = (who, name) => [...who.effects].some(e => e.name === name);

test("Help distracts an enemy", async () => {
  assert.equal(await doTo("help", foe), true);
  assert.ok(has(foe, "Distracted (Help)"));
});
test("Help for a friend at 0 Hit Points is Stabilize, and for a healthy one it is refused", async () => {
  const before = posted.length;
  hero.rollSkill = async () => [{ total: 15 }];
  await doTo("help", fallen);
  assert.equal(posted.length, before + 1);
  assert.ok(!has(fallen, "Distracted (Help)"));
  assert.equal(await doTo("help", friend), false);
  assert.match(warned.at(-1), /Friend: Help is for an enemy/);
  assert.ok(!has(friend, "Distracted (Help)"));
});
test("nobody grapples a friend by mistake, or somebody far away", async () => {
  assert.equal(await doTo("grapple", friend), false);
  assert.match(warned.at(-1), /enemies only/);
  foe.token.x = 5000;
  assert.equal(await doTo("grapple", foe), false);
  assert.match(warned.at(-1), /out of range/);
});
test("what is done to oneself asks nothing, and what does not exist does nothing", async () => {
  await uiApi.actOn("dodge", hero.token);
  assert.equal(state(hero.token).aiming, null);
  assert.ok(hero.statuses.has("dodging"));
  assert.equal(await uiApi.actOn("no-such-action", hero.token), false);
  assert.equal(await uiApi.actOn("help", null), false);
});

/** A bow, and what is in the quiver. */
function bow(stacks, kept) {
  const list = stacks.map(([id, quantity]) => ({ value: id, item: { id, system: { quantity } } }));
  return {
    id: "shot",
    type: "attack",
    item: {
      flags: kept === undefined ? {} : { dnd5e: { last: { shot: { ammunition: kept } } } },
      system: { ammunitionOptions: list }
    }
  };
}
test("the next shot takes the chosen arrows, and the next stack when they are gone", () => {
  const quiver = [
    ["plain", 12],
    ["fire", 3]
  ];
  assert.equal(uiApi.ammunition(bow(quiver)).chosen, "plain");
  assert.equal(uiApi.ammunition(bow(quiver, "fire")).chosen, "fire");
  assert.equal(uiApi.ammunition(bow(quiver, "sold")).chosen, "plain");
  assert.equal(uiApi.ammunition(bow([quiver[0], ["fire", 0]], "fire")).chosen, "plain");
});
test("no arrows at all, none wanted, and a bow that nobody counts for", () => {
  const empty = uiApi.ammunition(bow([["plain", 0]]));
  assert.deepEqual([empty.chosen, empty.out], [null, true]);
  const magic = uiApi.ammunition(bow([["plain", 0]], ""));
  assert.deepEqual([magic.none, magic.out], [true, false]);
  assert.equal(uiApi.ammunition(bow([])), null);
  assert.equal(uiApi.ammunition({ type: "save", item: { system: {} } }), null);
});

test("who could see somebody that wants to hide", async () => {
  const { watchersOf, isHiding } = await import("../scripts/foundry/stunts.mjs");
  assert.equal(isHiding(hero.token), false);
  assert.deepEqual(
    watchersOf(hero.token).map(w => [w.token.name, w.sees]),
    [["Foe", true]]
  );
  foe.token.object = { visible: false };
  assert.deepEqual(watchersOf(hero.token), [], "nobody learns of an enemy they do not see");
  foe.token.object = { visible: true };
  foe.statusSet.add("unconscious");
  assert.deepEqual(watchersOf(hero.token), []);
  assert.deepEqual(uiApi.watch(null), { seen: 0, unseen: 0 });
});
test("the lights that somebody carries", () => {
  assert.deepEqual(uiApi.lights(null), []);
  fake.giveItem(hero, "torch", { type: "consumable", system: { quantity: 2 } });
  fake.giveItem(hero, "rope", { type: "consumable" });
  const [torch, ...rest] = uiApi.lights(hero.token);
  assert.deepEqual([torch.item.system.quantity, torch.lit, rest.length], [2, false, 0]);
  hero.token.flags = { "arc-core": { light: { item: torch.item.id } } };
  assert.equal(uiApi.lights(hero.token)[0].lit, true);
});
test("a walk stops only at its end, or at every corner for those who want it", async () => {
  const { walk } = await import("../scripts/foundry/walk.mjs"),
    cells = [
      [0, 0],
      [0, 1],
      [1, 1],
      [2, 1]
    ].map(([i, j]) => ({ i, j })),
    stops = [];
  hero.token.move = async points => (stops.push(points.map(p => p.checkpoint)), true);
  foe.token.x = 5000;
  const map = { point: c => ({ x: c.j * 100, y: c.i * 100 }), wet: () => false, size: { w: 1, h: 1 } },
    route = { cells, stop: 3, mode: "walk", map };
  hero.token.movementAction = "walk";
  await walk(hero.token, route);
  fake.SETTINGS.smoothWalk = false;
  await walk(hero.token, route);
  delete fake.SETTINGS.smoothWalk;
  assert.deepEqual(stops, [
    [false, true],
    [true, true]
  ]);
});

test("a torch comes out of the inventory, burns down, and Undo gives it back", async () => {
  const { registerLights, paysByBurning } = await import("../scripts/foundry/environment.mjs"),
    { act } = await import("../scripts/foundry/authority.mjs"),
    { token } = hero,
    dark = { bright: 0, dim: 0 };
  Object.assign(token, {
    documentName: "Token",
    light: dark,
    flags: {},
    toObject: () => ({ light: { ...token.light } }),
    update: async data => {
      token.light = data.light;
      token.flags["arc-core"] = { light: data["flags.arc-core.light"] };
    }
  });
  // Lights are changed at the GM.
  game.user = Object.assign(player("gm"), { isGM: true, isSelf: true });
  game.users = Object.assign([game.user], { activeGM: game.user });
  game.combat = null;
  game.time = { worldTime: 100 };
  game.scenes = [{ tokens: [token] }];
  registerLights();
  const torch = fake.giveItem(hero, "torch", { type: "consumable", system: { quantity: 2 } }),
    lamp = fake.giveItem(hero, "lamp", { type: "equipment", system: { quantity: 1 } }),
    shines = () => token.light.dim > 0,
    settle = () => new Promise(r => setTimeout(r, 20)),
    offered = () => uiApi.lights(token).map(l => [l.item.name, l.lit, l.left]);
  assert.equal(paysByBurning({ item: torch, type: "utility" }), true);
  assert.equal(paysByBurning({ item: lamp, type: "utility" }), false);
  await uiApi.light(token, torch);
  assert.deepEqual([torch.system.quantity, shines()], [1, true]);
  const glow = () => hero.effects.filter(e => e.flags?.["arc-core"]?.light);
  assert.deepEqual(
    glow().map(e => [e.name, e.img, e.duration.value]),
    [[torch.name, torch.img, 3600]],
    "it shows on the token, with the time it has"
  );
  assert.equal(offered()[0].length, 3);
  await uiApi.light(token, torch);
  assert.deepEqual([torch.system.quantity, shines()], [1, false], "putting it out costs nothing");
  assert.equal(glow().length, 0);
  await uiApi.light(token, torch);
  assert.deepEqual([torch.system.quantity, shines()], [0, true]);
  assert.deepEqual(offered()[0].slice(1), [true, 0], "the last one can still be put out");
  Hooks.callAll("updateWorldTime", 3699);
  await settle();
  assert.equal(shines(), true);
  Hooks.callAll("updateWorldTime", 3700);
  await settle();
  assert.equal(shines(), false);
  assert.equal(glow().length, 0);
  assert.deepEqual(
    offered().map(l => l[0]),
    [lamp.name],
    "none left: it is not offered"
  );
  await uiApi.light(token, torch);
  assert.equal(shines(), false);
  await torch.update({ "system.quantity": 1 });
  await uiApi.light(token, torch);
  assert.equal(torch.system.quantity, 0);
  const card = { uuid: "ChatMessage.t", flags: { "arc-core": { result: posted.at(-1) } }, system: {} };
  card.update = async () => card;
  fake.docs.set(card.uuid, card);
  assert.equal(await act("undo", { message: card.uuid }), true);
  assert.deepEqual([torch.system.quantity, shines(), glow().length], [1, false, 0]);
  await uiApi.light(token, torch);
  assert.equal(shines(), true);
  const [effect] = glow();
  await effect.delete();
  Hooks.callAll("deleteActiveEffect", effect);
  await settle();
  assert.equal(shines(), false, "ending the effect puts it out");
  await torch.update({ "system.quantity": 1 });
  await uiApi.light(token, torch);
  assert.equal(shines(), true);
  Hooks.callAll("deleteItem", torch);
  await settle();
  assert.equal(shines(), false, "it left the sheet");
  await uiApi.light(token, lamp);
  assert.deepEqual([lamp.system.quantity, shines()], [1, true]);
});
