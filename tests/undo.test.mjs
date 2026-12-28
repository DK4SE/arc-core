/** Undo, uses that are cancelled or cut short, and what the GM's screen accepts from players. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { sleep, player, creature, giveItem, affect, newScene, usersAre, spent, docs, newCombat } = fake;
const { book, executor } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { act, handleAct, markUsed } = await import("../scripts/foundry/authority.mjs");
const { happen, paidBefore } = await import("../scripts/foundry/happen.mjs");
const { findInterrupted, repeatUse } = await import("../scripts/foundry/progress.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
fake.SETTINGS.enabled = true;

const ID = "arc-core";
/** Waits for it, however busy the computer is. */
async function until(done) {
  for (let tries = 0; !done() && tries < 200; tries++) await sleep(20);
}
let scene, me, h, f;
beforeEach(() => {
  scene = newScene();
  newCombat();
  me = player("me");
  usersAre(me);
  game.messages = [];
  game.user = { id: "gm", name: "GM", isGM: true, targets: new Set() };
  h = creature("Hero", { x: 0, owner: me, scene, hp: 50 });
  f = creature("Foe", { x: 100, side: -1, type: "npc", scene, hp: 50 });
  game.combat.combatants = [{ actor: h }, { actor: f }];
});
let n = 0;
/** A chat card that keeps what is written on it. */
function card(data = {}, author = me) {
  const message = {
    id: `m${++n}`,
    uuid: `ChatMessage.m${n}`,
    documentName: "ChatMessage",
    isOwner: true,
    author,
    get isAuthor() {
      return this.author === game.user;
    },
    system: {},
    flags: {},
    ...data
  };
  message.update = async changes => {
    for (const [path, value] of Object.entries(changes)) {
      const keys = path.split("."),
        last = keys.pop();
      // Foundry merges objects into what is there.
      foundry.utils.mergeObject(
        keys.reduce((o, k) => (o[k] ??= {}), message),
        { [last]: value }
      );
    }
    return message;
  };
  docs.set(message.uuid, message);
  game.messages.push(message);
  return message;
}
ChatMessage.implementation.create = async data => card(data, game.user);
const resultOf = message => message.flags[ID].result;
const undo = (message, more) => act("undo", { message: message.uuid, ...more });
const journal = (...entries) => card({ flags: { [ID]: { result: { lines: [{ text: "x" }], journal: entries } } } });
const sword = (options = {}) =>
  fake.activity(giveItem(h, "longsword", { type: "weapon", system: { equipped: true, properties: new Set() } }), {
    Flow,
    ...options
  });
const use = (activity, message, usage = {}) =>
  new Flow(activity, { usage: { arc: { targets: [f.uuid] }, ...usage }, results: { message } });

test("Undo gives back Hit Points, the action, and what dnd5e took", async () => {
  const a = sword(),
    refunds = [];
  a.refund = async deltas => refunds.push(deltas);
  const m = card({ system: { deltas: { actor: [{ keyPath: "system.spells.spell1.value", delta: -1 }] } } });
  await use(a, m).run();
  assert.equal(f.system.attributes.hp.value, 45);
  assert.equal(spent(h, "action"), true);
  assert.equal(await undo(m), true);
  assert.equal(f.system.attributes.hp.value, 50);
  assert.equal(spent(h, "action"), false);
  assert.equal(refunds.length, 1);
  assert.equal(m.system.deltas, null);
  assert.equal(await undo(m), false, "only once");
  assert.equal(refunds.length, 1);
});

test("Undo of an Opportunity Attack and of a readied one gives back the Reaction, also after a miss", async () => {
  for (const how of ["opportunity", "readied"]) {
    const m = card();
    await use(sword({ d20: 1 }), m, { arc: { targets: [f.uuid], reaction: true, [how]: true } }).run();
    assert.equal(spent(h, "reaction"), true, how);
    assert.equal(spent(h, "action"), false, how);
    assert.equal(await undo(m), true);
    assert.equal(spent(h, "reaction"), false, how);
  }
});
test("Undo that keeps the cost: before a use is repeated", async () => {
  const a = sword();
  a.refund = async () => assert.fail("nothing to give back");
  const m = card({ system: { deltas: { actor: [{ keyPath: "x", delta: -1 }] } } });
  await use(a, m).run();
  await undo(m, { keepCost: true });
  assert.equal(f.system.attributes.hp.value, 50);
  assert.equal(spent(h, "action"), true);
});

