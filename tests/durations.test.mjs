/** When an effect ends: what the text says counts, where dnd5e's data only knows "1 round" or "1 turn". */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, giveItem, newScene, newCombat, player, usersAre } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { turnSaid, spellTime } = await import("../scripts/foundry/traits.mjs");
const { rulesFor } = await import("../scripts/foundry/candidates.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
registerAll(book);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false });

let giant, foe, scene;
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  usersAre(player("me"));
  giant = creature("Giant", { scene, type: "npc", side: -1 });
  foe = creature("Foe", { x: 100, scene, hp: 100 });
});
const item = (text, id = "breath", more = {}) => {
  const made = giveItem(giant, id, { type: "feat", ...more });
  made.system.description = { value: `<p>${text}</p>` };
  return made;
};
const ROUND = { value: 1, units: "rounds", expiry: "turnStart" },
  TURN = { value: 1, units: "turns", expiry: "turnStart" };

test("the moment that a text names", () => {
  const said = (text, duration = ROUND) => turnSaid(item(text), duration);
  assert.equal(said("Until the end of its next turn, its Speed is halved."), "targetEnd");
  assert.equal(said("Blinded until the end of your next turn.", TURN), "sourceEnd");
  assert.equal(said("Poisoned until the start of the giant's next turn."), "sourceStart");
  assert.equal(said("Slowed until the end of the target's next turn."), "targetEnd");
});
test("when a monster may act again says nothing about the effect", () => {
  const text =
    "The target has AC -2 until the end of its next turn. The dragon can't take this action again until the start of its next turn.";
  assert.equal(turnSaid(item(text), TURN), "targetEnd");
});
test("two moments in one text, or a time of its own, change nothing", () => {
  assert.equal(turnSaid(item("Until the end of its next turn. Until the start of your next turn."), ROUND), null);
  assert.equal(turnSaid(item("Until the end of its next turn."), { value: 60, units: "seconds" }), null);
});
test("a potion lasts as long as its text says", () => {
  const potion = item("For 1 minute after you drink this potion, you resist all damage.", "p", { type: "consumable" });
  assert.equal(spellTime(potion, { value: 600, units: "seconds" }).value, 60);
});
test("a monster's own words come before the rule of a class or a spell with the same name", () => {
  const web = item("Dexterity Saving Throw : DC 13. Failure : The target is Restrained.", "web"),
    parry = item("Trigger: it is hit. Response: it adds 2 to its AC against that attack.", "parry"),
    evasion = item("It takes no damage from a save for half damage.", "evasion");
  assert.notEqual(rulesFor(web).from, "rule book");
  assert.equal(rulesFor(parry).from, "rule book");
  assert.equal(rulesFor(evasion).from, "rule book");
  const spell = giveItem(foe, "web", { type: "spell" });
  assert.equal(rulesFor(spell).from, "rule book");
  // Nor is the Shield on an arm the spell, for a monster or a character.
  const worn = { name: "Shield", type: "equipment", system: { identifier: "shield", type: { value: "shield" } } };
  assert.notEqual(rulesFor(worn).from, "rule book");
  assert.equal(rulesFor({ ...worn, type: "spell" }).from, "rule book");
});
test("boots that name nobody are for whoever wears them", () => {
  const boots = giveItem(giant, "boots-of-speed", { type: "equipment" }),
    click = fake.activity(boots, { type: "utility", Flow });
  game.user = { ...game.user, targets: new Set([{ document: foe.token }]) };
  assert.deepEqual(
    new Flow(click, { usage: {} }).findTargets().map(t => t.actor.name),
    ["Giant"]
  );
});
test("the time of an immunity is not the time of the effect", () => {
  const day = { value: 86400, units: "seconds", expiry: "turnStart" },
    immune = "Success: The target is immune to this Drone for 24 hours.",
    again = "The target is Unconscious and repeats the save at the end of each of its turns.";
  assert.equal(
    spellTime(item(`${again} The target succeeds automatically after 10 minutes. ${immune}`), day).value,
    600
  );
  assert.equal(spellTime(item(`${again} ${immune}`, "song"), day).value, null);
  assert.equal(spellTime(item(`The target is possessed for 24 hours. ${again}`, "ghost"), day).value, 86400);
  const roar = item("The target has the Frightened condition until the start of the lion's next turn.", "roar");
  assert.equal(spellTime(roar, { value: 1, units: "minutes" }).value, null);
});
test("engulfed: hurt at the start of each turn, until a save, whatever happens to objects", async () => {
  const { readClauses } = await import("../scripts/engine/clauses.mjs");
  const read = readClauses(
    "Strength Saving Throw: DC 23, each creature. Failure: The target is engulfed. A nonmagical object is destroyed after spending 1 minute engulfed. " +
      "While engulfed, a creature takes 21 (6d6) Force damage at the start of each of its turns, is suffocating, has the Restrained condition, and repeats the save at the end of each of its turns."
  );
  const held = read.stages[0].clauses.find(c => c.statuses.includes("restrained"));
  assert.deepEqual(held.marks.ongoing, { formula: "6d6", type: "force", when: "start" });
  assert.equal(held.seconds, undefined);
});
