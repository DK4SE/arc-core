/** Blocks of a stat block's fighting traits, and the account that says which sentences nobody carries out. */
import test from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, newScene, usersAre, newCombat, activity: act, affect } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { account, leftOf } = await import("../scripts/engine/account.mjs");
const { saveMultiplier } = await import("../scripts/engine/core-rules.mjs");
const { readClauses } = await import("../scripts/engine/clauses.mjs");
const { readTraits, readWeapon } = await import("../scripts/engine/traits.mjs");
const { standing } = await import("../scripts/foundry/auras.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");
const { breakFree } = await import("../scripts/foundry/deeds.mjs");
const { leftFor, monsterLevel } = await import("../scripts/foundry/judged.mjs");
const { turnMoment } = await import("../scripts/foundry/turns.mjs");
const { setStatus } = await import("../scripts/foundry/effects.mjs");
const { sealOf } = await import("../scripts/ui/seals.mjs");
registerAll(book);
Object.assign(fake.SETTINGS, { enabled: true, promptSeconds: 0, textReader: true });
CONFIG.DND5E.conditionTypes ??= {};
CONFIG.DND5E.skills ??= {};
for (const id of ["ath", "acr", "med"]) CONFIG.DND5E.skills[id] ??= { label: id };

const me = player("me");
let scene;
test.beforeEach(() => {
  scene = newScene();
  newCombat();
  usersAre(me);
});
const beast = (name = "Beast", more = {}) =>
  creature(name, { x: 100, side: -1, type: "npc", scene, hp: 40, owner: me, ...more });
const hero = (more = {}) => creature("Hero", { x: 0, scene, owner: me, hp: 50, ...more });
const trait = (actor, name, text) => giveItem(actor, name, { system: { description: { value: `<p>${text}</p>` } } });
const hp = a => a.system.attributes.hp.value;

test("Advantage while Bloodied, and only in melee", () => {
  const [rule] = readTraits("The beast has Advantage on melee attack rolls while it is Bloodied.");
  assert.deepEqual([rule.when, rule.if, rule.do], ["attack", { selfBloodied: true, melee: true }, { advantage: true }]);
});
test("whoever is Paralyzed is Incapacitated, also where the effect does not say so", async () => {
  const { check } = await import("../scripts/engine/conditions.mjs"),
    free = { not: { selfStatus: ["incapacitated"] } },
    met = (statuses, key = "self") =>
      check(key === "self" ? free : { not: { otherStatus: ["incapacitated"] } }, {
        [key]: { statuses: new Set(statuses) }
      });
  assert.equal(met(["prone"]), true);
  for (const status of ["paralyzed", "stunned", "unconscious", "petrified", "incapacitated"]) {
    assert.equal(met([status]), false, status);
    assert.equal(met([status], "other"), false, status);
  }
});

