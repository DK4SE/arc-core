/** Reach, disguise and things made: Distant Spell, Redirect Attack, Goodberry, the Ring of Invisibility, Plant Growth. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, giveItem, newScene, newCombat, player, usersAre, posted, spent, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { rangeOf } = await import("../scripts/foundry/aim.mjs");
const { basicAction, offered } = await import("../scripts/foundry/basic-actions.mjs");
const { lightAt, obscured } = await import("../scripts/foundry/sight.mjs");
const { act } = await import("../scripts/foundry/authority.mjs");
const undo = message => act("undo", { message: message.uuid });
const { plan } = await import("../scripts/foundry/walk.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false, light: true });
CONFIG.DND5E.conditionTypes ??= {};

let scene, hero, foe, me;
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  canvas.scene.regions = [];
  scene.regions = [];
  newCombat();
  usersAre((me = player("me", { wants: /./ })));
  FakeRoll.next = [];
  posted.length = 0;
  hero = creature("Hero", { scene, hp: 40, owner: me });
  foe = creature("Foe", { side: -1, x: 100, scene, type: "npc", hp: 40 });
});
/** A chat card that keeps what is written on it, for Undo. */
let cards = 0;
const card = () => {
  const message = { id: `m${++cards}`, uuid: `ChatMessage.m${cards}`, documentName: "ChatMessage", isOwner: true };
  Object.assign(message, { isAuthor: true, author: me, system: {}, flags: {} });
  message.update = async changes => {
    for (const [path, value] of Object.entries(changes)) {
      const keys = path.split("."),
        last = keys.pop();
      foundry.utils.mergeObject(
        keys.reduce((o, k) => (o[k] ??= {}), message),
        { [last]: value }
      );
    }
    return message;
  };
  fake.docs.set(message.uuid, message);
  return message;
};
const run = async (activity, targets, message = card()) => {
  await new Flow(activity, { usage: { arc: { targets: targets.map(t => t.uuid) } }, results: { message } }).run();
  return message;
};
const sorcerer = left => {
  const points = giveItem(hero, "font-of-magic", { system: { uses: { value: left, max: 5, spent: 5 - left } } });
  giveItem(hero, "distant-spell");
  return points;
};
const bolt = range => {
  const item = giveItem(hero, "fire-bolt", { type: "spell", system: { level: 0 } });
  return Object.assign(fake.activity(item, { Flow, kind: "ranged", damage: "1d10", damageType: "fire" }), { range });
};
const area = (spell, on = () => true) => {
  const uuid = `Item.${spell}`;
  fake.docs.set(uuid, { identifier: spell, system: { identifier: spell } });
  const region = { flags: { dnd5e: { item: uuid } }, behaviors: [], testPoint: on };
  canvas.scene.regions.push(region);
  scene.regions = canvas.scene.regions;
  return region;
};

test("Distant Spell doubles the range, or makes Touch 30 feet, while a point is left", () => {
  const points = sorcerer(1);
  assert.equal(rangeOf(bolt({ value: 60, units: "ft" })).far, 120);
  assert.equal(rangeOf(bolt({ units: "touch" })).far, 30);
  Object.assign(points.system.uses, { value: 0, spent: 5 });
  assert.equal(rangeOf(bolt({ value: 60, units: "ft" })).far, 60);
});
test("Distant Spell is paid for only when a target is beyond the range", async () => {
  const points = sorcerer(3),
    spell = bolt({ value: 60, units: "ft" });
  await run(spell, [foe]);
  assert.equal(points.system.uses.spent, 2);
  foe.token.x = 1800;
  await run(spell, [foe]);
  assert.equal(points.system.uses.spent, 3);
});

const strike = d20 => fake.activity(giveItem(hero, "longsword", { type: "weapon" }), { Flow, d20 });
test("Redirect Attack: the ally takes the place and the blow, and Undo puts both back", async () => {
  giveItem(foe, "redirect-attack");
  foe.testUserPermission = u => u === me;
  const ally = creature("Ally", { side: -1, x: 200, scene, type: "npc", hp: 40 });
  ally.system.traits.size = "sm";
  const message = await run(strike(15), [foe]);
  assert.deepEqual([foe.token.x, ally.token.x], [200, 100]);
  assert.equal(foe.system.attributes.hp.value, 40);
  assert.ok(ally.system.attributes.hp.value < 40);
  assert.equal(spent(foe), true);
  assert.equal(await undo(message), true);
  assert.deepEqual([foe.token.x, ally.token.x], [100, 200]);
  assert.equal(ally.system.attributes.hp.value, 40);
});
test("Redirect Attack: the ally's own Armor Class counts, and a Large one is no decoy", async () => {
  giveItem(foe, "redirect-attack");
  foe.testUserPermission = u => u === me;
  const ally = creature("Ally", { side: -1, x: 200, scene, type: "npc", hp: 40, ac: 18 });
  ally.system.traits.size = "sm";
  await run(strike(15), [foe]);
  assert.deepEqual(
    [foe, ally].map(a => a.system.attributes.hp.value),
    [40, 40]
  );
  ally.system.traits.size = "lg";
  foe.token.x = 100;
  ally.token.x = 200;
  newCombat();
  await run(strike(15), [foe]);
  assert.equal(foe.token.x, 100);
  assert.ok(foe.system.attributes.hp.value < 40);
});

