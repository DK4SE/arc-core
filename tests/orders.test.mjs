/** What a creature under a spell may still do: Command, Stinking Cloud, a Mace of Terror; and charges that count. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, giveItem, newScene, newCombat, player, usersAre } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { giveEffect } = await import("../scripts/foundry/effects.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");
const { turnMoment } = await import("../scripts/foundry/turns.mjs");
const { refusals } = await import("../scripts/foundry/legality.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
CONFIG.DND5E.conditionTypes ??= {};
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false, legality: true, reactions: "all" });

let me, foe, scene;
const as = wants => {
  const user = player("me", { wants });
  Object.assign(me, { owner: user, hasPlayerOwner: true, testUserPermission: u => u === user });
  usersAre(user);
};
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  me = creature("Me", { scene, hp: 50 });
  foe = creature("Foe", { x: 100, scene, hp: 100, side: -1, type: "npc" });
  as(null);
});
const act = (cost, type = "attack") =>
  fake.activity(giveItem(foe, `claw-${cost}-${Math.random()}`, { type: "feat" }), { type, cost, Flow });
const says = (cost, type) => refusals(act(cost, type)).join(" ");
const from = (id, spec) => {
  const item = giveItem(me, id, { type: "spell" });
  return giveEffect(foe, spec, { identifier: id, name: id, item, actor: me, rule: { do: {} }, ctx: {} }, new Log());
};

test("Command: one word is chosen, and it is obeyed on the next turn", async () => {
  as(/Grovel/);
  const spell = fake.activity(giveItem(me, "command", { type: "spell" }), {
    type: "save",
    save: ["wis"],
    dc: 14,
    Flow
  });
  foe.nextSaves = [1];
  await new Flow(spell, { usage: { arc: { targets: [foe.uuid] } } }).run();
  assert.deepEqual(
    [...foe.effects].map(e => e.name),
    ["Command: Grovel"]
  );
  assert.match(says("action"), /ends/);
  assert.match(says("bonus"), /ends/);
  await turnMoment(foe, "turnStart");
  assert.equal(foe.statuses.has("prone"), true);
});
test("a stinking cloud takes the action and the Bonus Action, not the Reaction", async () => {
  assert.equal(says("action"), "");
  await from("stinking-cloud", { name: "Stinking Poison", source: "stinking-cloud", status: ["poisoned"] });
  assert.match(says("action"), /retching/);
  assert.match(says("bonus"), /retching/);
  assert.equal(says("reaction"), "");
});
test("a Mace of Terror leaves only flight", async () => {
  await from("mace-of-terror", { name: "Frightened", source: "mace-of-terror", status: ["frightened"] });
  assert.match(says("action"), /get away/);
});
test("a Ring of the Ram pushes 5 feet for each charge", () => {
  const push = scaling =>
    book
      .get("ring-of-the-ram")
      .filter(rule => !rule.if || scaling >= rule.if.spentBeyond)
      .reduce((sum, rule) => sum + rule.do.push, 0);
  assert.deepEqual([0, 1, 2].map(push), [5, 10, 15]);
});
test("free action: magic cannot hold it, a hand can", async () => {
  giveItem(foe, "ring-of-free-action", { type: "equipment", system: { equipped: true, attuned: true } });
  await from("hold-person", { name: "Held", source: "hold-person", status: ["paralyzed"] });
  assert.equal(foe.statuses.has("paralyzed"), false);
});
test("what clings to one creature attacks nobody else", async () => {
  const crush = giveItem(foe, "crush", { type: "feat" });
  crush.system.description = { value: "<p>While attached to a target, the darkmantle can attack only the target.</p>" };
  const attack = fake.activity(crush, { type: "attack", Flow }),
    other = creature("Other", { x: 200, scene });
  await giveEffect(
    me,
    { name: "Something is attached to it", source: "text", part: "attached" },
    { identifier: "crush", name: "Crush", item: crush, actor: foe, rule: { do: {} }, ctx: {} },
    new Log()
  );
  game.user = { ...game.user, targets: new Set([me.token]) };
  assert.deepEqual(refusals(attack), []);
  game.user.targets = new Set([other.token]);
  assert.match(refusals(attack).join(), /clings to Me/);
});