test("Undo returns an effect that a newer one replaced", async () => {
  const data = charges => ({
    name: "Hex",
    flags: { [ID]: { charges, effect: { source: "hex", origin: h.uuid } } }
  });
  await act("effect", { actor: f.uuid, data: data(1) });
  const second = await act("effect", { actor: f.uuid, data: data(2) });
  assert.deepEqual(
    f.effects.map(e => e.flags[ID].charges),
    [2]
  );
  await undo(journal(second));
  assert.deepEqual(
    f.effects.map(e => e.flags[ID].charges),
    [1]
  );
});

test("an immune creature keeps the effect it had", async () => {
  const data = {
    name: "Fear",
    statuses: ["frightened"],
    flags: { [ID]: { effect: { source: "fear", origin: h.uuid } } }
  };
  await act("effect", { actor: f.uuid, data });
  f.system.traits.ci.value = new Set(["frightened"]);
  assert.equal((await act("effect", { actor: f.uuid, data })).immune, true);
  assert.equal(f.effects.length, 1);
});

test("Undo puts a mark back as it was, unless something marked it again", async () => {
  await markUsed(h, "action");
  const surge = await act("mark", { actor: h.uuid, key: "action", stamp: null });
  assert.equal(spent(h, "action"), false);
  await undo(journal(surge));
  assert.equal(spent(h, "action"), true);
  const old = await markUsed(h, "bonus");
  game.combat.round = 3;
  await markUsed(h, "bonus");
  await undo(journal(old));
  assert.equal(h.flags[ID].spent.bonus, "c:3:0");
});

test("Undo gives back Concentration and what it held", async () => {
  await affect(f, "hold-person", h);
  await affect(h, "concentration", h);
  const [held] = f.effects,
    [spell] = h.effects;
  held.parent = f;
  spell.getDependents = () => [held];
  h.concentration = { effects: new Set([spell]) };
  h.endConcentration = async () => {
    await held.delete();
    await spell.delete();
    return [spell];
  };
  const entry = await act("endConcentration", { actor: h.uuid });
  assert.deepEqual([h.effects.length, f.effects.length], [0, 0]);
  await undo(journal(entry));
  assert.deepEqual([h.effects.length, f.effects.length], [1, 1]);
});

test("a part that cannot be taken back is told, and the others are still done", async () => {
  f.system.attributes.hp.value = 40;
  const m = journal(
    { op: "hp", actor: f.uuid, value: -10, temp: 0 },
    { op: "hp", actor: "Actor.gone", value: -5, temp: 0 }
  );
  assert.equal(await undo(m), true);
  assert.equal(f.system.attributes.hp.value, 50);
  assert.equal(resultOf(m).missed, 1);
});

test("ammunition comes back", async () => {
  const arrows = giveItem(h, "arrow", { system: { quantity: 20 } }),
    bow = sword({ kind: "ranged" }),
    roll = bow.rollAttack;
  h.items.get = id => h.items.find(i => i.id === id);
  bow.rollAttack = async config => {
    Hooks.callAll("dnd5e.rollAttack", [], { subject: bow, ammoUpdate: { id: "arrow", quantity: 19 } });
    arrows.system.quantity = 19;
    return roll(config);
  };
  const m = card();
  await use(bow, m).run();
  await undo(m);
  assert.equal(arrows.system.quantity, 20);
});

test("cancelled after the roll: the damage is taken back, the action stays spent", async () => {
  const m = card(),
    flow = use(sword(), m),
    off = executor.on("effect", (data, action) => action.cancel("stop", { undo: true }), { source: "test" }),
    late = executor.on("follow", (data, action) => action.cancel("stop", { undo: true }), { source: "test" });
  await flow.run();
  off();
  late();
  assert.equal(f.system.attributes.hp.value, 50);
  assert.equal(resultOf(m).undone, true);
  assert.equal(spent(h, "action"), true);
});

test("an error halfway still leaves a card that can be undone", async () => {
  const m = card(),
    flow = use(sword(), m);
  flow.follow = async () => {
    throw new Error("broken");
  };
  await assert.rejects(flow.run(), /broken/);
  assert.match(resultOf(m).lines.at(-1).text, /error/);
  await undo(m);
  assert.equal(f.system.attributes.hp.value, 50);
});

