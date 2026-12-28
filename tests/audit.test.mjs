/** Every fault of the first review, as it was first reproduced. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
const fake = await import("./fake-foundry.mjs");
const { player, creature, giveItem, newScene, usersAre, FakeRoll, newCombat, posted } = fake;
const { book } = await import("../scripts/shared.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
fake.usePrepare(prepareAttack);
CONFIG.DND5E.conditionTypes = {};
Object.assign(fake.SETTINGS, { enabled: true });
let scene, hero, foe;
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  usersAre(player("me"));
  posted.length = 0;
  fake.SETTINGS.autoPush = true;
  hero = creature("Hero", { scene, hp: 60 });
  foe = creature("Foe", { side: -1, x: 100, scene, type: "npc", hp: 60 });
});
const strike = async (item, target) => {
  const a = fake.activity(item, { Flow });
  await new Flow(a, { usage: { arc: { targets: [target.uuid] } } }).run();
};
const lines = () =>
  posted
    .at(-1)
    .lines.map(l => l.text)
    .join(" | ");
book.register({
  p1: { when: "hit", holder: "use", do: { push: 10 } },
  p2: { when: "hit", holder: "use", do: { effect: { name: "Marked", source: "x" } } },
  thorn: { when: "damagedBy", do: { damageOther: { formula: "1", type: "piercing" } } },
  bad: { when: "hit", do: { damageOther: { formula: "nonsense(", type: "fire" } } },
  good: { when: "hit", do: { status: "prone" } },
  pr: { when: "hit", holder: "use", do: { status: "prone" } },
  typed: { when: "hit", do: { push: "ten" } }
});
test("A-01 push off is told", async () => {
  fake.SETTINGS.autoPush = false;
  await strike(giveItem(hero, "p1", { type: "weapon", system: { equipped: true } }), foe);
  assert.match(lines(), /push|move/i);
});
test("A-02 push blocked is told", async () => {
  foe.token.object = { checkCollision: () => true };
  await strike(giveItem(hero, "p1", { type: "weapon", system: { equipped: true } }), foe);
  assert.match(lines(), /push|move/i);
});
test("A-03 refused effect is told", async () => {
  foe.createEmbeddedDocuments = async () => [];
  await strike(giveItem(hero, "p2", { type: "weapon", system: { equipped: true } }), foe);
  assert.match(lines(), /Marked/);
});
test("A-04 thorns on both sides end", async () => {
  giveItem(hero, "thorn");
  giveItem(foe, "thorn");
  await strike(giveItem(hero, "w", { type: "weapon", system: { equipped: true } }), foe);
  assert.ok(posted.at(-1).lines.length < 12);
});
test("A-05 one broken rule leaves the others", async () => {
  giveItem(hero, "bad");
  giveItem(hero, "good");
  await strike(giveItem(hero, "w", { type: "weapon", system: { equipped: true } }), foe);
  assert.ok(foe.statuses.has("prone"));
});
test("A-06 already prone is told", async () => {
  foe.statusSet.add("prone");
  await strike(giveItem(hero, "pr", { type: "weapon", system: { equipped: true } }), foe);
  assert.match(lines(), /prone/);
});
test("A-07 the validator knows value types", () => {
  assert.ok(book.get("typed").length === 0, "push: 'ten' was accepted");
});
test("A-08 a status the platform refuses is not said to work", async () => {
  foe.toggleStatusEffect = async () => {};
  await strike(giveItem(hero, "pr", { type: "weapon", system: { equipped: true } }), foe);
  assert.doesNotMatch(lines(), /Foe is prone/);
});
test("A-09 a move that a hook refuses is not said to work", async () => {
  foe.token.move = async () => false;
  await strike(giveItem(hero, "p1", { type: "weapon", system: { equipped: true } }), foe);
  assert.doesNotMatch(lines(), /is pushed 10/);
});

/* Observability */
const { executor } = await import("../scripts/shared.mjs");
const { problems, applicable, RuleBook } = await import("../scripts/engine/rules.mjs");
const { inOrder, compatible, circle } = await import("../scripts/engine/agenda.mjs");
const { addWord, removeWords, executorOf } = await import("../scripts/engine/words.mjs");
const { ACTIONS } = await import("../scripts/engine/rules.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");

