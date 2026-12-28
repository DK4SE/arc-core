/**
 * Creatures that become something else, and what they do to those who hold them, or whom they hold: shapes, the curse of
 * a werewolf, a darkmantle on a head, rust. The texts are written for these tests.
 */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, newScene, usersAre, FakeRoll, newCombat, posted } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { readClauses } = await import("../scripts/engine/clauses.mjs");
const { readForms, formsOf, wearing } = await import("../scripts/engine/forms.mjs");
const { refusals } = await import("../scripts/foundry/legality.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false, legality: true });
CONFIG.DND5E.conditionTypes = {};

let scene, monster, hero;
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  usersAre(player("me", { wants: /nothing/ }));
  FakeRoll.next = [];
  posted.length = 0;
  monster = creature("Fiend", { side: -1, scene, type: "npc", hp: 60, owner: game.users[0] });
  hero = creature("Hero", { x: 100, scene, hp: 60 });
});
const write = (name, text, activity = {}) => {
  const item = giveItem(monster, name, { type: "feat", system: { equipped: true, description: { value: text } } });
  item.identifier = name.toLowerCase().replace(/\W+/g, "-");
  return fake.activity(item, { Flow, type: "save", save: ["con"], damage: "", ...activity });
};
const use = activity => new Flow(activity, { usage: { arc: { targets: [hero.uuid] } } }).run();
const strike = (name, text, { damage = "1d6" } = {}) => {
  const item = giveItem(monster, name, { type: "weapon", system: { equipped: true, description: { value: text } } });
  item.identifier = name.toLowerCase().replace(/\W+/g, "-");
  return fake.activity(item, { Flow, damage });
};
const wanting = wants => {
  const me = player("me", { wants });
  usersAre(me);
  monster.testUserPermission = user => user === me;
};
const BEAR =
  "The bear shape-shifts into a Large bear-humanoid hybrid form or a Large bear, or it returns to its true humanoid form. Its game statistics, other than its size, are the same in each form.";
const VAMPIRE =
  "If it isn't in sunlight, it shape-shifts into a Tiny bat (Speed 5 ft., Fly Speed 30 ft.) or a Medium cloud of mist (Speed 5 ft., Fly Speed 20 ft. [hover]), or it returns to its vampire form. While in bat form, it can't speak. While in mist form, it can't take any actions or speak. It has Resistance to all damage.";

test("the shapes, their sizes and speeds are read from the text", () => {
  assert.deepEqual(readForms(BEAR, ["Handaxe (Humanoid or Hybrid Form Only)"]), {
    forms: [
      { name: "Hybrid", size: "lg" },
      { name: "Bear", size: "lg" }
    ],
    own: "Humanoid"
  });
  const { forms, own } = readForms(VAMPIRE);
  assert.equal(own, "Vampire");
  assert.deepEqual(forms[0], { name: "Bat", speeds: { walk: 5, fly: 30 }, size: "tiny" });
  assert.ok(forms[1].idle && forms[1].shrugs && forms[1].speeds.hover);
  assert.deepEqual(
    readForms(
      "It shape-shifts into a Small or Medium Humanoid or a Large Giant, or it returns to its true form."
    ).forms.map(f => f.name),
    ["Small Humanoid", "Medium Humanoid", "Giant"]
  );
  assert.equal(readForms("It swims away."), null);
  assert.deepEqual(formsOf("Bite (Bat or Vampire Form Only; Recharge 5-6)"), ["Bat", "Vampire"]);
});
test("in the shape of a bear, the axe is out of its paws, until it changes back", async () => {
  const axe = strike("Handaxe (Humanoid or Hybrid Form Only)", "", { damage: "1d6" }),
    bite = strike("Bite (Bear or Hybrid Form Only)", "", { damage: "1d8" }),
    shift = write("Shape-Shift", BEAR, { type: "utility", save: undefined });
  assert.deepEqual(refusals(axe), []);
  wanting(/^Bear$/);
  await use(shift);
  const worn = monster.effects.find(e => e.name === "Bear form");
  assert.ok(worn);
  assert.ok(worn.system.changes.some(c => c.key === "system.traits.size" && c.value === "lg"));
  assert.match(refusals(axe).join(), /Bear form/);
  assert.deepEqual(refusals(bite), []);
  wanting(/^Hybrid$/);
  await use(shift);
  assert.ok(!monster.effects.some(e => e.name === "Bear form") && monster.effects.some(e => e.name === "Hybrid form"));
  assert.deepEqual(refusals(axe), []);
  wanting(/^True form/);
  await use(shift);
  assert.ok(!monster.effects.some(e => /form$/.test(e.name)));
});
test("mist does nothing but drift, and little hurts it", () => {
  const { forms } = readForms(VAMPIRE),
    { rules, changes } = wearing(forms[1], ["Bite (Bat or Vampire Form Only)"]);
  assert.ok(rules.some(r => r.when === "beforeUse" && r.if.cost));
  assert.ok(rules.some(r => r.when === "hurting" && r.do.resist.includes("radiant")));
  assert.ok(changes.some(c => /fly$/.test(c.key) && c.value === "20"));
});
test("who bears the curse gets up as a werewolf, once", async () => {
  const text =
    "If the target is a Humanoid, it is subjected to the following effect. Constitution Saving Throw: DC 12. Failure: The target is cursed. If the cursed target drops to 0 Hit Points, it instead becomes a Werewolf under the GM's control and has 10 Hit Points.";
  hero.nextSaves = [1];
  await use(write("Bite", text));
  assert.ok(hero.statuses.has("cursed"));
  assert.ok(hero.effects.some(e => e.name === "Becomes a Werewolf at 0 HP"));
  const claws = strike("Claws", "", { damage: "80d1" });
  await use(claws);
  assert.equal(hero.system.attributes.hp.value, 10);
  await use(claws);
  assert.equal(hero.system.attributes.hp.value, 0);
});
test("what clings to a head hits it more easily, and nobody else", () => {
  const { unread } = readClauses(
    "While attached to a target, the beast can attack only the target but has Advantage on its attack rolls."
  );
  assert.deepEqual(unread, []);
});
test("rust eats armor one point at a time", async () => {
  giveItem(hero, "chain-mail", {
    type: "equipment",
    system: { equipped: true, type: { value: "heavy" }, armor: { value: 12 }, properties: new Set() }
  });
  const text =
    "Dexterity Saving Throw: DC 11, the creature with the object. Failure: The object takes a -1 penalty to the AC it offers (armor) or to its attack rolls (weapon). Armor is destroyed if the penalty reduces its AC to 10.";
  const touch = write("Antennae", text);
  hero.nextSaves = [1];
  await use(touch);
  hero.nextSaves = [1];
  await use(touch);
  assert.equal(hero.effects.filter(e => /AC -1/.test(e.name)).length, 2);
});
