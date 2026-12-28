/** What the card shows, and to whom. */
import "./fake-foundry.mjs";
import { docs } from "./fake-foundry.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const make = () => ({
  dataset: {},
  addEventListener() {},
  append() {},
  querySelector: () => null,
  querySelectorAll: () => []
});
globalThis.document = Object.assign(globalThis.document ?? {}, {
  createElement: make,
  // A server under a path of its own.
  baseURI: "https://table.example/games/game"
});
CONFIG.DND5E.damageTypes ??= {};
const { renderCard } = await import("../scripts/ui/card.mjs");

function shown({ observer, gm = false }) {
  docs.set("Item.blade", {
    name: "Blade",
    img: "icons/blade.webp",
    uuid: "Item.blade",
    testUserPermission: () => observer
  });
  const before = game.user.isGM;
  game.user.isGM = gm;
  let box = null;
  const place = { ...make(), append: b => (box = b), after: b => (box = b), appendChild: b => (box = b) },
    html = { ...place, querySelector: s => (s === ".arc-result" ? null : place) },
    damage = [{ value: 5, type: "fire" }];
  const result = {
    title: "Blade",
    item: "Item.blade",
    state: "done",
    lines: [{ icon: "burst", text: "Goblin takes 5 damage (5 fire)", damage }]
  };
  renderCard({ id: "m", flags: { "arc-core": { result } }, author: { active: true } }, html);
  game.user.isGM = before;
  return box.innerHTML;
}

test("the picture of an item is only for those who may read it", () => {
  assert.match(shown({ observer: true }), /<header><img src="icons\/blade\.webp"/);
  assert.doesNotMatch(shown({ observer: false }), /blade\.webp/);
  assert.match(shown({ observer: false, gm: true }), /blade\.webp/);
});

test("the picture of a damage type is found on a server under a path", () => {
  CONFIG.DND5E.damageTypes.fire = { label: "Fire", icon: "systems/dnd5e/fire.svg" };
  assert.match(
    shown({ observer: true }),
    /--picture:url\(&quot;https:\/\/table\.example\/games\/systems\/dnd5e\/fire\.svg&quot;\)/
  );
  CONFIG.DND5E.damageTypes.fire.icon = undefined;
  assert.doesNotMatch(shown({ observer: true }), /--picture/);
});
test("a word for each new line of a card, once", async () => {
  const { fresh } = await import("../scripts/ui/words.mjs"),
    card = (state, ...marks) => ({
      flags: {
        "arc-core": { result: { state, lines: marks.map(mark => ({ text: "", ...(mark ? { mark } : {}) })) } }
      }
    });
  assert.deepEqual(fresh("a", card("open", "one", null)), ["one"]);
  assert.deepEqual(fresh("a", card("done", "one", null, "two")), ["two"]);
  assert.deepEqual(fresh("a", card("done", "one", null, "two")), []);
  assert.deepEqual(fresh("a", { flags: { "arc-core": { result: { state: "undone" } } } }), []);
  assert.deepEqual(fresh("a", card("done", "again")), ["again"], "used once more after an undo");
  assert.deepEqual(fresh("b", { content: "x" }), []);
});

test("a card that is gone from the screen comes back with its result, once and not when undone", async () => {
  const { noteCard, showResult } = await import("../scripts/ui/card.mjs"),
    { document, ui } = globalThis,
    again = [],
    { now } = performance,
    result = state => ({ flags: { "arc-core": { result: { state } } } }),
    message = {
      id: "m",
      visible: true,
      flags: { "arc-core": { result: { state: "done", lines: [{ text: "hit" }] } } }
    };
  let shown = null;
  globalThis.document = { querySelector: () => shown };
  globalThis.ui = { ...ui, chat: { notify: (m, how) => again.push([m.id, how.newMessage]) } };
  try {
    noteCard(message);
    showResult(message, result("done"));
    assert.deepEqual(again, [], "the first one is still there");
    performance.now = () => now.call(performance) + 6000;
    showResult(message, result("open"));
    showResult(message, { flags: { "arc-core": { result: { undone: true } } } });
    showResult({ ...message, visible: false }, result("done"));
    assert.deepEqual(again, []);
    showResult(message, result("done"));
    assert.deepEqual(again, [["m", true]]);
    shown = { _lifeSpan: 4000 };
    showResult(message, result("done"));
    assert.equal(again.length, 1);
    assert.equal(shown._lifeSpan, 0, "still there: five seconds more");
  } finally {
    delete performance.now;
    Object.assign(globalThis, { document, ui });
  }
});