test("Avoidance is Evasion for every ability", () => {
  const [rule] = readTraits(
    "If the beast must save to take only half damage, it instead takes no damage if it succeeds on the save and half damage if it fails."
  );
  assert.deepEqual(rule.do, { avoids: true });
  const of = (success, ability, evasion) => saveMultiplier({ success, ability, evasion, onSave: "half" });
  assert.deepEqual([of(true, "con", "any"), of(false, "con", "any")], [0, 0.5]);
  assert.deepEqual([of(true, "con", true), of(false, "con", true)], [0.5, 1], "Evasion is for Dexterity");
});
test("a shadow resists in the dark whatever is not named", () => {
  const [rule] = readTraits(
    "While in Dim Light or Darkness, the shade has Resistance to damage that isn't Force, Psychic, or Radiant."
  );
  assert.ok(rule.do.resist.includes("slashing") && !rule.do.resist.includes("force"));
  assert.deepEqual(rule.if, { selfLight: ["dim", "dark", "magical"] });
});
test("nobody near it regains Hit Points, friend or enemy, but it does, also while Incapacitated", async () => {
  const lord = beast("Lord"),
    friend = beast("Friend", { x: 200 }),
    h = hero(),
    far = hero({ x: 9000 });
  trait(lord, "life-blight", "Creatures within 60 feet of the lord can't regain Hit Points.");
  const stopped = a => standing(a, {}, "healing").some(c => c.rule.do.noHealing);
  assert.deepEqual([h, friend, lord, far].map(stopped), [true, true, false, false]);
  await setStatus(lord, "stunned", new Log());
  assert.ok(stopped(h));
});
test("barbs hurt whoever holds it and whoever it holds, and nobody else", async () => {
  const devil = beast("Devil"),
    held = hero(),
    holder = hero({ x: 200 }),
    other = hero({ x: 100, y: 100 });
  trait(
    devil,
    "barbs",
    "At the start of each of its turns, the devil deals 5 (1d10) Piercing damage to any creature it is grappling or any creature grappling it."
  );
  await affect(held, "claw", devil, { statuses: ["grappled"] });
  await affect(devil, "grapple", holder, { statuses: ["grappled"] });
  await turnMoment(devil, "turnStart");
  assert.ok(hp(held) < 50 && hp(holder) < 50);
  assert.deepEqual([hp(other), hp(devil)], [50, 40]);
});
test("taking aim: Advantage on one attack, and what that hit adds", () => {
  const plain = readTraits("The scout has Advantage on the next attack roll it makes during the current turn."),
    deadly = readTraits(
      "The bandit gives itself Advantage on the next attack roll it makes during the current turn. If that attack hits, the target takes an extra 28 (8d6) Poison damage."
    );
  const of = ([rule]) => rule.do.effect.rules.map(r => [r.when, Object.keys(r.do).join()]);
  assert.deepEqual(of(plain), [["attack", "advantage,consume"]]);
  assert.deepEqual(of(deadly), [
    ["attack", "advantage"],
    ["hit", "addDamage,consume"],
    ["miss", "consume"]
  ]);
});
test("a condition that a die picks", () => {
  const { hit } = readClauses(
    "Hit: 10 Slashing damage. Until the start of the toad's next turn, the target has a condition determined by rolling 1d4: on a 1, Charmed; on a 2, Frightened; on a 3, Poisoned; or on a 4, Incapacitated."
  );
  assert.deepEqual(
    hit.map(c => [c.option, c.statuses[0], c.die, c.until]),
    [
      ["1", "charmed", 4, "sourceStart"],
      ["2", "frightened", 4, "sourceStart"],
      ["3", "poisoned", 4, "sourceStart"],
      ["4", "incapacitated", 4, "sourceStart"]
    ]
  );
});
test("a condition that comes with another, said the long way", () => {
  const { hit } = readClauses(
    "Hit: 5 Piercing damage, and the target has the Poisoned condition for 1 minute. While it has the Poisoned condition, the target has the Paralyzed condition."
  );
  assert.ok(hit.some(c => c.along === "poisoned" && c.statuses.join() === "paralyzed"));
});
test("the beak also cuts somebody beside the target", () => {
  const [rule] = readWeapon(
    "Hit: 18 (2d12 + 5) Slashing damage, and a creature within 5 feet of the target (its choice) takes 6 (1d12) Slashing damage."
  );
  assert.deepEqual(rule.do.pick, { who: "any", around: "target", within: 5 });
  assert.deepEqual(rule.do.damageOther, { formula: "1d12", type: "slashing" });
});
test("a grapple that holds on tighter is escaped with Disadvantage", async () => {
  const mimic = beast("Mimic"),
    h = hero(),
    arm = trait(mimic, "pseudopod", "Ability checks made to escape this grapple have Disadvantage."),
    asked = [];
  h.system.skills = { ath: { total: 3 }, acr: { total: 0 } };
  h.rollSkill = async how => (asked.push(!!how.disadvantage), [{ total: 5 }]);
  await affect(h, "pseudopod", mimic, { statuses: ["grappled"], item: arm.uuid, dc: 13 });
  await breakFree(h, ["grappled"], new Log());
  assert.deepEqual(asked, [true]);
});

/* The account */

const lines = (text, more = {}) => account({ text, name: "Some Trait", kind: "trait", activities: [], ...more });
test("the account keeps apart what is heard, what is a story, and what nobody carries out", () => {
  const said = lines(
    "The beast has Advantage on melee attack rolls while it is Bloodied. It can mimic any voice. The moon turns its fur to glass until dawn."
  );
  assert.deepEqual(
    said.map(l => l.state),
    ["heard", "story", "silent"]
  );
  assert.deepEqual(leftOf(said), ["The moon turns its fur to glass until dawn."]);
});
test("the seal is Partly as soon as one sentence is left, and says which", () => {
  const wolf = beast("Wolf"),
    whole = trait(wolf, "fury", "The wolf has Advantage on melee attack rolls while it is Bloodied."),
    part = trait(
      wolf,
      "glass-fury",
      "The wolf has Advantage on melee attack rolls while it is Bloodied. The moon turns its fur to glass until dawn."
    );
  assert.deepEqual([whole, part].map(monsterLevel), ["text", "partly"]);
  assert.deepEqual(leftFor(whole), []);
  assert.match(sealOf(part), /For the table: The moon turns its fur to glass/);
});
test("the card says under Why? what was left for the table", async () => {
  const wolf = beast("Wolf"),
    h = hero(),
    bite = giveItem(wolf, "bite", {
      type: "weapon",
      system: { description: { value: "<p>Hit: 5 Piercing damage. The moon turns its teeth to glass until dawn.</p>" } }
    }),
    flow = new Flow(act(bite, { Flow, damage: "1d6" }), { arc: { targets: [h] } }, { flags: {} });
  await flow.run();
  assert.ok(flow.log.why.some(w => /^For the table: The moon turns its teeth/.test(w)));
});
test("a hero's own items have no account", () => {
  const h = hero();
  assert.deepEqual(leftFor(trait(h, "gift", "The moon turns its fur to glass until dawn.")), []);
});
