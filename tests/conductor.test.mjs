/** The order of a fight, without Foundry: what comes when, who is asked, and that nothing is lost or done twice. */
import test from "node:test";
import assert from "node:assert/strict";
import { Conductor, ask, first, newState, part, stop } from "../scripts/engine/conductor.mjs";
import { FIGHT, newFight, startOf } from "../scripts/engine/fight.mjs";

/** A table that only writes down what it was told to do. */
function table({ fresh = [], ties = [], legends = [], over = false, rollers = [] } = {}) {
  const did = [];
  return {
    did,
    withoutInitiative: () => fresh,
    asksForSurprise: () => true,
    surprise: ids => void did.push(`surprised ${ids.join("+") || "nobody"}`),
    rollers: () => rollers,
    rollInitiative: ids => {
      did.push(`rolls ${ids.join("+")}`);
      fresh = [];
    },
    ties: () => ties,
    goesFirst: id => {
      did.push(`${id} first`);
      ties = ties.slice(1);
    },
    begin: () => void did.push("begin"),
    rolled: () => void did.push("rolled"),
    start: ({ who }) => void did.push(`start ${who}`),
    end: ({ who }) => void did.push(`end ${who}`),
    finish: (who, { whole } = {}) => void did.push(`finish ${who}${whole ? " whole" : ""}`),
    pass: to => void did.push(`pass ${to}`),
    legendary: () => legends,
    takeLegendary: (who, id) => {
      did.push(`${who} takes ${id}`);
      return true;
    },
    over: () => over
  };
}
const conduct = (at, more = {}) =>
  new Conductor({ scenes: FIGHT, state: newState(newFight()), tools: { table: at }, ...more });
async function send(conductor, request) {
  if (!conductor.waiting) await conductor.run();
  assert.ok(conductor.request(request), "it listens");
  await conductor.run();
}
const pass = { type: "pass", round: 1, who: "a", to: "b" };

test("a fight begins: surprise, Initiative, ties, and only then the first turn", async () => {
  const at = table({
      fresh: [
        { id: "a", name: "A" },
        { id: "b", name: "B" }
      ],
      rollers: [{ id: "a" }],
      ties: [{ key: "15", total: 15, ids: ["a", "b"], names: ["A", "B"], players: false }]
    }),
    c = conduct(at);
  await send(c, { type: "begin", to: "x" });
  assert.equal(c.waiting.questions[0].key, "surprised");
  assert.ok(c.answer(c.waiting.questions[0].id, ["b"]));
  await c.run();
  assert.deepEqual([c.waiting.questions[0].kind, c.waiting.questions[0].who], ["initiative", "a"]);
  c.answer(c.waiting.questions[0].id, "roll");
  await c.run();
  assert.equal(c.waiting.questions[0].who, null, "a monster is in the tie: the GM decides");
  c.answer(c.waiting.questions[0].id, "b");
  await c.run();
  assert.deepEqual(at.did, ["surprised b", "rolls a+b", "b first", "begin", "rolled"]);
});
test("a turn passes last: the last action, its end, Legendary Actions, and then the next", async () => {
  const at = table({ legends: [{ who: "d", left: 3, options: [{ id: "tail" }, { id: "wing" }] }] }),
    c = conduct(at);
  await send(c, pass);
  c.answer(c.waiting.questions[0].id, "tail");
  await c.run();
  assert.equal(at.did.at(-1), "d takes tail", "the turn waits for it");
  await send(c, { type: "used" });
  assert.deepEqual(at.did.slice(-2), ["finish d whole", "pass b"], "also of the attack that comes with it");
});
test("passing the turn once more goes on without the Legendary Action", async () => {
  const at = table({ legends: [{ who: "d", left: 3, options: [{ id: "tail" }] }] }),
    c = conduct(at);
  await send(c, pass);
  c.answer(c.waiting.questions[0].id, "tail");
  await c.run();
  await send(c, pass);
  assert.equal(at.did.at(-1), "pass b");
});
test("no Legendary Action, and a fight that is over does not pass on", async () => {
  const at = table({ legends: [{ who: "d", left: 1, options: [{ id: "tail" }] }], over: true }),
    c = conduct(at);
  await send(c, pass);
  c.answer(c.waiting.questions[0].id, "no");
  await c.run();
  assert.ok(!at.did.some(d => d.startsWith("pass")));
  assert.equal(c.waiting.listen, true);
});
test("the end and the start of a turn come once, also after going back", async () => {
  const at = table(),
    c = conduct(at);
  await send(c, pass);
  await send(c, { type: "arrived", round: 1, who: "b", prior: { round: 1, who: "a" } });
  await send(c, pass);
  await send(c, { type: "arrived", round: 1, who: "b", prior: { round: 1, who: "a" } });
  assert.equal(at.did.filter(d => d === "end a").length, 1);
  assert.equal(at.did.filter(d => d === "start b").length, 1);
});
test("a turn that passed behind its back is caught up on, in the right order", async () => {
  const at = table(),
    c = conduct(at);
  await send(c, { type: "arrived", round: 1, who: "b", prior: { round: 1, who: "a" } });
  assert.deepEqual(at.did, ["end a", "start b"]);
  assert.ok(c.state.done.includes(startOf({ round: 1, who: "b" })));
});

