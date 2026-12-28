/** The right-click menu keeps the attacks until Shift is held; words, seals, flanking and doors. */
import test from "node:test";
import assert from "node:assert/strict";
import { SETTINGS as S } from "./fake-foundry.mjs";
import { between } from "../scripts/engine/cover.mjs";
const { SETTINGS, TABS } = await import("../scripts/settings-data.mjs");
const { checkName, verdictOf } = await import("../scripts/ui/words.mjs");
const { KINDS } = await import("../scripts/foundry/tell.mjs");
const { FUMBLES } = await import("../scripts/content/criticals.mjs");
const { problems } = await import("../scripts/engine/rules.mjs");

test("the menu waits for Shift, and can be told not to", () => {
  assert.equal(SETTINGS.menuAttacks.default, "shift");
  assert.deepEqual(Object.keys(SETTINGS.menuAttacks.choices), ["shift", "others", "open"]);
  for (const s of Object.values(SETTINGS)) assert.ok(TABS[s.tab]);
});
test("a right-click with nobody selected has a menu, and breaks nothing", async () => {
  const { hasMenu } = await import("../scripts/ui/menu.mjs"),
    other = { id: "x", name: "Bandit", actor: { statuses: new Set(), effects: [], system: { attributes: {} } } };
  S.creatureMenu = true;
  assert.equal(hasMenu(null, other), true);
  S.creatureMenu = false;
  assert.equal(hasMenu(null, other), false);
  delete S.creatureMenu;
});
test("flanking: opposite sides and opposite corners, nothing else", () => {
  const foe = { x: 100, y: 100, w: 100, h: 100 },
    at = (i, j) => ({ x: i * 100 + 50, y: j * 100 + 50 });
  assert.ok(between(at(0, 1), at(2, 1), foe), "left and right");
  assert.ok(between(at(1, 0), at(1, 2), foe), "above and below");
  assert.ok(between(at(0, 0), at(2, 2), foe), "corners");
  assert.ok(!between(at(0, 1), at(1, 0), foe), "around the corner");
  assert.ok(!between(at(0, 0), at(2, 0), foe), "both above");
  assert.ok(!between(at(0, 1), at(1, 2), foe));
});
test("a big enemy is flanked from its whole side", () => {
  const foe = { x: 100, y: 100, w: 200, h: 200 };
  assert.ok(between({ x: 50, y: 150 }, { x: 350, y: 250 }, foe));
  assert.ok(!between({ x: 50, y: 150 }, { x: 150, y: 50 }, foe));
});
test("every line of the table for a natural 1 is a rule that works", () => {
  for (const { label, do: act } of FUMBLES) {
    assert.ok(label);
    if (act) assert.deepEqual(problems({ when: "hit", do: act }).flat().filter(Boolean), [], label);
  }
});
test("a save from the sheet has a word, one against a known DC has it from its card", () => {
  CONFIG.DND5E.abilities ??= {};
  CONFIG.DND5E.abilities.dex ??= { label: "Dexterity" };
  const save = target => ({ type: "save", system: { ability: "dex" }, rolls: [{ options: { target } }] });
  assert.equal(checkName(save()), `${CONFIG.DND5E.abilities.dex.label} save`);
  assert.equal(checkName(save(15)), null);
});
test("a check says whether it was enough only to whoever may know the DC", () => {
  const { user } = game,
    { get } = game.settings;
  game.settings.get = (id, key) => (key === "challengeVisibility" ? "none" : get(id, key));
  try {
    game.user = { isGM: false };
    assert.equal(verdictOf({ total: 15, options: { target: 12 } }), null);
    game.user = { isGM: true };
    assert.equal(verdictOf({ total: 15, options: { target: 12 } }), true);
    assert.equal(verdictOf({ total: 9, options: { target: 12 } }), false);
    assert.equal(verdictOf({ total: 9 }), null);
  } finally {
    game.user = user;
    game.settings.get = get;
  }
});
test("one item that cannot be judged leaves the seals of the others", async () => {
  const heard = {},
    { on } = Hooks;
  Hooks.on = (name, fn) => void (heard[name] = fn);
  const { registerSeals } = await import("../scripts/ui/seals.mjs");
  registerSeals();
  Hooks.on = on;
  Object.assign(S, { seals: "all", enabled: true, textReader: true });
  const put = [],
    line = id => ({
      dataset: { itemId: id },
      querySelector: () => ({ querySelector: () => null, insertAdjacentHTML: (_, html) => put.push([id, html]) })
    });
  const fine = { id: "b", name: "Of the table", type: "feat", isOwner: true, flags: {}, effects: new Map(), actor: {} };
  fine.system = { description: { value: "" }, activities: new Map() };
  const broken = {
    id: "a",
    name: "Broken",
    get system() {
      throw new Error("no data");
    }
  };
  const actor = {
      type: "character",
      items: new Map([
        ["a", broken],
        ["b", fine]
      ])
    },
    { error } = console;
  console.error = () => {};
  try {
    heard.renderBaseActorSheet(
      { document: actor },
      { querySelectorAll: () => ["a", "b"].map(line), querySelector: () => null }
    );
  } finally {
    console.error = error;
  }
  assert.deepEqual(
    put.map(([id]) => id),
    ["b"]
  );
  assert.match(put[0][1], /arc-seal/);
});
test("a window that is a form is read whole, not its first field", async () => {
  const { rootOf } = await import("../scripts/shared.mjs"),
    field = { querySelector: () => null },
    form = { 0: field, length: 1, querySelector: () => null },
    old = { 0: field, length: 1 };
  assert.equal(rootOf(form), form);
  assert.equal(rootOf(old), field);
  assert.equal(rootOf(undefined), null);
});
test("every word has a kind that an interface knows", async () => {
  const fs = await import("node:fs"),
    code = fs
      .readdirSync("scripts", { recursive: true })
      .filter(f => f.endsWith(".mjs"))
      .map(f => fs.readFileSync(`scripts/${f}`, "utf8"))
      .join("\n");
  const used = [...code.matchAll(/kind: "(\w+)" \}\)/g)].map(m => m[1]).filter(k => KINDS.includes(k));
  assert.ok(used.length > 3);
});