test("a use cut short: the card is saved on the way, undone and repeated at no cost", async () => {
  const a = sword(),
    m = card({}, game.user),
    off = executor.on("follow", () => sleep(1500), { source: "test" });
  const running = use(a, m).run();
  await until(() => m.flags?.[ID]?.result?.state === "open");
  const saved = structuredClone(resultOf(m));
  await running;
  off();
  // As it was when the page was reloaded.
  m.flags[ID].result = saved;
  await findInterrupted();
  assert.equal(resultOf(m).state, "interrupted");
  a.item.isOwner = true;
  a.use = async usage => ((a.usage = usage), {});
  await repeatUse(m);
  assert.equal(f.system.attributes.hp.value, 50);
  assert.equal(a.usage.consume, false);
  assert.deepEqual(a.usage.arc.targets, [f.uuid]);
  assert.equal(spent(h, "action"), true);
});

test("a turn cut short leaves a card too, and one card only when it ends well", async () => {
  const work = async log => {
    log.did(await act("damage", { actor: f.uuid, parts: [{ value: 7, type: "fire" }] }));
    log.note("Foe takes 7 damage");
    await sleep(450);
  };
  const running = happen("turnStart", { actor: f, title: "Start of turn" }, work);
  await sleep(400);
  assert.equal(game.messages.length, 1);
  assert.equal(resultOf(game.messages[0]).state, "open");
  assert.equal(resultOf(game.messages[0]).journal.length, 1);
  const { card: made } = await running;
  assert.equal(game.messages.length, 1);
  assert.equal(made, game.messages[0]);
  assert.equal(resultOf(made).state, "done");
});

test("the GM closes the cards of a player who left, and nobody else's", async () => {
  game.users.activeGM = { isSelf: true };
  const other = player("other"),
    [mine, theirs] = [me, other].map(author => card({ flags: { [ID]: { result: { state: "open" } } } }, author));
  me.active = false;
  await findInterrupted(me);
  assert.deepEqual([resultOf(mine).state, resultOf(theirs).state], ["interrupted", "open"]);
});

test("the GM does a request that comes twice only once", async () => {
  const request = { id: "r1", op: "damage", payload: { actor: h.uuid, parts: [{ value: 5, type: "fire" }] } };
  const [a, b] = await Promise.all([handleAct(request, { user: me }), handleAct(request, { user: me })]);
  assert.equal(a, b);
  assert.equal(h.system.attributes.hp.value, 45);
});

test("a player asks again when the GM does not answer in time", async () => {
  const gm = { name: "GM", active: true, isGM: true, asked: [] };
  gm.query = async (name, request) => {
    gm.asked.push(request);
    game.user.isGM = true;
    const answer = await handleAct(request, { user: me });
    game.user.isGM = false;
    if (gm.asked.length === 1) throw new Error("timed out");
    return answer;
  };
  game.users.activeGM = gm;
  game.user.isGM = false;
  f.isOwner = false;
  const entry = await act("damage", { actor: f.uuid, parts: [{ value: 5, type: "fire" }] });
  assert.equal(gm.asked.length, 2);
  assert.equal(entry.value, -5);
  assert.equal(f.system.attributes.hp.value, 45);
});

test("what the GM refuses to a player", async () => {
  me.viewedScene = "here";
  const far = newScene(),
    stranger = creature("Stranger", { side: -1, scene: far, hp: 50 }),
    parts = [{ value: 5, type: "fire" }];
  game.scenes = new Map([["here", scene]]);
  const ask = (op, payload) => handleAct({ op, payload }, { user: me });
  assert.equal(await ask("damage", { actor: stranger.uuid, parts }), null);
  assert.equal(stranger.system.attributes.hp.value, 50);
  assert.ok(await ask("damage", { actor: f.uuid, parts }), "on the same scene");
  assert.equal(await ask("hp", { actor: f.uuid, value: "a lot" }), null);
  assert.equal(await ask("damage", { actor: f.uuid, parts: [{ value: "x" }] }), null);
  const notMine = card({ flags: { [ID]: { result: { journal: [] } } } }, player("other"));
  assert.equal(await ask("undo", { message: notMine.uuid }), null);
  const forged = journal({ op: "hp", actor: stranger.uuid, value: 50, temp: 0 });
  assert.equal(await ask("undo", { message: forged.uuid }), null);
  assert.equal(stranger.system.attributes.hp.value, 50);
  assert.equal(await handleAct({ op: "constructor", payload: {} }, { user: me }), null);
});

