/** Movement a feature gives on top of the turn's, and the robe that makes everybody save by itself. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, newScene, newCombat, usersAre, docs, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { movementOf, unprovoking } = await import("../scripts/foundry/walk.mjs");
const { inFeet, canvasFeet } = await import("../scripts/foundry/units.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, moveLimit: true });
CONFIG.DND5E.conditionTypes = {};

let scene, hero, foe;
beforeEach(() => {
  docs.clear();
  FakeRoll.next = [];
  scene = newScene();
  const me = player("me");
  usersAre(me);
  me.query = async (query, payload) => payload?.sections?.flatMap(s => s.options.map(o => o.id)) ?? [];
  hero = creature("Hero", { owner: me, scene });
  foe = creature("Foe", { hp: 60, ac: 10, side: -1, x: 100, scene });
  hero.system.attributes.movement = { walk: 30, units: "ft" };
  hero.token.movementHistory = [];
  newCombat();
  game.combat.combatants = [{ actor: hero, tokenId: hero.token.id }];
  game.combat.combatant = game.combat.combatants[0];
  game.combat.started = true;
});
/** In feet, whatever the map measures in. */
const left = () => Math.round(inFeet(movementOf(hero.token).left));
const use = async (id, options, targets = [hero]) => {
  const a = fake.activity(giveItem(hero, id), { Flow, ...options });
  a.crit = !!options.crit;
  return new Flow(a, { usage: { arc: { targets: targets.map(t => t.uuid) } } }).run();
};

test("Tactical Shift: half the Speed more, and only those feet are safe", async () => {
  giveItem(hero, "tactical-shift");
  await use("second-wind", { type: "heal", damage: "1d10", damageType: "healing" });
  assert.equal(left(), 45);
  assert.deepEqual([0, 10, 15].map(canvasFeet).map(unprovoking(hero.token)), [true, true, false]);
});
test("Instinctive Pounce: the movement comes, but it is not safe", async () => {
  giveItem(hero, "instinctive-pounce");
  await use("rage", { type: "utility", damage: null });
  assert.equal(left(), 45);
  assert.equal(unprovoking(hero.token)(0), false);
});
test("Remarkable Athlete: only after a Critical Hit", async () => {
  giveItem(hero, "remarkable-athlete");
  await use("longsword", { d20: 15 }, [foe]);
  assert.equal(left(), 30);
  await use("longsword", { d20: 20, crit: true }, [foe]);
  assert.equal(left(), 45);
});
test("somebody who cannot move gains nothing", async () => {
  giveItem(hero, "tactical-shift");
  hero.system.attributes.movement.walk = 0;
  await use("second-wind", { type: "heal", damage: "1d10", damageType: "healing" });
  assert.equal(left(), 0);
});
test("Robe of Scintillating Colors: whoever sees it saves at once, and its wearer never", async () => {
  const far = creature("Far", { side: -1, x: 1000, scene }),
    strong = creature("Strong", { side: -1, x: 200, scene });
  foe.nextSaves = [2];
  far.nextSaves = [2];
  strong.nextSaves = [19];
  await use("robe-of-scintillating-colors", { type: "utility", name: "Display Dazzling Hues", damage: null });
  assert.deepEqual(
    [foe, strong, far, hero].map(a => a.statuses.has("stunned")),
    [true, false, false, false]
  );
  assert.ok([...hero.effects].some(e => e.name === "Dazzling Hues"));
});
test("a monster's own words give it movement: Pounce, a swoop, the ink of an octopus", async () => {
  const { runs } = await import("../scripts/engine/traits.mjs");
  assert.deepEqual(runs("The dragon moves up to half its Speed, and it makes one Rend attack."), { half: true });
  assert.deepEqual(
    runs("The roc flies up to half its Fly Speed without provoking Opportunity Attacks and drops that creature."),
    {
      half: true,
      safe: true,
      by: "fly"
    }
  );
  assert.deepEqual(runs("It releases ink in a Cube, and the octopus moves up to its Swim Speed."), { by: "swim" });
  assert.equal(runs("The target moves up to its Speed away from it."), null);
  assert.equal(runs("The ghost pushes the target up to 10 feet."), null);
});