test("the trace says why a rule was left out, and what each word did", async () => {
  book.register({ unmet: { when: "hit", if: { otherStatus: ["prone"] }, do: { push: 5 } } });
  giveItem(hero, "unmet");
  giveItem(hero, "good", { type: "weapon", system: { equipped: false } });
  fake.SETTINGS.autoPush = false;
  await strike(giveItem(hero, "p1", { type: "weapon", system: { equipped: true } }), foe);
  const { entries, correlation, status } = executor.traces[0],
    of = rule => entries.find(e => e.rule === rule);
  assert.equal(status, "done");
  assert.equal(posted.at(-1).trace, executor.traces[0].id);
  assert.ok(correlation);
  assert.deepEqual([of("unmet").status, of("unmet").reason], ["discarded", "CONDITION"]);
  assert.match(of("unmet").detail, /otherStatus/);
  assert.equal(of("good").reason, "ITEM_NOT_READY");
  const push = entries.find(e => e.word === "push");
  assert.deepEqual([push.status, push.reason, push.executor], ["skipped", "AUTO_MOVEMENT_DISABLED", "movement"]);
  assert.doesNotThrow(() => JSON.stringify(executor.traces[0]));
});
test("a limit per action, per round and per combat", () => {
  for (const limit of ["action", "round", "combat"])
    assert.deepEqual(problems({ when: "hit", limit, do: { push: 5 } }), []);
});
test("rules go in the declared order, and conflicts leave one", () => {
  const c = (identifier, rule = {}) => ({ identifier, rule: { when: "hit", do: {}, ...rule }, ctx: {} }),
    ids = list => list.map(x => x.identifier).join("");
  assert.equal(ids(inOrder([c("a"), c("b"), c("c")])), "abc");
  assert.equal(ids(inOrder([c("a", { after: "c" }), c("b"), c("c")])), "bca");
  assert.equal(ids(inOrder([c("a"), c("b", { priority: 5 }), c("c", { before: "a" })])), "bca");
  assert.equal(ids(inOrder([c("a", { after: "b", priority: 9 }), c("b")])), "ba");
  const why = [];
  assert.equal(ids(compatible([c("a"), c("b", { conflicts: "a" })], (x, code) => why.push(code))), "a");
  assert.equal(ids(compatible([c("a", { requires: "z" })], (x, code) => why.push(code))), "");
  assert.deepEqual(why, ["CONFLICT", "MISSING_REQUIREMENT"]);
  assert.equal(ids(applicable([c("a", { ask: true }), c("b", { conflicts: "a" })], "hit")), "ab");
});
test("a circle of rules is refused when it comes in", () => {
  assert.equal(circle([["a", { after: "b" }]]), null);
  const own = new RuleBook(),
    wrong = own.register({
      a: { when: "hit", after: "b", do: { push: 5 } },
      b: { when: "hit", after: "a", do: { push: 5 } }
    });
  assert.equal(wrong.length, 1);
  assert.match(wrong[0], /circle/);
  assert.equal(own.get("b").length, 0);
});
test("every word has an executor, and every word of the content is read at its moment", () => {
  assert.deepEqual(
    Object.keys(ACTIONS).filter(word => !executorOf(word)),
    []
  );
  const own = new RuleBook(),
    told = [];
  registerAll({
    register: (table, name) => told.push(...own.register(table, name)),
    registerActions: t => told.push(...own.registerActions(t)),
    registerPages: pages => own.registerPages(pages)
  });
  assert.deepEqual(told, []);
  assert.match(problems({ when: "miss", do: { heal: "5" } })[0], /nothing in it is read/);
});
test("another module brings a word of its own", async () => {
  const seen = [];
  addWord("test.sparkle", { type: "number", run: (value, c, { target }) => void seen.push([value, target.name]) });
  book.register({ sparkle: { when: "hit", do: { "test.sparkle": 3 } } });
  giveItem(hero, "sparkle");
  await strike(giveItem(hero, "w", { type: "weapon", system: { equipped: true } }), foe);
  assert.deepEqual(seen, [[3, "Foe"]]);
  removeWords("test");
  assert.match(problems({ when: "hit", do: { "test.sparkle": 3 } })[0], /unknown action/);
  assert.throws(() => addWord("push", { run() {} }));
});
