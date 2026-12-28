/** Maps in metres: a square is 1.5 m, and it is still 5 feet for every rule. */
import test, { beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, newScene, newCombat, usersAre, docs } = fake;
const { distance, activityFacts } = await import("../scripts/foundry/facts.mjs");
const { readable, canvasFeet } = await import("../scripts/foundry/units.mjs");
const { act } = await import("../scripts/foundry/authority.mjs");
const { movementOf, grant, unprovoking } = await import("../scripts/foundry/walk.mjs");
const { rangeOf } = await import("../scripts/foundry/aim.mjs");
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, moveLimit: true });

const { grid } = canvas.scene,
  before = { ...grid };
let hero, foe;
beforeEach(() => {
  docs.clear();
  Object.assign(grid, { units: "m", distance: 1.5 });
  const scene = newScene(),
    me = player("me", { gm: true });
  usersAre(me);
  hero = creature("Hero", { owner: me, scene });
  foe = creature("Foe", { side: -1, x: 100, scene });
  hero.system.attributes.movement = { walk: 30, units: "ft" };
  hero.token.movementHistory = [];
  newCombat();
  game.combat.combatants = [{ actor: hero, tokenId: hero.token.id }];
  game.combat.combatant = game.combat.combatants[0];
  game.combat.started = true;
});
after(() => Object.assign(grid, before));
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);

test("the square beside it is 5 feet away, and lengths read as people write them", () => {
  near(distance(hero.token, foe.token), 5);
  assert.deepEqual([readable(7.5), readable(1.4999999), canvasFeet(30)], [7.5, 1.5, 9]);
});
test("a Speed of 30 feet is 9 m, however the scene spells it", () => {
  for (const units of ["m", "metros"]) {
    grid.units = units;
    near(movementOf(hero.token).left, 9);
  }
  hero.system.attributes.movement = { walk: 9, units: "m" };
  near(movementOf(hero.token).left, 9);
});
test("movement on top: half of 9 m is 4.5 m, and only those are safe", async () => {
  await grant(hero.token, 4.5, { safe: true });
  near(movementOf(hero.token).left, 13.5);
  assert.deepEqual([0, 3, 4.5].map(unprovoking(hero.token)), [true, true, false]);
});
test("a push of 10 feet is two squares, and 10 feet up are 3 m", async () => {
  const went = [];
  foe.token.move = async ([to]) => (went.push(to), Object.assign(foe.token, to), true);
  const pushed = await act("push", { token: foe.token.uuid, from: hero.token.uuid, feet: 10 });
  assert.deepEqual([went[0].x, pushed.feet], [300, 10]);
  const lifted = await act("lift", { token: foe.token.uuid, feet: 10 });
  near(went[1].elevation, 3);
  assert.equal(lifted.feet, 10);
});
test("a bow written in metres has its ranges in feet", () => {
  const bow = giveItem(hero, "shortbow", { type: "weapon", system: { range: { value: 24, long: 96, units: "m" } } }),
    shot = fake.activity(bow, { type: "attack", attack: "rwak" });
  shot.attack = { type: { value: "ranged", classification: "weapon" } };
  near(rangeOf(shot).near, 80);
  near(rangeOf(shot).far, 320);
  near(activityFacts(shot).range, 80);
});