test("cut short anywhere, it goes on from what was saved and comes to the same end", async () => {
  const legends = [{ who: "d", left: 1, options: [{ id: "tail" }] }];
  const answers = async c => {
    while (c.waiting?.questions) {
      for (const q of c.waiting.questions.filter(q => !q.answered))
        c.answer(q.id, q.key === "trouble" ? "again" : "no");
      await c.run();
    }
  };
  const saved = [],
    whole = table({ legends }),
    c = conduct(whole, { save: state => saved.push({ state: JSON.stringify(state), did: whole.did.length }) });
  await send(c, pass);
  await answers(c);
  await send(c, { type: "arrived", round: 1, who: "b", prior: { round: 1, who: "a" } });
  const all = whole.did.filter(d => !d.startsWith("finish"));
  assert.ok(saved.length > 8);
  for (const { state, did } of saved.slice(1)) {
    const rest = table({ legends }),
      later = new Conductor({ scenes: FIGHT, state: JSON.parse(state), tools: { table: rest } });
    await later.resume();
    await answers(later);
    const both = [...whole.did.slice(0, did), ...rest.did].filter(d => !d.startsWith("finish"));
    // What had not been asked for yet when it was saved is asked for again by Foundry.
    assert.deepEqual(both, all.slice(0, both.length));
    assert.equal(later.waiting.listen, true, "nothing stays stuck");
  }
});
test("cut short while something changed: a person says whether it was done", async () => {
  const at = table(),
    state = newState(newFight());
  state.pile.push({ kind: "ending", at: 1, about: { round: 1, who: "a", to: "b" }, given: {} });
  state.changing = true;
  const c = new Conductor({ scenes: FIGHT, state, tools: { table: at } });
  await c.resume();
  const [question] = c.waiting.questions;
  assert.deepEqual([question.about.why, question.about.part], ["cut-short", "end of turn"]);
  c.answer(question.id, "skip");
  await c.run();
  assert.deepEqual(at.did, ["finish a", "pass b"], "the end of the turn is not done again");
});
test("an error stops one part, not the fight", async () => {
  const at = table(),
    c = conduct(at);
  let fails = 1;
  const { end } = at;
  at.end = turn => {
    if (fails--) throw new Error("broken");
    return end(turn);
  };
  await send(c, pass);
  assert.equal(c.waiting.questions[0].about.message, "broken");
  c.answer(c.waiting.questions[0].id, "again");
  await c.run();
  assert.deepEqual(at.did, ["finish a", "end a", "finish a", "pass b"]);
});
test("left in the middle of a change: it is not begun again, and the old run changes nothing more", async () => {
  const at = table(),
    c = conduct(at);
  let go;
  at.end = () => new Promise(done => (go = done));
  if (!c.waiting) await c.run();
  c.request(pass);
  const run = c.run();
  await new Promise(done => setTimeout(done));
  c.leave();
  go();
  await run;
  assert.deepEqual(at.did, ["finish a"]);
  assert.deepEqual([c.state.pile.length, c.state.done], [1, ["1.a.end"]]);
});

test("the conductor: interruptions, answers nobody asked for, circles, and states it does not know", async () => {
  const seen = [];
  const scenes = {
    main: [
      part("one", ({ about }) => {
        seen.push("one");
        if (!about.went) return ((about.went = true), first({ kind: "aside" }));
      }),
      part("two", ({ given }) => ("x" in given ? void seen.push(given.x) : ask({ key: "x", options: [{ id: "yes" }] })))
    ],
    aside: [part("a", () => (seen.push("aside"), stop())), part("never", () => seen.push("never"))]
  };
  const c = new Conductor({ scenes, state: newState({ kind: "main" }) });
  await c.run();
  const [{ id }] = c.waiting.questions;
  assert.equal(c.answer("q99", "yes"), false);
  assert.equal(c.answer(id, "something else"), false);
  assert.equal(c.request({}), false);
  assert.equal(c.answer(id, "yes"), true);
  await c.run();
  assert.deepEqual(seen, ["one", "aside", "one", "yes"]);

  const round = { main: [part("round", () => first({ kind: "empty" }))], empty: [] },
    endless = new Conductor({ scenes: round, state: newState({ kind: "main" }) });
  await endless.run();
  assert.equal(endless.waiting.questions[0].about.why, "circle");
  assert.throws(() => new Conductor({ scenes, state: { version: 99, pile: [] } }));
});
