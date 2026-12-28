/** Hands: what is held, and what needs one free. */
import test from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { handsAgainst, inHands, noHandFor } = await import("../scripts/foundry/hands.mjs"),
  { heightSpan, aimedHeight } = await import("../scripts/engine/anchor.mjs"),
  { timeIn } = await import("../scripts/foundry/effect-library.mjs");

fake.SETTINGS.freeHands = "characters";
/** Somebody holding these: { id: [type, value, ...properties] }. */
function bearer(things = {}, { type = "character", features = [] } = {}) {
  const actor = fake.creature("Aoth", { scene: fake.newScene(), features });
  actor.type = type;
  for (const [id, [kind, value, ...properties]] of Object.entries(things))
    fake.giveItem(actor, id, {
      type: kind,
      system: { equipped: true, type: { value }, properties: new Set(properties) }
    });
  return actor;
}
const cast = (actor, ...properties) =>
    handsAgainst({
      actor,
      type: "utility",
      item: { type: "spell", name: "Druidcraft", flags: {}, system: { properties: new Set(properties) } }
    }),
  SWORD = ["weapon", "martialM"],
  SHIELD = ["equipment", "shield"],
  STAFF = ["weapon", "simpleM", "foc", "ver"];

test("both hands full: no gestures, and the sentence names what is in them", () => {
  const full = bearer({ sword: SWORD, shield: SHIELD });
  assert.equal(cast(full, "somatic"), "No free hand for the Somatic component (sword, shield).");
  assert.equal(cast(full, "vocal"), null, "words need no hand");
  assert.equal(cast(bearer({ sword: SWORD }), "somatic", "material"), null, "one is free");
});
test("a torch that burns takes a hand", () => {
  const actor = bearer({ sword: SWORD });
  fake.giveItem(actor, "torch", { type: "consumable" });
  assert.equal(noHandFor(actor, "Torch"), null);
  actor.token.flags = { "arc-core": { light: { item: actor.items.find(i => i.name === "torch").id } } };
  assert.deepEqual(
    inHands(actor).map(h => h.name),
    ["torch", "sword"]
  );
  assert.match(cast(actor, "somatic"), /\(torch, sword\)/);
  assert.match(noHandFor(actor, "Grapple"), /^No free hand for Grapple/);
  assert.equal(noHandFor(actor, "Lamp", { light: true }), null, "another light takes the place of the first");
});
test("the hand with the focus makes the gestures of a spell that needs the focus, and of no other", () => {
  const actor = bearer({ staff: STAFF, shield: SHIELD });
  assert.equal(cast(actor, "somatic", "material"), null);
  assert.match(cast(actor, "somatic"), /Somatic/);
  assert.equal(
    cast(bearer({ mace: SWORD, shield: SHIELD, emblem: ["equipment", "trinket"] }), "somatic", "material"),
    null
  );
});
test("War Caster waves the weapon, but a component still has to be held", () => {
  const actor = bearer({ sword: SWORD, shield: SHIELD }, { features: ["war-caster"] });
  assert.equal(cast(actor, "somatic"), null);
  assert.match(cast(actor, "somatic", "material"), /Material/);
});
test("a claw is no weapon in the hand, monsters are not counted, and nobody is when it is off", () => {
  assert.equal(cast(bearer({ claw: ["weapon", "natural"], bite: ["weapon", "natural"] }), "somatic"), null);
  const monster = bearer({ sword: SWORD, shield: SHIELD }, { type: "npc" });
  assert.equal(cast(monster, "somatic"), null);
  fake.SETTINGS.freeHands = "all";
  assert.match(cast(monster, "somatic"), /Somatic/);
  fake.SETTINGS.freeHands = "never";
  assert.equal(cast(bearer({ sword: SWORD, shield: SHIELD }), "somatic"), null);
  fake.SETTINGS.freeHands = "characters";
});
test("two-handed: a shield is in the way, another weapon is put away", () => {
  const actor = bearer({ maul: ["weapon", "martialM", "two"], sword: SWORD }),
    maul = actor.items.find(i => i.name === "maul");
  assert.equal(handsAgainst({ actor, item: maul, type: "attack" }), null);
  const other = bearer({ maul: ["weapon", "martialM", "two"], shield: SHIELD });
  assert.equal(
    handsAgainst({ actor: other, item: other.items.find(i => i.name === "maul"), type: "attack" }),
    "maul needs both hands (shield)."
  );
});
test("the height of an area", () => {
  assert.deepEqual(heightSpan("sphere", { at: 10, size: 20 }), { bottom: -10, top: 30 });
  assert.deepEqual(heightSpan("cylinder", { at: 0, size: 10, height: 40 }), { bottom: 0, top: 40 });
  assert.deepEqual(heightSpan("cube", { at: 5, size: 15 }), { bottom: 5, top: 20 });
  assert.equal(heightSpan("cone", { at: 0, size: 15 }), null);
  assert.equal(aimedHeight({ under: 30, inside: [0], own: 5 }), 30);
  assert.equal(aimedHeight({ inside: [40, 0], own: 5 }), 0);
  assert.equal(aimedHeight({ own: 5 }), 5);
});
test("the time of an effect, in words", () => {
  assert.deepEqual(
    [{ value: 1, units: "minutes" }, { seconds: 3600 }, { value: 600, units: "seconds" }, { rounds: 1 }, {}].map(
      timeIn
    ),
    ["1 minute", "1 hour", "10 minutes", "1 round", ""]
  );
});
