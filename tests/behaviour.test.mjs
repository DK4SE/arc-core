/** Confusion and Gibbering: a die says what somebody does. And who can't take Reactions takes none at all. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, giveItem, newScene, newCombat, player, usersAre, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { turnMoment } = await import("../scripts/foundry/turns.mjs");
const { giveEffect } = await import("../scripts/foundry/effects.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");
const { reactionReady, canStrikeBack } = await import("../scripts/foundry/authority.mjs");
const { behaviour } = await import("../scripts/engine/traits.mjs");
const { applicable } = await import("../scripts/engine/rules.mjs");
const { candidates } = await import("../scripts/foundry/candidates.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: true });
CONFIG.DND5E.conditionTypes ??= {};

let scene, me, caster, foe, friend, club;
beforeEach(() => {
  usersAre((me = player("me", { wants: /nothing/ })));
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  FakeRoll.next = [];
  caster = creature("Caster", { scene, x: 1500, hp: 30, owner: me });
  foe = creature("Foe", { scene, side: -1, type: "npc", hp: 90, owner: me });
  friend = creature("Foe's friend", { scene, x: 100, side: -1, type: "npc", hp: 90, owner: me });
  const item = giveItem(foe, "club", { type: "weapon", system: { equipped: true } });
  club = fake.activity(item, { Flow, d20: 25, damage: "4" });
});
const give = async (id, spec = {}) => {
  const item = giveItem(caster, id, { type: "spell" });
  const c = { identifier: id, name: id, item, actor: caster, rule: { do: {} }, ctx: {} };
  await giveEffect(foe, { name: id, seconds: 60, ...spec }, c, new Log());
};
const hp = actor => actor.system.attributes.hp.value;
/** Why it may not use something of this cost. */
const refused = cost =>
  applicable(
    candidates({ self: foe, activity: { ...club, activation: { type: cost } }, usedItem: club.item }),
    "beforeUse"
  )
    .map(c => c.rule.do.forbid)
    .filter(Boolean);

test("Confusion, 2 to 6: Speed 0 and no action until its next turn", async () => {
  await give("confusion");
  FakeRoll.next = [4];
  await turnMoment(foe, "turnStart");
  const held = [...foe.effects].find(e => /d10/.test(e.name));
  assert.equal(held.system.changes[0].value, "0");
  assert.equal(held.duration.expiry, "targetStart");
  assert.equal(refused("action").length, 1);
});
test("Confusion, 7 or 8: an attack against whoever is in reach, a friend too", async () => {
  await give("confusion");
  FakeRoll.next = [8, 1];
  await turnMoment(foe, "turnStart");
  assert.equal(hp(friend), 86);
});
test("Confusion, 9 or 10: it does as it likes, but takes no Bonus Action", async () => {
  await give("confusion");
  FakeRoll.next = [10];
  await turnMoment(foe, "turnStart");
  assert.equal(foe.effects.length, 1);
  assert.deepEqual(refused("action"), []);
  assert.equal(
    refused("bonus").some(why => /confused/.test(why)),
    true
  );
});
test("no Reactions means none, and Shocking Grasp takes only Opportunity Attacks", async () => {
  assert.equal(reactionReady(foe), true);
  await give("shocking-grasp");
  assert.equal(reactionReady(foe), true);
  await give("arms-of-hadar", { source: "no-reactions" });
  assert.equal(reactionReady(foe), false);
  assert.equal(canStrikeBack(foe), false);
  assert.ok(refused("reaction").some(why => /can't take Reactions/.test(why)));
});
test("Slow takes Reactions from its target, and none from who concentrates on it", async () => {
  await give("slow");
  assert.equal(reactionReady(foe), false);
  const effect = { source: "slow", concentration: true };
  caster.effects.push({ id: "c", active: true, statuses: new Set(), flags: { "arc-core": { effect } } });
  assert.equal(reactionReady(caster), true);
});
test("the die of the mouther, read from its own words", () => {
  const read = behaviour(
    "Failure: The target rolls 1d8 to determine what it does during the current turn: 1–4. The target does nothing. 5–6. The target takes no action or Bonus Action and uses all its movement to move in a random direction. 7–8. The target makes a melee attack against a randomly determined creature within its reach or does nothing if it can't make such an attack."
  );
  assert.equal(read.die, 8);
  assert.deepEqual(
    read.rows.map(({ upTo, still, idle, attacks }) => [upTo, !!still, !!idle, !!attacks]),
    [
      [4, true, true, false],
      [6, false, true, false],
      [8, false, false, true]
    ]
  );
  assert.equal(behaviour("The target rolls 1d8."), null);
});
