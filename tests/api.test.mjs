/** The public side: declarative rules, traces, stacking, and what a whole action should leave behind. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, affect, newScene, usersAre, newCombat, posted } = fake;
const { book, executor } = await import("../scripts/shared.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { act } = await import("../scripts/foundry/authority.mjs");
const { translate, translateAll, TRIGGERS, ACTION_TYPES } = await import("../scripts/engine/contract.mjs");
const { metrics, Trace } = await import("../scripts/engine/trace.mjs");
const { content, observe, capabilities } = await import("../scripts/public-api.mjs");
fake.usePrepare(prepareAttack);
CONFIG.DND5E.conditionTypes = {};
Object.assign(fake.SETTINGS, { enabled: true });
const weapon = { type: "weapon", system: { equipped: true } };
let scene, hero, foe;
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  usersAre(player("me"));
  posted.length = 0;
  hero = creature("Hero", { scene, hp: 60 });
  foe = creature("Foe", { side: -1, x: 100, scene, type: "npc", hp: 60 });
});
const strike = async (item, target = foe, how = {}) =>
  new Flow(fake.activity(item, { Flow, ...how }), { usage: { arc: { targets: [target.uuid] } } }).run();
const lines = () => posted.at(-1).lines.map(l => l.text);

test("a declarative rule becomes a block of the engine", () => {
  assert.deepEqual(
    translate({
      trigger: "attack.hit",
      oncePer: "round",
      priority: 3,
      conditions: [{ otherWithin: 5 }],
      actions: [{ type: "condition.apply", condition: "prone" }]
    }).rule,
    { when: "hit", limit: "round", priority: 3, if: { otherWithin: 5 }, do: { status: ["prone"] } }
  );
  assert.deepEqual(translate({ trigger: "attack.critical", actions: [{ type: "movement.push", feet: 10 }] }).rule, {
    when: "hit",
    if: { critical: true },
    do: { push: 10 }
  });
});
test("what cannot be carried out is refused with a reason", () => {
  const why = d => translate(d).wrong.join("; ");
  const push = [{ type: "movement.push", feet: 5 }];
  assert.match(why({ trigger: "nonsense", actions: push }), /unknown trigger/);
  assert.match(why({ trigger: "movement.apply", actions: push }), /use onStage\("move"/);
  assert.match(why({ trigger: "attack.hit", actions: [{ type: "explode" }] }), /unknown action type "explode"/);
  assert.match(why({ trigger: "attack.hit", actions: [{ type: "movement.push" }] }), /push/);
  assert.match(why({ trigger: "attack.hit", actions: push, colour: "red" }), /unknown key "colour"/);
  assert.match(why({ trigger: "attack.hit", actions: push, conditions: [{ moonFull: true }] }), /moonFull/);
  assert.match(why({ trigger: "attack.hit", actions: [...push, ...push] }), /twice/);
  assert.match(why(null), /not a definition/);
});
test("every trigger and action type of the contract works somewhere", () => {
  const sample = {
    condition: "prone",
    formula: "1d4",
    damageType: "fire",
    feet: 5,
    ability: "dex",
    dc: 12,
    item: "x",
    amount: "1",
    text: "hi",
    name: "Hexed"
  };
  for (const type of Object.keys(ACTION_TYPES))
    assert.ok(
      Object.keys(TRIGGERS).some(trigger => translate({ trigger, actions: [{ type, ...sample }] }).rule),
      `${type} fits no trigger`
    );
});
test("content of another module: registered, used, explained and taken back", async () => {
  const done = content.register("my-module", {
    "hammer-blow": { trigger: "attack.hit", actions: [{ type: "condition.apply", condition: "prone" }] },
    broken: { trigger: "attack.hit", actions: [{ type: "explode" }] }
  });
  assert.deepEqual([done.ok, done.registered], [false, ["hammer-blow"]]);
  assert.match(done.wrong[0], /broken: unknown action type "explode"/);
  assert.equal(content.validate({ x: { trigger: "attack.hit", actions: [] } }).ok, false);
  giveItem(hero, "hammer-blow");
  await strike(giveItem(hero, "w", weapon));
  assert.ok(foe.statuses.has("prone"));
  const trace = observe.trace(posted.at(-1).trace);
  assert.ok(trace.entries.some(e => e.rule === "hammer-blow" && e.word === "status" && e.status === "applied"));
  assert.equal(content.unregister("my-module"), true);
  assert.equal(book.has("hammer-blow"), false);
  assert.throws(() => content.register("spells", {}), /uses itself/);
  assert.equal(content.unregister("spells"), false);
  assert.ok(capabilities().triggers.includes("attack.hit"));
});
test("an action type of another module goes through the engine, so Undo knows it", async () => {
  content.addAction("my-module", "zap", {
    type: "formula",
    run: (value, { target }, tools) => tools.damage(target, value, "lightning")
  });
  content.register("my-module", {
    zapper: { trigger: "attack.hit", actions: [{ type: "my-module.zap", value: "3" }] }
  });
  giveItem(hero, "zapper");
  await strike(giveItem(hero, "w", weapon));
  assert.equal(foe.system.attributes.hp.value, 60 - 5 - 3);
  assert.equal(posted.at(-1).journal.filter(e => e.op === "hp").length, 2);
  content.unregister("my-module");
  assert.equal(
    translateAll({ z: { trigger: "attack.hit", actions: [{ type: "my-module.zap", value: "3" }] } }).wrong.length > 0,
    true
  );
});
test("how effects of the same kind add up", async () => {
  const give = stack =>
    act("effect", {
      actor: foe.uuid,
      data: {
        name: "Hexed",
        flags: { "arc-core": { effect: { source: "h", origin: hero.uuid, part: "", stack } } }
      }
    });
  await give();
  await give();
  assert.equal(foe.effects.length, 1);
  assert.equal((await give("keep")).why, "ALREADY");
  await give("multi");
  assert.equal(foe.effects.length, 2);
});
test("damage that another module refuses is told", async () => {
  foe.calculateDamage = parts => ({ amount: parts.reduce((n, p) => n + p.value, 0) });
  foe.applyDamage = async () => {};
  await strike(giveItem(hero, "w", weapon));
  assert.ok(lines().some(l => /did not change/.test(l)));
});
test("nothing is pushed off the map", async () => {
  scene.dimensions = { sceneRect: { contains: x => x < 300 } };
  book.register({ shover: { when: "hit", holder: "use", do: { push: 10 } } });
  await strike(giveItem(hero, "shover", weapon));
  assert.equal(foe.token.x, 200);
  assert.ok(lines().includes("Foe is pushed 5 ft"));
});
test("a trace has a limit, and many of them make a few numbers", () => {
  const trace = new Trace("a", "use");
  for (let i = 0; i < 700; i++) trace.add({ rule: `r${i}`, status: "discarded", reason: "CONDITION" });
  trace.add({ rule: "x", word: "push", status: "failed", reason: "ERROR", executor: "movement" });
  assert.equal(trace.entries.length, 600);
  assert.equal(trace.dropped, 101);
  trace.close("done");
  const small = new Trace("b", "use");
  small.add({ rule: "x", word: "push", status: "failed", reason: "ERROR", executor: "movement" });
  small.time("land", 5);
  small.close("failed");
  const all = metrics([trace, small]);
  assert.deepEqual([all.actions, all.failedActions, all.failures.movement, all.stages.land.p50], [2, 1, 1, 5]);
});

/* Golden: the card and the trace of whole actions. When one of these changes, the change has to be meant. */
const told = () =>
  executor.traces[0].entries
    .filter(e => e.word || e.status !== "discarded")
    .map(e => [e.rule, e.word ?? "-", e.status, e.reason].filter(Boolean).join(" "));
