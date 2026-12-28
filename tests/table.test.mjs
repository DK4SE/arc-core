/** What the GM decides for the whole table, and the ammunition asked for at a shot. */
import test from "node:test";
import assert from "node:assert/strict";
import { SETTINGS as S, player, creature, newScene, usersAre } from "./fake-foundry.mjs";
const { client, ownChoice } = await import("../scripts/shared.mjs");
const { LEVELED, LEVELS, SETTINGS, TABS, TABLE, defaultOf, valid } = await import("../scripts/settings-data.mjs");
const { AttackRun } = await import("../scripts/foundry/attack.mjs").then(m => ({
  AttackRun: Object.values(m).find(x => x?.prototype?.load)
}));
const { SettingsPanel } = await import("../scripts/ui/settings-panel.mjs");

const saved = () => {
  const log = [];
  game.settings.set = async (_, key, value) => void (log.push(key), (S[key] = value));
  return log;
};
test("the GM's choice comes first, and one's own is still there underneath", () => {
  S.clickAttack = "never";
  S.table = { clickAttack: "always", quickUse: false };
  assert.equal(client("clickAttack"), "always");
  assert.equal(client("quickUse"), false, "off is a choice too");
  assert.equal(ownChoice("clickAttack"), "never");
  S.table = {};
  assert.equal(client("clickAttack"), "never");
});
test("only the mouse and the rolls can be decided for everyone", () => {
  assert.deepEqual([...TABLE].sort(), [
    "aimMode",
    "ammo",
    "clickAttack",
    "groundClick",
    "groundWalk",
    "multiattack",
    "quickUse"
  ]);
  assert.ok(TABLE.every(k => SETTINGS[k].scope === "client" && !SETTINGS[k].gmOnly));
});
test("the window: locking saves for the table, opening gives the own choice back", async () => {
  Object.assign(S, { clickAttack: "never", table: {}, disabled: [] });
  ui.notifications.info ??= () => {};
  const log = saved(),
    w = new SettingsPanel();
  w.refresh = () => {};
  w.load();
  w.hold("clickAttack");
  w.values.clickAttack = "always";
  assert.equal(w.changes(), 1);
  await w.save();
  assert.deepEqual(S.table, { clickAttack: "always" });
  assert.equal(S.clickAttack, "never", "the GM's own choice is not written over");
  assert.ok(!log.includes("clickAttack"));
  w.hold("clickAttack");
  assert.equal(w.values.clickAttack, "never");
  await w.save();
  assert.deepEqual(S.table, {});
  assert.equal(w.changes(), 0);
});
test("the window of a player: what the GM decided cannot be changed", async () => {
  const { user } = game;
  Object.assign(S, { clickAttack: "never", quickUse: true, table: { clickAttack: "always" } });
  const log = saved();
  game.user = { isGM: false, targets: new Set() };
  try {
    const w = new SettingsPanel();
    w.refresh = () => {};
    w.load();
    assert.equal(w.shut("clickAttack"), true);
    assert.equal(w.shut("quickUse"), false);
    w.defaults();
    assert.equal(w.values.clickAttack, "always");
    await w.save();
    assert.ok(!log.includes("table") && !log.includes("clickAttack"));
    w.values.quickUse = false;
    S.table = {};
    w.obey();
    assert.equal(w.values.clickAttack, "never", "free again");
    assert.equal(w.values.quickUse, false, "what is not saved yet stays");
  } finally {
    game.user = user;
    S.table = {};
  }
});
test("ammunition is asked for only when there is something to choose", async () => {
  const me = player("me", { wants: /Silver/ }),
    archer = creature("archer", { owner: me, scene: newScene() });
  usersAre(me);
  const arrow = (id, name, quantity) => ({ item: { id, name, img: "", system: { quantity } } });
  const load = (options, kept) =>
    AttackRun.prototype.load.call({
      activity: {
        id: "shot",
        type: "attack",
        actor: archer,
        item: {
          name: "Longbow",
          flags: kept === undefined ? {} : { dnd5e: { last: { shot: { ammunition: kept } } } },
          system: { ammunitionOptions: options }
        }
      }
    });
  const both = () => [arrow("plain", "Arrow", 9), arrow("silver", "Silver Arrow", 3)];
  S.ammo = "weapon";
  assert.equal(await load(both()), "plain");
  assert.equal(me.asked.length, 0);
  S.ammo = "ask";
  assert.equal(await load(both()), "silver");
  assert.equal(me.asked[0].sections[0].one, true);
  assert.equal(await load([arrow("plain", "Arrow", 9), arrow("silver", "Silver Arrow", 0)]), "plain");
  assert.equal(await load(both(), ""), null, "without any: the user said so");
  S.rollDialog = true;
  assert.equal(await load(both()), "plain", "dnd5e's window asks");
  S.rollDialog = false;
  assert.equal(me.asked.length, 1);
  S.ammo = "weapon";
});

