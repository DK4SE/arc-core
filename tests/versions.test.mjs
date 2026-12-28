/** Damage and Advantage with an "if" in the text of a monster's attack: as dnd5e writes it, and as importers do. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, giveItem, newScene, newCombat, player, usersAre, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { versionIn, versions } = await import("../scripts/engine/versions.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false });
CONFIG.DND5E.conditionTypes ??= {};

let scene, me, beast, foe;
const start = wants => {
  usersAre((me = player("me", { wants })));
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  FakeRoll.next = [];
  beast = creature("Beast", { scene, type: "npc", hp: 40, max: 40, owner: me });
  foe = creature("Foe", { scene, x: 100, side: -1, hp: 90, max: 90 });
};
beforeEach(() => start(/nothing/));
const hp = actor => actor.system.attributes.hp.value;
const attack = (text, more = {}) => {
  const item = giveItem(beast, "bite", { type: "weapon", system: { equipped: true, description: { value: text } } });
  return fake.activity(item, { Flow, d20: 25, damage: "10", damageType: "piercing", ...more });
};
const strike = async a => {
  const before = hp(foe);
  await new Flow(a, { usage: { arc: { targets: [foe.uuid] } } }).run();
  return before - hp(foe);
};

test("a swarm at half its Hit Points bites less", async () => {
  const bites = attack("<p>Hit: 5 (2d4) Piercing damage, or 1 Piercing damage if the swarm is Bloodied.</p>");
  assert.equal(await strike(bites), 10);
  beast.system.attributes.hp.value = 20;
  assert.equal(await strike(bites), 1);
});
test("more against a target that is Bloodied, counted before this hit", async () => {
  const beak = attack("<p>Hit: 4 Piercing damage, or 20 Piercing damage if the target is Bloodied.</p>");
  foe.system.attributes.hp.value = 50;
  assert.equal(await strike(beak), 10);
  assert.equal(await strike(beak), 20);
});
test("the scimitar of a goblin with and without Advantage", async () => {
  const scimitar = attack("<p>Hit: 5 Slashing damage, plus 3 Slashing damage if the attack roll had Advantage.</p>");
  assert.equal(await strike(scimitar), 10);
  foe.statusSet.add("prone");
  assert.equal(await strike(scimitar), 13);
});
test("the second attack of dnd5e, picked by hand, has the dice already", async () => {
  const text = "<p>Hit: 5 Slashing damage, plus 3 Slashing damage if the attack roll had Advantage.</p>";
  foe.statusSet.add("prone");
  assert.equal(await strike(attack(text, { name: "Attack with Advantage" })), 10);
});
test("Advantage against who is wounded, or held by this very monster", async () => {
  const bite = attack(
    "<p>Melee Attack Roll: +5 (with Advantage if the target doesn’t have all its Hit Points), reach 5 ft.</p>"
  );
  await strike(bite);
  await strike(bite);
  assert.deepEqual(
    bite.rolled.map(o => !!o.advantage),
    [false, true]
  );
});
test("a shark wants a wound, an ankheg its own grip, a doppelganger the first round", () => {
  const asked = text => versions(`Melee Attack Roll: +5 (with Advantage ${text}), reach 5 ft.`)[0].if;
  assert.deepEqual(asked("if the target is Grappled by the ankheg"), { otherStatusMine: ["grappled"] });
  assert.deepEqual(asked("during the first round of each combat"), { inCombat: true, firstRound: true });
});
test("what dnd5e writes in place of numbers", () => {
  assert.deepEqual(
    versionIn(
      "Hit: (1d8 + 4 type=piercing) damage— or (2d8 + 3 type=piercing) plus (1d4 type=acid) damage if the target is Grappled by the mimic."
    ),
    {
      instead: true,
      parts: [
        { formula: "2d8 + 3", type: "piercing" },
        { formula: "1d4", type: "acid" }
      ],
      when: "the target is grappled by the mimic"
    }
  );
  assert.equal(versionIn("5 (1d6) damage. If the target is a creature, it is Prone."), null);
});
test("a charge that hits harder, without a second attack on the sheet", async () => {
  start(/It moved/);
  game.combat = null;
  const ram =
    "Hit: 1 Bludgeoning damage, or 4 Bludgeoning damage if the goat moved 20+ feet straight toward the target immediately before the hit.";
  assert.equal(await strike(attack(ram)), 4);
  const gore =
    "Hit: 6 Piercing damage. If the target is a Medium or smaller creature and the boar moved 20+ feet straight toward it immediately before the hit, the target takes an extra 3 Piercing damage and has the Prone condition.";
  assert.equal(await strike(attack(gore)), 13);
  assert.ok(foe.statuses.has("prone"));
});