const GOLDEN = {
  "a plain attack": {
    lines: ["Foe: 15, hit", "Foe takes 5 damage (5 slashing)"],
    trace: []
  },
  "a hit with extra damage, a condition and a push": {
    rules: { extra: { when: "hit", do: { addDamage: { formula: "2", type: "fire" }, status: "prone", push: 5 } } },
    lines: ["Foe: 15, hit", "Foe takes 7 damage (5 slashing, 2 fire)", "Foe is pushed 5 ft", "Foe is prone"],
    trace: ["extra - eligible", "extra push applied", "extra status applied"]
  },
  "an immune target": {
    rules: { extra: { when: "hit", do: { status: "prone" } } },
    before: () => foe.system.traits.ci.value.add("prone"),
    lines: ["Foe: 15, hit", "Foe takes 5 damage (5 slashing)", "Foe is immune to prone"],
    trace: ["extra - eligible", "extra status blocked IMMUNE"]
  },
  "two rules that exclude each other": {
    rules: {
      extra: { when: "hit", do: { push: 5 } },
      other: { when: "hit", conflicts: "extra", do: { status: "prone" } }
    },
    lines: ["Foe: 15, hit", "Foe takes 5 damage (5 slashing)", "Foe is pushed 5 ft"],
    trace: ["extra - eligible", "extra push applied"]
  },
  "a miss": {
    how: { d20: 5 },
    rules: { extra: { when: "hit", do: { status: "prone" } } },
    lines: ["Foe: 5, miss"],
    trace: []
  }
};
for (const [name, { rules = {}, before, how, lines: card, trace }] of Object.entries(GOLDEN))
  test(`golden: ${name}`, async () => {
    book.unregister("golden");
    assert.deepEqual(book.register(rules, "golden"), []);
    for (const id of Object.keys(rules)) giveItem(hero, id);
    before?.();
    await strike(giveItem(hero, "w", weapon), foe, how);
    assert.deepEqual(lines(), card);
    assert.deepEqual(told(), trace);
    book.unregister("golden");
  });

/* Found while reading everything again. */
test("undo gives back exactly what changed", async () => {
  const item = giveItem(hero, "w", weapon);
  item.system.uses = { spent: 1, max: 3 };
  const entry = await act("item", { uuid: item.uuid, path: "system.uses.spent", delta: -2 });
  assert.equal(entry.delta, -1);
  foe.system.attributes.hp.tempmax = 0;
  const drained = await act("maximum", { actor: foe.uuid, value: -20 });
  assert.deepEqual([foe.system.attributes.hp.value, drained.lost], [40, 20]);
});
test("nobody is pushed from the very spot of the one who pushes", async () => {
  foe.token.x = hero.token.x;
  const done = await act("push", { token: foe.token.uuid, from: hero.token.uuid, feet: 10 });
  assert.equal(done.why, "NO_ROOM");
});
test("immune to one condition of an effect: the other one still comes", async () => {
  foe.system.traits.ci.value.add("prone");
  await act("effect", { actor: foe.uuid, data: { name: "Knocked", statuses: ["prone", "restrained"] } });
  assert.deepEqual([...foe.effects.at(-1).statuses], ["restrained"]);
});