/* The levels */

const ORDER = Object.keys(LEVELS);
test("every setting has its place, and a value that fits in every level", () => {
  for (const [key, s] of Object.entries(SETTINGS)) {
    assert.ok(TABS[s.tab], key);
    assert.ok(!s.needs || SETTINGS[s.needs]?.tab === s.tab, key);
    assert.equal("default" in s, !s.levels, `${key}: levels or a default, not both`);
    for (const id of ORDER) assert.notEqual(valid(key, defaultOf(key, id)), undefined, `${key} in ${id}`);
  }
});
test("each level does all of the one before, and Full has everything on", () => {
  for (const key of LEVELED.filter(k => SETTINGS[k].type === Boolean)) {
    const { levels, asks } = SETTINGS[key],
      does = levels.map(on => on !== !!asks);
    assert.deepEqual(
      does,
      [...does].sort((a, b) => a - b),
      key
    );
    assert.equal(does.at(-1), true, key);
  }
  assert.ok(!LEVELED.some(k => ["critMargin", "critTable", "enabled", "knockOut", "gmClickAttack"].includes(k)));
});
test("choosing a level: the table's settings change, and whoever chose nothing follows", async () => {
  const { chooseLevel } = await import("../scripts/levels.mjs"),
    before = { ...S },
    { settings } = game.settings;
  game.settings.settings = new Map(LEVELED.map(k => [`arc-core.${k}`, { default: null }]));
  const kept = {},
    { get } = game.settings;
  game.settings.get = (_, key) => kept[key] ?? game.settings.settings.get(`arc-core.${key}`)?.default;
  game.settings.set = async (_, key, value) => void (kept[key] = value);
  try {
    kept.falling = false;
    await chooseLevel("full");
    assert.equal(game.settings.get("", "light"), true);
    assert.deepEqual(kept, { level: "full", falling: true }, "only what stood against it is written");
    await chooseLevel("essentials");
    assert.equal(game.settings.get("", "groundClick"), "never");
    assert.equal(await chooseLevel("nothing"), false);
  } finally {
    Object.assign(game.settings, { get, settings });
    Object.assign(S, before);
  }
});
test("the window: a level leaves the house rules and what is locked", async () => {
  for (const key of Object.keys(SETTINGS)) S[key] = defaultOf(key);
  Object.assign(S, {
    level: "assisted",
    critMargin: 5,
    clickAttack: "always",
    table: { clickAttack: "always" },
    disabled: []
  });
  const log = saved(),
    w = new SettingsPanel();
  w.refresh = () => {};
  w.load();
  w.choose("full");
  assert.deepEqual([w.values.light, w.values.critMargin, w.values.clickAttack], [true, 5, "always"]);
  assert.deepEqual(w.apart(), ["clickAttack", "critMargin"]);
  await w.save();
  assert.equal(log[0], "level", "first the level: the rest is measured against it");
  assert.equal(S.level, "full");
  assert.equal(w.changes(), 0);
  S.table = {};
  S.critMargin = 0;
});
