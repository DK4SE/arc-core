/** Items with several powers: each one only does its own, and spends its own uses. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, giveItem, newScene, newCombat, player, usersAre, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { act } = await import("../scripts/foundry/authority.mjs");
const { pool } = await import("../scripts/foundry/choices.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false });
CONFIG.DND5E.conditionTypes ??= {};

let scene, me, hero, foe;
const start = wants => {
  usersAre((me = player("me", { wants })));
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  FakeRoll.next = [];
  hero = creature("Hero", { scene, hp: 60, owner: me });
  foe = creature("Foe", { scene, x: 100, side: -1, type: "npc", hp: 90 });
};
beforeEach(() => start(/nothing at all/));
const hp = actor => actor.system.attributes.hp.value;
const run = (activity, target) => new Flow(activity, { usage: { arc: { targets: [target.uuid] } } }).run();
const own = (item, name) => {
  const a = { id: name, name, type: "save", uses: { max: "1", value: 1, spent: 0 } };
  item.system.activities.push(a);
  return a;
};

test("a rod that can paralyze does nothing of the kind unless asked", async () => {
  const rod = giveItem(hero, "rod-of-lordly-might", { type: "weapon" });
  own(rod, "Paralyze");
  await run(fake.activity(rod, { Flow, d20: 25, damage: "4" }), foe);
  assert.equal(hp(foe), 86);
  assert.equal(foe.effects.length, 0);
});
test("each power looks at its own uses", () => {
  const rod = giveItem(hero, "Rod", { type: "weapon" });
  own(rod, "Drain Life").uses.value = 0;
  own(rod, "Paralyze");
  assert.equal(pool(rod, "Drain Life").left, 0);
  assert.equal(pool(rod, "Paralyze").left, 1);
  assert.equal(pool(rod, "Unknown"), null);
});
test("when asked, Paralyze is used once and its use is spent", async () => {
  start(/Paralyze/);
  const rod = giveItem(hero, "rod-of-lordly-might", { type: "weapon" }),
    paralyze = own(rod, "Paralyze");
  const attack = fake.activity(rod, { Flow, d20: 25, damage: "4" });
  FakeRoll.next = [];
  foe.rollSavingThrow = async () => [{ total: 1, isSuccess: false }];
  await run(attack, foe);
  assert.ok(foe.statuses.has("paralyzed"));
  assert.equal(paralyze.uses.spent, 1);
});
test("charges kept on an activity go down one after the other, and come back", async () => {
  const staff = giveItem(hero, "staff"),
    power = Object.assign(own(staff, "Power"), { uses: { max: "3", spent: 0 } }),
    spend = delta => act("item", { uuid: staff.uuid, path: "system.activities.Power.uses.spent", delta });
  await spend(1);
  await spend(1);
  assert.equal(power.uses.spent, 2);
  await spend(1);
  assert.equal((await spend(1)).why, "STALE", "somebody else has used the last one");
  assert.equal(power.uses.spent, 3);
  await spend(-2);
  assert.equal(power.uses.spent, 1);
  assert.equal(await act("item", { uuid: staff.uuid, path: "system.activities.gone.uses.spent", delta: 1 }), null);
});
test("hurled, the hammer stuns everyone near but its owner, and nobody dies of it", async () => {
  const hammer = giveItem(hero, "hammer-of-thunderbolts", { type: "weapon" }),
    friend = creature("Friend", { scene, x: 200, hp: 30 });
  for (const actor of [foe, friend, hero]) actor.rollSavingThrow = async () => [{ total: 1, isSuccess: false }];
  await run(fake.activity(hammer, { Flow, name: "Hurl Hammer", d20: 25, damage: "4" }), foe);
  assert.ok(foe.statuses.has("stunned"));
  assert.ok(friend.statuses.has("stunned"));
  assert.ok(!foe.statuses.has("dead"));
  assert.ok(!hero.statuses.has("stunned"), "not whoever threw it");
});
test("Hit Points that a feature sets stay within the maximum, also a lowered one", async () => {
  foe.system.attributes.hp.value = 0;
  foe.system.attributes.hp.tempmax = -80;
  await act("hp", { actor: foe.uuid, value: 61 });
  assert.equal(hp(foe), 10);
});
test("Harm lowers the maximum by the Necrotic damage taken, on a failure only", async () => {
  for (const [total, tempmax, left] of [
    [1, -30, 60],
    [30, 0, 75]
  ]) {
    start(/nothing at all/);
    const spell = giveItem(hero, "harm", { type: "spell" }),
      harm = fake.activity(spell, { Flow, type: "save", save: ["con"], damage: "30", damageType: "necrotic" });
    foe.rollSavingThrow = async () => [{ total, isSuccess: total > 13 }];
    await run(harm, foe);
    assert.equal(foe.system.attributes.hp.tempmax ?? 0, tempmax);
    assert.equal(hp(foe), left);
  }
});
test("Feign Death: blind, still, and hard to hurt except in the mind", async () => {
  const spell = giveItem(hero, "feign-death", { type: "spell" });
  await run(fake.activity(spell, { Flow, type: "utility" }), foe);
  assert.ok(foe.statuses.has("blinded") && foe.statuses.has("incapacitated"));
  const club = giveItem(hero, "club", { type: "weapon" });
  await run(fake.activity(club, { Flow, d20: 25, damage: "10" }), foe);
  assert.equal(hp(foe), 85);
  await run(fake.activity(club, { Flow, d20: 25, damage: "10", damageType: "psychic" }), foe);
  assert.equal(hp(foe), 75);
});
