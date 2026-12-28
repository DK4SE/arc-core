/** What happens when the GM types on a sheet, and what is refused before it costs anything. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, newScene, newCombat, player, usersAre } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { registerTurns } = await import("../scripts/foundry/turns.mjs");
const { act, wasUsed } = await import("../scripts/foundry/authority.mjs");
const { basicAction } = await import("../scripts/foundry/basic-actions.mjs");
registerAll(book);
registerTurns();
Object.assign(fake.SETTINGS, { enabled: true, economy: true, markDead: true });

let hero, foe, scene;
beforeEach(() => {
  const me = player("me");
  usersAre(me);
  game.messages = [];
  // The one screen in charge is this one.
  game.user = { id: "gm", name: "GM", isGM: true, isSelf: true, active: true, targets: new Set() };
  Object.defineProperty(game.users, "activeGM", { value: game.user, configurable: true });
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  hero = creature("Hero", { x: 0, owner: me, scene, hp: 20 });
  foe = creature("Foe", { x: 100, side: -1, type: "npc", scene, hp: 20 });
  game.combat.combatants = [{ actor: hero }, { actor: foe }];
});
/** The sheet: Foundry calls both hooks around the change. */
async function type(actor, value) {
  const changed = { system: { attributes: { hp: { value } } } },
    options = {};
  Hooks.callAll("preUpdateActor", actor, changed, options, "gm");
  actor.system.attributes.hp.value = value;
  Hooks.callAll("updateActor", actor, changed, options, "gm");
  await fake.sleep(20);
}

test("Hit Points typed on the sheet: a character at 0 falls, and wakes up when it has some again", async () => {
  await type(hero, 0);
  assert.equal(hero.statuses.has("unconscious"), true);
  await act("status", { actor: hero.uuid, status: "stable", active: true });
  await type(hero, 4);
  assert.equal(hero.statuses.has("unconscious"), false);
  assert.equal(hero.statuses.has("stable"), false);
});
test("a monster typed to 0 dies, and lives again with Hit Points; sleep is not ended by them", async () => {
  await type(foe, 0);
  assert.equal(foe.statuses.has("dead"), true);
  await type(foe, 5);
  assert.equal(foe.statuses.has("dead"), false);
  await act("status", { actor: hero.uuid, status: "unconscious", active: true });
  await type(hero, 12);
  assert.equal(hero.statuses.has("unconscious"), true);
});
test("an improvised weapon with nothing to attack with is refused, and costs nothing", async () => {
  assert.equal(await basicAction("improvised", hero.token, foe.token), false);
  assert.equal(wasUsed(hero, "action"), false);
});
