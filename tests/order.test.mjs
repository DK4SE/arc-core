/**
 * The order in which things happen, shuffled: two screens that change one creature at once, answers that come late,
 * clicks that come twice. Whatever the order, nothing is lost and nothing is paid for twice.
 * A failure names its seed: SEED=<n> node --test tests/order.test.mjs plays that order again.
 */
import test from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
import { onScreenOf, sitDown } from "./as-player.mjs";
import { Gate } from "../scripts/engine/gate.mjs";
import { Lessons } from "../scripts/engine/lessons.mjs";
const { creature, giveItem, newScene, player, sleep } = fake;
const { act } = await import("../scripts/foundry/authority.mjs");
// A second screen has lanes and answers of its own, so it is a second copy of the module.
const gmScreen = await import("../scripts/foundry/authority.mjs?gm");
const { keepPromises, plan, promise, kept } = await import("../scripts/foundry/harm.mjs");
const { finishUse } = await import("../scripts/foundry/progress.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");

const ID = "arc-core",
  FIRST = Number(process.env.SEED ?? 1),
  ORDERS = process.env.SEED ? 1 : 40;
function chance(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A player and a GM at two screens, with one creature of the player between them. The server takes its time. */
function twoScreens(next = () => 0) {
  const me = player("me"),
    gm = { id: "gm", name: "GM", active: true, isGM: true, isSelf: false, targets: new Set() },
    scene = newScene(),
    late = () => sleep(next() * 4);
  sitDown(me, gm, scene);
  gm.query = async (query, payload) => {
    await late();
    const answer = await onScreenOf(gm, () => gmScreen.handleAct(structuredClone(payload), { user: me }));
    await late();
    return answer;
  };
  const target = creature("Target", { owner: me, scene, hp: 200 });
  target.applyDamage = async function (parts) {
    const { hp } = this.system.attributes,
      now = hp.value;
    await late();
    hp.value = now - parts.reduce((n, p) => n + p.value, 0);
  };
  canvas.scene.tokens = scene.tokens;
  return { me, gm, target, late, atTheGM: (op, payload) => onScreenOf(gm, () => gmScreen.act(op, payload)) };
}
const hp = actor => actor.system.attributes.hp.value,
  hits = (actor, value, more = {}) => ({ actor: actor.uuid, parts: [{ value, type: "fire" }], ...more });

test(`${ORDERS} orders: two screens that hurt one creature at once lose nothing`, async () => {
  for (let seed = FIRST; seed < FIRST + ORDERS; seed++) {
    const next = chance(seed),
      { target, late, atTheGM } = twoScreens(next),
      wounds = Array.from({ length: 6 }, () => 1 + Math.floor(next() * 9));
    await Promise.all(
      wounds.map(async (value, i) => {
        await late();
        await (i % 2 ? atTheGM : act)("damage", hits(target, value));
      })
    );
    const lost = wounds.reduce((a, b) => a + b, 0);
    assert.equal(hp(target), 200 - lost, `SEED=${seed}: ${wounds.join(", ")}`);
  }
});
test("the last use of something goes to one of two that ask for it", async () => {
  for (let seed = FIRST; seed < FIRST + ORDERS; seed++) {
    const next = chance(seed),
      { target, late, atTheGM } = twoScreens(next),
      luck = giveItem(target, "luck", { uses: 1 }),
      update = luck.update;
    luck.update = async data => (await late(), update(data));
    const spend = ask => ask("item", { uuid: luck.uuid, path: "system.uses.spent", delta: 1 }),
      answers = await Promise.all([spend(act), spend(atTheGM)]);
    assert.deepEqual(answers.map(a => a.why ?? "paid").sort(), ["STALE", "paid"], `SEED=${seed}`);
    assert.equal(luck.system.uses.spent, 1);
  }
});
test("what was decided on other Hit Points is refused", async () => {
  const { target } = twoScreens();
  const expect = { value: 200, temp: 0 };
  assert.equal((await act("damage", hits(target, 5, { expect }))).now, 195);
  assert.equal((await act("damage", hits(target, 5, { expect }))).why, "STALE");
  assert.equal(hp(target), 195);
});

/* One use at a time */

test("the second of two clicks waits, and is told what came before it", async () => {
  const gate = new Gate({ brief: 20, patience: 60 });
  assert.equal(gate.enter("hero", "sword"), null);
  const second = gate.enter("hero", "bow");
  assert.ok(second instanceof Promise);
  assert.equal(gate.enter("other", "axe"), null, "somebody else need not wait");
  gate.leave("hero");
  assert.equal(await second, "sword");
  assert.equal(gate.enter("hero", "bow"), null);
  ["hero", "other"].forEach(key => gate.leave(key));
});
test("a use that never says a word does not block the next one for ever", async () => {
  const gate = new Gate({ brief: 10, patience: 60 });
  gate.enter("hero", "refused");
  const began = performance.now();
  await gate.enter("hero", "next");
  assert.ok(performance.now() - began < 55, "the short wait");
  gate.enter("hero", "slow");
  gate.confirm("hero");
  const later = performance.now();
  await gate.enter("hero", "next");
  assert.ok(performance.now() - later > 40, "one that is being paid for gets more time");
});

/* First the list, then the Hit Points */

test("the list is made for everyone before anyone is hurt, and is on the card meanwhile", async () => {
  const { target, me } = twoScreens(),
    other = creature("Other", { owner: me, scene: target.token.parent, hp: 30 }),
    log = new Log(),
    seen = [];
  log.secure = () => void seen.push(structuredClone(log.plan));
  const entries = [target, other].map(target => ({ target, amounts: [{ value: 8, type: "fire" }], multiplier: 1 })),
    list = await plan(entries, {}, log);
  assert.equal(hp(target), 200, "nobody is hurt yet");
  const promises = await promise(list, {}, log);
  assert.deepEqual(
    seen[0].map(e => [e.actor, e.expect.value]),
    [
      [target.uuid, 200],
      [other.uuid, 30]
    ]
  );
  kept(promises[0], log);
  assert.deepEqual(
    log.plan.map(e => e.actor),
    [other.uuid]
  );
});
test("an interrupted use is finished for those left out, once, and only if nothing has changed since", async () => {
  const { target, me } = twoScreens(),
    other = creature("Other", { owner: me, scene: target.token.parent, hp: 30 }),
    entry = (actor, value) => hits(actor, 8, { multiplier: 1, ignore: [], by: null, expect: { value, temp: 0 } });
  const result = { state: "interrupted", plan: [entry(target, 200), entry(other, 25)], lines: [], journal: [] },
    message = { flags: { [ID]: { result } } };
  message.update = async changes => {
    for (const [path, value] of Object.entries(changes)) message.flags[ID].result[path.split(".").at(-1)] = value;
  };
  const followed = [];
  const finish = () => finishUse(message, async target => void followed.push(target.name));
  await Promise.all([finish(), finish()]);
  assert.equal(hp(target), 192);
  assert.equal(hp(other), 30, "it has been healed meanwhile");
  assert.deepEqual(followed, ["Target"]);
  assert.match(message.flags[ID].result.lines.at(-1).text, /changed since/);
  assert.equal(message.flags[ID].result.journal.length, 1, "Undo can take it back");
});
test("a creature that is gone does not stop the others", async () => {
  const { target } = twoScreens(),
    log = new Log();
  await keepPromises([hits({ uuid: "Actor.gone" }, 3), hits(target, 3)], log, async () => {});
  assert.equal(hp(target), 197);
});

/* What the engine learns */

const entry = (status, more = {}) => ({ rule: "smite", name: "Smite", status, ...more });
test("it points at what fails, at what people take back, and at what never acts", () => {
  const lessons = new Lessons("1"),
    use = (title, entries = [], status = "done") => lessons.learn({ kind: "use", title, status, entries });
  for (let n = 0; n < 4; n++) use("Fireball");
  assert.deepEqual(lessons.report(), []);
  for (let n = 0; n < 3; n++) lessons.undone("Fireball");
  use("Web", [entry("failed", { reason: "ERROR" })], "failed");
  for (let n = 0; n < 50; n++) use("Sword", [{ rule: "idle", name: "Idle", status: "discarded", reason: "CONDITION" }]);
  assert.deepEqual(
    lessons.report().map(l => l.about),
    ["Web", "Smite", "Fireball", "Idle"]
  );
});
test("it is kept from one session to the next, but not for another version, and does not grow for ever", () => {
  const lessons = new Lessons("1");
  for (let n = 0; n < 400; n++) lessons.learn({ kind: "use", title: `Item ${n}`, status: "done", entries: [] });
  assert.equal(Object.keys(lessons.uses).length, 300);
  const saved = structuredClone(lessons.toJSON());
  assert.ok(new Lessons("1", saved).uses["Item 399"]);
  assert.deepEqual(new Lessons("2", saved).uses, {});
});

/* The whole way, with the order in which dnd5e does things */

const { book } = await import("../scripts/shared.mjs");
(await import("../scripts/content/index.mjs")).registerAll(book);
fake.usePrepare((await import("../scripts/foundry/attack.mjs")).prepareAttack);
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { refusals } = await import("../scripts/foundry/legality.mjs");
const { registerGate } = await import("../scripts/foundry/gate.mjs");
/** What dnd5e does between the click and us: it asks, takes the cost, and writes the card. */
async function click(activity, usage = {}) {
  usage = { ...usage, arc: { ...usage.arc } };
  if (refusals(activity).length && !usage.arc.quick) return;
  if (!Hooks.call("dnd5e.preActivityConsumption", activity, usage)) return;
  Hooks.callAll("dnd5e.activityConsumption", activity, usage);
  await sleep(15);
  return new Flow(activity, { usage: { arc: { ...usage.arc, targets: [activity.aim] } } }).run();
}
const again = [];
registerGate((activity, usage) => void again.push(click(activity, { ...usage, arc: { ...usage.arc, quick: true } })));
function duel(features = [], more = {}) {
  Object.assign(fake.SETTINGS, { enabled: true, economy: true, legality: true, promptSeconds: 0 });
  Object.defineProperty(game, "user", {
    configurable: true,
    writable: true,
    value: { isGM: true, targets: new Set() }
  });
  fake.newCombat();
  again.length = 0;
  const me = player("me"),
    scene = newScene();
  fake.usersAre(me);
  const hero = creature("Hero", { owner: me, scene, hp: 50, features, ...more }),
    foe = creature("Foe", { x: 100, side: -1, type: "npc", scene, hp: 200 });
  const { combat } = game;
  combat.combatants = [hero, foe].map(actor => ({ actor, tokenId: actor.token.id }));
  combat.turns = combat.combatants;
  combat.combatant = combat.combatants[0];
  const weapon = giveItem(hero, "longsword", {
    type: "weapon",
    system: { equipped: true, properties: new Set(), range: {}, description: { value: "" } }
  });
  return { hero, foe, sword: Object.assign(fake.activity(weapon, { Flow }), { aim: foe.uuid }) };
}
for (const gap of [0, 5, 10])
  test(`a double click ${gap} ms apart is one attack`, async () => {
    const { sword } = duel(),
      first = click(sword);
    await sleep(gap);
    await Promise.all([first, click(sword)]);
    await sleep(5);
    await Promise.all(again);
    assert.equal(sword.rolled.length, 1);
  });
test("with Extra Attack the second click is the second attack, once the first is paid for", async () => {
  const { sword } = duel(["extra-attack"], { classes: { fighter: 5 } });
  await Promise.all([click(sword), click(sword), click(sword)]);
  await sleep(60);
  await Promise.all(again);
  assert.equal(sword.rolled.length, 2);
});
test("damage that could not be written gives the action back", async () => {
  const { hero, foe, sword } = duel();
  const cards = new Map();
  ChatMessage.implementation.create = async data => {
    const card = {
      id: "card",
      uuid: "ChatMessage.card",
      documentName: "ChatMessage",
      isOwner: true,
      system: {},
      ...data
    };
    card.update = async changes =>
      void foundry.utils.mergeObject(
        card.flags[ID].result,
        Object.fromEntries(Object.entries(changes).map(([k, v]) => [k.split(".").at(-1), v]))
      );
    fake.docs.set(card.uuid, card);
    cards.set(card.id, card);
    return card;
  };
  foe.applyDamage = async () => {
    throw new Error("the server said no");
  };
  await assert.rejects(click(sword), /server said no/);
  assert.equal(hp(foe), 200);
  assert.ok(!fake.spent(hero, "action"), "the action is there again");
  assert.match(JSON.stringify(cards.get("card").flags[ID].result.lines), /given back/);
});