test("two changes to one creature at once are both counted", async () => {
  const hit = value => act("damage", { actor: f.uuid, parts: [{ value, type: "fire" }] });
  await Promise.all([hit(5), hit(6), hit(7)]);
  assert.equal(f.system.attributes.hp.value, 32);
});
/* What dnd5e does beside the use */

test("Undo of the last potion: the item comes back first, then what it healed is taken back", async () => {
  const potion = giveItem(h, "potion", { type: "consumable" }),
    a = fake.activity(potion, { Flow, type: "utility" }),
    refunds = [];
  a.refund = async deltas => refunds.push(deltas);
  // As dnd5e names them.
  a.uuid = `${h.uuid}.Item.potion.Activity.a`;
  const m = card({
    system: { deltas: { deleted: [{ _id: "potion", name: "Potion" }] } },
    flags: { [ID]: { result: { lines: [{ text: "x" }], journal: [], activity: a.uuid } } }
  });
  const made = [],
    before = h.createEmbeddedDocuments;
  h.createEmbeddedDocuments = async (type, list, options) => {
    made.push([type, list[0].name, options.keepId]);
    docs.set(a.uuid, a);
    return list;
  };
  assert.equal(await undo(m), true);
  h.createEmbeddedDocuments = before;
  assert.deepEqual(made, [["Item", "Potion", true]]);
  assert.equal(refunds.length, 1);
  assert.ok(!resultOf(m).missed);
});
test("Undo takes back the Prone that came with Unconscious", async () => {
  const before = f.createEmbeddedDocuments;
  // dnd5e adds it in the same breath.
  f.createEmbeddedDocuments = (type, list, options) =>
    before.call(f, type, [...list, { name: "Prone", statuses: ["prone"] }], options);
  const done = await act("effect", { actor: f.uuid, data: { name: "Asleep", statuses: ["unconscious"], flags: {} } });
  f.createEmbeddedDocuments = before;
  assert.equal(f.effects.length, 2);
  assert.equal(done.came.length, 1);
  await undo(journal(done));
  assert.equal(f.effects.length, 0);
});
test("Undo takes away what a use put on the map, and only that", async () => {
  const gone = [],
    token = (id, flags) => {
      const t = { uuid: `Token.${id}`, actor: { flags }, delete: async () => gone.push(id) };
      docs.set(t.uuid, t);
      return { op: "summon", uuid: t.uuid };
    };
  const m = journal(token("spirit", { dnd5e: { summon: { origin: "x" } } }), token("hero", {}));
  await undo(m);
  assert.deepEqual(gone, ["spirit"]);
  assert.ok(!resultOf(m).missed);
});
test("one Undo for an item that stands for an action: what it does, its price, and what dnd5e took", async () => {
  const lamp = fake.activity(giveItem(h, "lamp", { type: "consumable" }), { Flow, type: "utility" }),
    refunds = [];
  lamp.refund = async deltas => refunds.push(deltas);
  const own = card({ system: { deltas: { item: { oil: [{ keyPath: "system.uses.spent", delta: 1 }] } } } }),
    pay = async log => log.did(await act("hp", { actor: h.uuid, lose: 3 })),
    light = () =>
      happen("action", { actor: h, title: "Lamp" }, async log => {
        // Something else happens to it on the way, as when it moves.
        await happen("move", { actor: h, title: "Move" }, async () => {});
        log.note("It burns.", "fire");
      });
  const before = h.system.attributes.hp.value;
  const { card: shown } = await paidBefore(h, { card: own.uuid, activity: lamp.uuid }, pay, light);
  assert.ok(resultOf(shown).journal.length, "the price is on the card of the action");
  assert.equal(await undo(shown), true);
  assert.equal(h.system.attributes.hp.value, before);
  assert.equal(refunds.length, 1);
  // The bill is for that action only.
  const next = await light();
  assert.ok(!resultOf(next.card).journal?.length);
  assert.ok(!resultOf(next.card).price);
});
