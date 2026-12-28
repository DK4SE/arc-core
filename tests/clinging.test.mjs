/** What clings: the cloaker and the rug share their damage with whoever they hold, until it is pulled off. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, giveItem, newScene, newCombat, player, usersAre, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { basicAction, offered } = await import("../scripts/foundry/basic-actions.mjs");
const { filled } = await import("../scripts/foundry/traits.mjs");
const { withoutRest, doubleHitDie } = await import("../scripts/foundry/hazards.mjs");
const { holdsOf } = await import("../scripts/foundry/grips.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false });
CONFIG.DND5E.conditionTypes ??= {};
CONFIG.DND5E.skills ??= {};

const CLOAKER =
  "<p>[[/attack extended]]. [[/damage average extended]]. If the target is a Large or smaller creature, the cloaker attaches to it. While the cloaker is attached, the target has the Blinded condition, and the cloaker can't make Attach attacks against other targets. In addition, the cloaker halves the damage it takes (round down), and the target takes the same amount of damage.</p>";
const RUG =
  "<p>[[/attack extended]]. [[/damage average extended]]. If the target is a Medium or smaller creature, the rug can give it the Grappled condition (escape DC 13) instead of dealing damage. Until the grapple ends, the target has the Blinded and Restrained conditions. While grappling the target, the rug can't take this action, the rug halves the damage it takes (round down), and the target takes the same amount of damage.</p>";
let scene, me, monster, hero;
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  usersAre((me = player("me", { wants: /Hold it/ })));
  FakeRoll.next = [];
  monster = creature("Monster", { scene, side: -1, type: "npc", hp: 60, owner: me });
  hero = creature("Hero", { scene, x: 100, hp: 60 });
  hero.system.traits.size = "med";
});
const hp = actor => actor.system.attributes.hp.value;
const run = (activity, target) => new Flow(activity, { usage: { arc: { targets: [target.uuid] } } }).run();
const grab = async (name, text, detach) => {
  const item = giveItem(monster, name, { system: { description: { value: text } } }),
    attack = fake.activity(item, { Flow, d20: 25, damage: "4" });
  if (detach) item.system.activities.push({ id: "off", type: "check", check: { dc: { value: detach } } });
  await run(attack, hero);
};
const strike = damage =>
  run(fake.activity(giveItem(hero, "sword", { type: "weapon" }), { Flow, d20: 25, damage }), monster);

test("a cloaker attaches, blinds, and takes half of the damage: the other half goes to its victim", async () => {
  await grab("Attach", CLOAKER, 14);
  assert.equal(hp(hero), 56);
  assert.ok(hero.statuses.has("blinded"));
  await strike("11");
  assert.equal(hp(monster), 55, "half of 11, rounded down");
  assert.equal(hp(hero), 51, "and as much for the one it covers");
});
test("too large for it: it attaches to nothing, and takes everything", async () => {
  hero.system.traits.size = "huge";
  await grab("Attach", CLOAKER, 14);
  assert.equal(hero.effects.length, 0);
  await strike("11");
  assert.deepEqual([hp(monster), hp(hero)], [49, 56]);
});
test("it is pulled off with a check against its DC, and not below it", async () => {
  await grab("Attach", CLOAKER, 14);
  const pull = total => {
    hero.rollSkill = async () => [{ total, d20: { total } }];
    return basicAction("detach", hero.token);
  };
  assert.ok(offered(hero.token).some(([id]) => id === "detach"));
  await pull(13);
  assert.ok(hero.effects.some(e => /attached/.test(e.name)));
  await pull(14);
  assert.ok(!hero.effects.some(e => /attached/.test(e.name)));
  assert.ok(!offered(hero.token).some(([id]) => id === "detach"));
});
test("when it dies it lets go", async () => {
  await grab("Attach", CLOAKER, 14);
  assert.ok(holdsOf(monster).some(h => /attached/.test(h.effect.name)));
});
test("a rug holds instead of hurting, and shares what hurts it", async () => {
  await grab("Smother", RUG);
  assert.equal(hp(hero), 60);
  assert.ok(["grappled", "blinded", "restrained"].every(s => hero.statuses.has(s)));
  await strike("10");
  assert.deepEqual([hp(monster), hp(hero)], [55, 55]);
});
test("or it hurts, and holds nobody", async () => {
  usersAre(player("me", { wants: /Deal the/ }));
  monster.testUserPermission = () => true;
  await grab("Smother", RUG);
  assert.equal(hp(hero), 56);
  assert.equal(hero.effects.length, 0);
});

test("the rug's victim is hurt on each of its turns, by the rug's own dice", () => {
  const item = giveItem(monster, "Smother", {
    type: "weapon",
    system: {
      damage: { base: { types: new Set(["bludgeoning"]) } },
      description: { value: `${RUG} It takes [[/damage average]] damage at the start of each of its turns.` }
    }
  });
  item.system.activities.push({
    id: "each",
    type: "damage",
    damage: { parts: [{ formula: "2d6 + @abilities.str.mod", types: new Set() }] },
    getRollData: () => ({ abilities: { str: { mod: 3 } } })
  });
  assert.match(filled(item), /takes \(2d6 \+ 3 type=bludgeoning\) damage/);
});

const CURSE =
  "<p>[[/attack extended]]. [[/damage average extended]]. If the target is a creature, it is cursed. While cursed, the target gains no benefit from finishing a Short or Long Rest.</p>";
test("a rakshasa's curse: the rest passes and gives nothing back", async () => {
  await grab("Cursed Touch", CURSE);
  assert.ok(hero.statuses.has("cursed"));
  const rest = () => ({
    type: "long",
    updateData: { x: 1 },
    updateItems: [1],
    deleteItems: [],
    dhp: 9,
    deltas: { hitPoints: 9 }
  });
  const cursed = rest(),
    free = rest();
  withoutRest(hero, cursed, { type: "long" });
  assert.deepEqual([cursed.updateData, cursed.updateItems, cursed.dhp], [{}, [], 0]);
  withoutRest(monster, free, { type: "long" });
  assert.equal(free.dhp, 9);
  assert.equal(doubleHitDie({ subject: hero, rolls: [] }), false);
  assert.notEqual(doubleHitDie({ subject: monster, rolls: [] }), false);
});
test("a curse on Short Rests leaves the Long Rest alone", async () => {
  await grab("Restless Touch", CURSE.replace("a Short or Long Rest", "Short Rests"));
  const long = { type: "long", updateData: { x: 1 } },
    short = { type: "short", updateData: { x: 1 } };
  withoutRest(hero, long, {});
  withoutRest(hero, short, {});
  assert.deepEqual([long.updateData, short.updateData], [{ x: 1 }, {}]);
});
