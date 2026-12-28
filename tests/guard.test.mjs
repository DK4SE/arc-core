/** A readied attack that covers a place: a goblin with a bow, and somebody who comes through the door. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, newScene, newCombat, usersAre, spent } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { readyAt } = await import("../scripts/foundry/basic-actions.mjs");
const { guards, threats, moveThrough } = await import("../scripts/foundry/opportunity.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, opportunity: true });

const DOOR = { i: 0, j: 5 },
  // From far on the right, through the door, and on.
  WAY = [10, 9, 8, 7, 6, 5, 4].map(j => ({ i: 0, j }));
let gm, hero, goblin, bow, answers, walked, shots;
beforeEach(async () => {
  const scene = newScene();
  Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  gm = player("gm");
  usersAre(gm);
  answers = [];
  walked = [];
  shots = [];
  gm.query = async (query, payload) => {
    if (query.endsWith(".dismiss")) return;
    answers.push(payload);
    return gm.says === false ? [] : payload.sections.flatMap(s => s.options).map(o => o.id);
  };
  hero = creature("Hero", { x: 1000, scene, hp: 40, owner: gm });
  goblin = creature("Goblin", { side: -1, type: "npc", x: 0, scene, owner: gm });
  game.combat.combatants = [{ tokenId: hero.token.id }, { tokenId: goblin.token.id, actor: goblin }];
  [, game.combat.combatant] = game.combat.combatants;
  bow = fake.activity(
    giveItem(goblin, "shortbow", {
      type: "weapon",
      system: { equipped: true, properties: new Set(["amm"]), range: { value: 80, long: 320, units: "ft" } }
    }),
    { Flow, kind: "ranged" }
  );
  bow.attack.type.value = "ranged";
  const { use } = bow;
  bow.use = async (usage, ...rest) => {
    shots.push({ at: hero.token.x, usage: usage.arc });
    return use.call(bow, usage, ...rest);
  };
  gm.says = true;
});
const go = async (from, to) => {
  walked.push([from, to]);
  hero.token.x = WAY[to].j * 100;
  hero.token._source = { x: hero.token.x, y: 0, elevation: 0 };
  return true;
};
const readied = () => [...goblin.effects].find(e => e.name.startsWith("Readied"));

test("it stops at the door, is shot there, and walks on", async () => {
  assert.equal(await readyAt(goblin.token, DOOR, { activity: bow }), true);
  assert.equal(readied().name, "Readied: shortbow");
  [game.combat.combatant] = game.combat.combatants;
  game.combat.turn = 1;
  assert.deepEqual(threats(hero.token, WAY), [], "the preview does not give it away");
  assert.deepEqual(
    guards(hero.token, WAY).map(g => g.at),
    [4, 5, 6]
  );
  assert.equal(await moveThrough(hero.token, WAY, go), true);
  assert.deepEqual(walked, [
    [0, 4],
    [4, 6]
  ]);
  assert.equal(answers.length, 1);
  assert.deepEqual(
    shots.map(s => [s.at, s.usage.reaction]),
    [[600, true]]
  );
  assert.equal(spent(goblin), true);
  assert.equal(readied(), undefined);
  walked = [];
  await moveThrough(hero.token, WAY, go);
  assert.deepEqual(walked, [[0, 6]], "once");
});
test("no is no for this walk, and it goes on waiting", async () => {
  await readyAt(goblin.token, DOOR, { activity: bow });
  gm.says = false;
  assert.equal(await moveThrough(hero.token, WAY, go), true);
  assert.deepEqual([answers.length, shots.length, spent(goblin)], [1, 0, false]);
  assert.ok(readied());
});
test("nobody is stopped by a friend, a spent Reaction or another place", async () => {
  await readyAt(goblin.token, { i: 9, j: 5 }, { activity: bow });
  assert.deepEqual(guards(hero.token, WAY), []);
  await readied().delete();
  goblin.flags["arc-core"] = {};
  await readyAt(goblin.token, DOOR, { activity: bow });
  assert.equal(guards(hero.token, WAY).length, 3);
  assert.deepEqual(guards(hero.token, WAY.slice(4, 5)), [], "it stands there already");
  hero.token.disposition = -1;
  assert.deepEqual(guards(hero.token, WAY), []);
  hero.token.disposition = 1;
  goblin.statusSet.add("incapacitated");
  assert.deepEqual(guards(hero.token, WAY), []);
});

test("A readied attack is not offered at the end of the turn of somebody far away", async () => {
  const { basicAction } = await import("../scripts/foundry/basic-actions.mjs");
  const { candidates } = await import("../scripts/foundry/candidates.mjs");
  const { applicable } = await import("../scripts/engine/rules.mjs");
  await basicAction("ready", goblin.token, null);
  const offered = () => applicable(candidates({ self: goblin, other: hero }), "otherTurnEnd").length;
  assert.equal(offered(), 0);
  hero.token.x = 100;
  hero.token._source = { x: 100, y: 0, elevation: 0 };
  assert.equal(offered(), 1);
});