test("Goodberry puts ten berries on the sheet, and Undo takes them away", async () => {
  const made = [],
    before = globalThis.fromUuid;
  hero.createEmbeddedDocuments = async (kind, [data]) => {
    const item = { ...data, uuid: "Item.berries", delete: async () => made.splice(0) };
    fake.docs.set(item.uuid, item);
    made.push(item);
    return [item];
  };
  globalThis.fromUuid = async id =>
    /phbutlMagicalBer/.test(id)
      ? { name: "Magical Berries", toObject: () => ({ _id: "x", name: "Magical Berries", system: { quantity: 1 } }) }
      : before(id);
  try {
    const item = giveItem(hero, "goodberry", { type: "spell", system: { level: 1 } });
    const message = await run(fake.activity(item, { Flow, type: "utility", damage: null }), [hero]);
    assert.deepEqual([made.length, made[0]?.system.quantity], [1, 10]);
    assert.equal(await undo(message), true);
    assert.equal(made.length, 0);
  } finally {
    globalThis.fromUuid = before;
  }
});

test("the Ring of Invisibility: only when attuned, and seen again with a Bonus Action", async () => {
  const ids = () =>
    offered(hero.token)
      .map(([id]) => id)
      .filter(id => id.startsWith("ring"));
  const ring = giveItem(hero, "ring-of-invisibility", {
    type: "equipment",
    system: { equipped: true, attunement: "required", attuned: false }
  });
  assert.deepEqual(ids(), []);
  ring.system.attuned = true;
  assert.deepEqual(ids(), ["ring-vanish"]);
  await basicAction("ring-vanish", hero.token);
  assert.ok(hero.statuses.has("invisible"));
  assert.deepEqual(ids(), ["ring-appear"]);
  await basicAction("ring-appear", hero.token);
  assert.ok(!hero.statuses.has("invisible"));
});

test("Darkness Aura is magical darkness, and the Eversmoking Bottle hides what is inside", () => {
  hero.token.testInsideRegion = () => true;
  area("darkness-aura");
  assert.equal(lightAt(hero.token), "magical");
  canvas.scene.regions.length = 0;
  area("eversmoking-bottle");
  assert.equal(obscured(hero.token), true);
});
test("Plant Growth: 4 feet for each foot, on the ground only", () => {
  hero.token.object = { checkCollision: () => false };
  Object.assign(canvas.tokens, {
    isOccupiedGridSpaceBlocking: () => false,
    isOccupiedGridSpaceDifficult: () => false
  });
  canvas.scene.grid = { ...canvas.scene.grid, isSquare: true, size: 100, distance: 5, units: "ft", diagonals: 0 };
  canvas.dimensions = { sceneRect: { contains: () => true } };
  foe.token.x = 1500;
  area("plant-growth");
  assert.equal(plan(hero.token, { cell: { i: 0, j: 1 } }).feet, 20);
  hero.token.elevation = 10;
  assert.equal(plan(hero.token, { cell: { i: 0, j: 1 } }).feet, 5);
});

const arrow = (damage, d20 = 15) =>
  fake.activity(giveItem(hero, "bow", { type: "weapon" }), {
    Flow,
    d20,
    damage,
    damageType: "piercing",
    kind: "ranged"
  });
test("Whirlwind of Sand: 2 more Armor Class, and sand in the eyes of who is near", async () => {
  giveItem(foe, "whirlwind-of-sand");
  foe.testUserPermission = u => u === me;
  await run(strike(11), [foe]);
  assert.equal(foe.system.attributes.hp.value, 40);
  assert.equal(spent(foe), true);
  assert.ok(hero.statuses.has("blinded"));
  assert.ok(!foe.statuses.has("blinded"));
});
test("Deflect Missile: a weak arrow comes back, a sword does not", async () => {
  giveItem(foe, "deflect-missile");
  foe.testUserPermission = u => u === me;
  hero.nextSaves = [1];
  await run(arrow("1"), [foe]);
  assert.equal(foe.system.attributes.hp.value, 40);
  assert.ok(hero.system.attributes.hp.value < 40);
  newCombat();
  foe.flags = {};
  await run(strike(15), [foe]);
  assert.ok(foe.system.attributes.hp.value < 40);
});
