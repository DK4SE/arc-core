/** Areas on the map: who saves, when, against what, and how often in a turn. As the 2024 spells say. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, newScene, newCombat, player, usersAre, posted, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { savesOf } = await import("../scripts/foundry/traits.mjs");
registerAll(book);

const zones = id => book.get(id).filter(r => r.holder === "zone");
const word = (id, name) => book.get(id).some(r => r.do[name]);

test("only the areas that say so make nobody save when they are cast", () => {
  for (const id of ["web", "sleet-storm", "zone-of-truth", "caltrops", "ball-bearings"])
    assert.ok(word(id, "areaOnly"), id);
  for (const id of ["moonbeam", "cloudkill", "grease", "insect-plague", "wall-of-fire"])
    assert.ok(!word(id, "areaOnly"), id);
});
test("'only once per turn' is said by these, and not by Grease or Wall of Fire", () => {
  const once = id => zones(id).every(r => r.do.replay?.once ?? r.when === "zoneInside");
  for (const id of [
    "blade-barrier",
    "cloudkill",
    "moonbeam",
    "black-tentacles",
    "insect-plague",
    "spirit-guardians",
    "cloud-of-daggers",
    "conjure-animals",
    "wall-of-thorns",
    "symbol"
  ])
    assert.ok(once(id), id);
  for (const id of ["grease", "wall-of-fire", "sleet-storm", "web"]) assert.ok(!once(id), id);
});
test("a wall that is already there has a save, or damage, of its own", () => {
  assert.equal(zones("wall-of-thorns")[0].do.replay.named, "Traversal Save");
  assert.equal(zones("wall-of-ice")[0].do.replay.named, "Frigid Air");
  assert.equal(zones("wall-of-fire")[0].do.replay.type, "damage");
});
test("webs hold; they burn only when somebody sets them on fire", () => {
  const held = book.get("web").find(r => r.do.effect);
  assert.deepEqual(held.do.effect.status, ["restrained"]);
  assert.equal(held.do.effect.inArea, true);
  assert.ok(word("web", "noDamage"));
});
test("Earthquake goes by the caster's turn and breaks Concentration", () => {
  assert.deepEqual(
    zones("earthquake").map(r => r.when),
    ["zoneCasterTurnEnd"]
  );
  assert.ok(word("earthquake", "loseConcentration") && word("sleet-storm", "loseConcentration"));
});
test("a save without an ability takes the one its text names", () => {
  const save = (ability, value) => ({
    save: { ability: new Set(ability) },
    item: { type: "spell", system: { description: { value } } }
  });
  assert.deepEqual(savesOf(save([""], "<p>The target makes a Wisdom saving throw.</p>")), ["wis"]);
  assert.deepEqual(savesOf(save([], "<p>It rolls [[/save ability=dex dc=15]].</p>")), ["dex"]);
  assert.deepEqual(savesOf(save(["str", "dex"], "A Wisdom saving throw")), ["str", "dex"]);
  assert.deepEqual(savesOf(save([], "")), ["con"]);
});

/* The same, played */

const { Flow } = await import("../scripts/foundry/flow.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { turnMoment, registerTurns } = await import("../scripts/foundry/turns.mjs");
registerTurns();
fake.usePrepare(prepareAttack);
let scene, caster, foe, rolls;
beforeEach(() => {
  Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false, environment: false });
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  scene.regions = [];
  newCombat();
  usersAre(Object.assign(player("gm"), { isGM: true, isSelf: true }));
  game.users.activeGM = game.users[0];
  posted.length = 0;
  caster = creature("Caster", { scene, hp: 40 });
  foe = creature("Foe", { side: -1, x: 100, scene, type: "npc", hp: 200 });
  rolls = 0;
  foe.rollSavingThrow = async () => (rolls++, [{ total: 1, isSuccess: false }]);
});
/** The spell, its activities by name, and the area it put on the squares from x = 100 on. */
function cast(id, list) {
  const item = fake.giveItem(caster, id, { type: "spell", system: { level: 6, description: { value: "" } } });
  const all = list.map(a => fake.activity(item, { Flow, damage: "1", ...a }));
  item.system.activities.get = id => all.find(a => a.id === id);
  const region = {
    id,
    uuid: `Region.${id}`,
    name: id,
    parent: scene,
    flags: { dnd5e: { activity: all[0].uuid, item: item.uuid, spellLevel: 6 } }
  };
  scene.regions.push(region);
  for (const t of scene.tokens) t.testInsideRegion = (r, at = t) => (at.x ?? t.x) >= 100 && (at.x ?? t.x) < 200;
  return { item, all, region };
}
const lost = () => 200 - foe.system.attributes.hp.value;
const settle = () => new Promise(done => setTimeout(done, 60));
async function walkTo(actor, x) {
  const token = actor.token,
    from = { x: token.x, y: token.y, elevation: 0 };
  token.x = x;
  Hooks.callAll("moveToken", token, { origin: from, passed: { waypoints: [{ x, y: token.y, elevation: 0 }] } }, {});
  await settle();
}

test("Moonbeam: entering and then ending the turn there is one save, Grease is two", async () => {
  for (const [id, times] of [
    ["moonbeam", 1],
    ["grease", 2]
  ]) {
    foe.token.x = 300;
    scene.regions.length = 0;
    cast(id, [{ type: "save" }]);
    rolls = 0;
    await walkTo(foe, 100);
    assert.equal(rolls, 1, `${id}: entered`);
    await turnMoment(foe, "turnEnd");
    assert.equal(rolls, times, id);
  }
});
test("Wall of Ice: who walks through what is left of it takes the Frigid Air", async () => {
  cast("wall-of-ice", [
    { type: "save", name: "Create Globe", damage: "60" },
    { type: "save", name: "Frigid Air", damage: "7" }
  ]);
  foe.token.x = 300;
  await walkTo(foe, 100);
  assert.equal(lost(), 7);
});
test("Wall of Fire: no save for whoever is in it", async () => {
  cast("wall-of-fire", [
    { type: "save", name: "Create Wall", damage: "60" },
    { type: "damage", damage: "9" }
  ]);
  await turnMoment(foe, "turnEnd");
  assert.deepEqual([rolls, lost()], [0, 9]);
});
test("Web: no fire, Restrained with the DC to get out, free once outside", async () => {
  const { all } = cast("web", [{ type: "save", damage: "50" }]);
  await turnMoment(foe, "turnStart");
  assert.equal(lost(), 0);
  const held = foe.effects.find(e => e.name === "Webbed");
  assert.ok(held?.statuses.has("restrained"));
  assert.equal(held.flags["arc-core"].effect.dc, 13);
  await walkTo(foe, 300);
  assert.equal(
    foe.effects.some(e => e.name === "Webbed"),
    false
  );
  // Casting it asks nobody for a save.
  rolls = 0;
  foe.token.x = 100;
  const log = await new Flow(all[0], {
    usage: { arc: { targets: [foe.uuid] } },
    results: { templates: [scene.regions[0]] }
  }).run();
  assert.equal(rolls, 0);
  assert.match(log.lines.map(l => l.text).join("\n"), /saves then/);
});
test("Earthquake: at the end of the caster's turn, not of the others", async () => {
  cast("earthquake", [{ type: "save", name: "Cast" }]);
  await turnMoment(foe, "turnEnd");
  assert.equal(rolls, 0);
  await turnMoment(caster, "turnEnd");
  assert.equal(rolls, 1);
});

test("Moonbeam moved onto a creature: it saves, and not again in the same turn", async () => {
  const { region } = cast("moonbeam", [{ type: "save" }]);
  Object.assign(region.flags, {});
  foe.token.x = 300;
  let left = 100;
  for (const t of scene.tokens) t.testInsideRegion = (r, at = t) => (at.x ?? t.x) === left;
  Hooks.callAll("createRegion", region);
  await settle();
  left = 300;
  Hooks.callAll("updateRegion", region, { shapes: [] });
  await settle();
  assert.equal(rolls, 1, "the beam came");
  await turnMoment(foe, "turnEnd");
  assert.equal(rolls, 1, "only once per turn");
  // A change of colour is no movement.
  game.combat.round++;
  Hooks.callAll("updateRegion", region, { color: "#fff" });
  await settle();
  assert.equal(rolls, 1);
});
test("what a spell brings has its area around it, wherever it goes", async () => {
  const { item } = cast("conjure-animals", [{ type: "summon" }, { type: "save", damage: "5" }]);
  scene.regions.length = 0;
  const pack = creature("Pack", { scene, x: 900, hp: 1 });
  pack.flags.dnd5e = { summon: { origin: item.uuid, activity: item.system.activities[0].id, level: 6 } };
  foe.token.x = 300;
  await turnMoment(foe, "turnEnd");
  assert.equal(rolls, 0, "far away");
  game.combat.round++;
  await walkTo(pack, 500);
  assert.equal(rolls, 1, "the pack came within 10 feet");
  await turnMoment(foe, "turnEnd");
  assert.equal(rolls, 1, "once per turn");
  game.combat.round++;
  await walkTo(foe, 1500);
  await walkTo(foe, 700);
  assert.equal(rolls, 2, "it came back to the pack");
  await turnMoment(caster, "turnEnd");
  assert.equal(rolls, 2);
});
test("Flaming Sphere: 5 feet at the end of a turn, or right onto the creature", async () => {
  const { item } = cast("flaming-sphere", [{ type: "summon" }, { type: "save", damage: "5" }]);
  scene.regions.length = 0;
  const ball = creature("Sphere", { scene, x: 900, hp: 1 });
  ball.flags.dnd5e = { summon: { origin: item.uuid, activity: item.system.activities[0].id, level: 2 } };
  foe.token.x = 300;
  await walkTo(ball, 400);
  assert.equal(rolls, 0, "beside it, its turn has not ended");
  await turnMoment(foe, "turnEnd");
  assert.equal(rolls, 1);
  game.combat.round++;
  await walkTo(ball, 300);
  assert.equal(rolls, 2, "onto it");
});

test("Prismatic Spray: an 8 is two other rays", async () => {
  const { draw } = await import("../scripts/foundry/rays.mjs"),
    dice =
      (...list) =>
      async () =>
        list.shift();
  assert.deepEqual(await draw(dice(3)), [3]);
  assert.deepEqual(await draw(dice(8, 8, 2, 8, 7)), [2, 7]);
  assert.deepEqual(await draw(async () => 8), []);
});
test("Prismatic Spray: one kind of damage, halved by a save; Indigo only for who fails", async () => {
  const { all } = cast("prismatic-spray", [{ type: "save", damage: "50" }]);
  scene.regions.length = 0;
  const [rule] = book.get("prismatic-spray");
  assert.deepEqual(
    rule.do.rays.list.map(r => r.type ?? r.effect),
    ["fire", "acid", "lightning", "poison", "cold", "indigo", "violet"]
  );
  const log = await new Flow(all[0], { usage: { arc: { targets: [foe.uuid] } } }).run(),
    said = log.lines.map(l => l.text).join("\n");
  assert.match(said, /Foe: \w+ ray/);
  assert.doesNotMatch(said, /50 slashing/);
});
test("a breath spares the dragon it comes from, a ball of fire does not spare who stands in it", async () => {
  for (const [type, hurt] of [
    ["cone", false],
    ["line", false],
    ["sphere", true]
  ]) {
    caster.token.x = 100;
    caster.system.attributes.hp.value = 40;
    caster.rollSavingThrow = async () => [{ total: 1, isSuccess: false }];
    const { all, region } = cast(`breath-${type}`, [{ type: "save", damage: "7" }]);
    all[0].target = { template: { type } };
    await new Flow(all[0], { usage: {}, results: { templates: [region] } }).run();
    assert.equal(caster.system.attributes.hp.value < 40, hurt, type);
  }
});

/* What the check against the book of spells found */

const usedAt = async (all, n = 0, targets = [foe.uuid]) =>
  (await new Flow(all[n], { usage: { arc: { targets } } }).run()).lines.map(l => l.text).join("\n");

test("Spike Growth, Heroism's temporary Hit Points and Meld into Stone's damage do not come with the cast", async () => {
  for (const [id, type] of [
    ["spike-growth", "damage"],
    ["meld-into-stone", "damage"],
    ["heroism", "heal"],
    ["aura-of-life", "heal"]
  ]) {
    const { all } = cast(id, [{ type, damage: "9" }]);
    foe.system.attributes.hp.value = 150;
    await usedAt(all);
    assert.equal(foe.system.attributes.hp.value, 150, id);
    assert.ok(!foe.system.attributes.hp.temp, id);
  }
});
test("Prismatic Wall: a save and a color for every layer", async () => {
  const { all } = cast("prismatic-wall", [{ type: "save", damage: "50" }]);
  scene.regions.length = 0;
  const said = await usedAt(all);
  for (const color of ["Red", "Orange", "Yellow", "Green", "Blue", "Indigo", "Violet"])
    assert.match(said, new RegExp(`Foe: ${color} layer`));
});
test("dnd5e's own effect of an area stays away where a rule does the same", () => {
  const made = (id, type = "dnd5e.applyActiveEffect") => {
    const { item } = cast(id, [{ type: "utility" }]);
    fake.docs.set(item.uuid, item);
    return Hooks.call("preCreateRegionBehavior", { type, parent: { flags: { dnd5e: { item: item.uuid } } } });
  };
  assert.equal(made("spirit-guardians"), false);
  assert.equal(made("silence"), false);
  assert.notEqual(made("aura-of-life"), false);
  assert.notEqual(made("spirit-guardians", "dnd5e.difficultTerrain"), false);
});
test("damage without a type takes the only one its text names", async () => {
  const { saidType } = await import("../scripts/foundry/traits.mjs"),
    says = value => ({ system: { description: { value } } });
  assert.equal(saidType(says("<p>It takes 10d6 Cold damage, or half as much damage.</p>")), "cold");
  assert.equal(saidType(says("<p>It takes 1d6 Fire damage and 1d6 Cold damage.</p>")), null);
});
test("creatures of your choice: whoever is on the caster's side is left out of the area", async () => {
  for (const [text, spared] of [
    ["Each creature of your choice in the area takes 9 damage.", true],
    ["Each creature in the area takes 9 damage.", false]
  ]) {
    foe.token.disposition = caster.token.disposition;
    foe.system.attributes.hp.value = 150;
    const { item, all, region } = cast(`chosen-${spared}`, [{ type: "save", damage: "9" }]);
    item.system.description.value = `<p>${text}</p>`;
    all[0].target = { template: { type: "sphere" }, affects: { type: "creature" } };
    await new Flow(all[0], { usage: {}, results: { templates: [region] } }).run();
    assert.equal(foe.system.attributes.hp.value === 150, spared, text);
  }
});
test("a save for the unwilling: an ally does not roll, an enemy does", async () => {
  for (const friend of [true, false]) {
    foe.token.disposition = friend ? caster.token.disposition : -1;
    const { item, all } = cast(`willing-${friend}`, [{ type: "save", damage: "9" }]);
    item.system.description.value =
      "<p>An unwilling creature that succeeds on a Constitution saving throw is unaffected.</p>";
    all[0].target = { affects: { type: "creature" } };
    game.user.targets = new Set([{ document: foe.token }]);
    const flow = new Flow(all[0], { usage: {}, results: {} });
    await flow.run();
    const words = flow.log.lines.map(l => l.text).join();
    assert.equal(/is willing/.test(words), friend, words);
    assert.equal(/ save \d+ vs/.test(words), !friend, words);
  }
});
test("creature types: a spell for Humanoids does nothing to a Beast, and Constructs pass Flesh to Stone", async () => {
  const { passesAlways } = await import("../scripts/engine/plans.mjs"),
    { priceOf } = await import("../scripts/foundry/facts.mjs");
  assert.deepEqual(passesAlways("On a success, nothing. Constructs automatically succeed on the save."), ["construct"]);
  assert.deepEqual(
    passesAlways("Constructs, Elementals, Oozes, Plants, and Undead succeed on the save automatically."),
    ["construct", "elemental", "ooze", "plant", "undead"]
  );
  assert.deepEqual(passesAlways("A creature must succeed on a save."), []);
  const use = async (id, type) => {
    foe.token.disposition = -1;
    foe.system.details = { type: { value: type } };
    foe.system.attributes.hp.value = 150;
    const { all } = cast(id, [{ type: "save", damage: "9" }]);
    all[0].target = { affects: { type: "creature" } };
    const flow = new Flow(all[0], { usage: { arc: { targets: [foe.uuid] } }, results: {} });
    await flow.run();
    return foe.system.attributes.hp.value < 150;
  };
  assert.equal(await use("hold-person", "beast"), false);
  assert.equal(await use("hold-person", "humanoid"), true);
  assert.equal(await use("dominate-beast", "beast"), true);
  assert.equal(await use("horrific-visage", "undead"), false);
  delete foe.system.details;
  const price = (identifier, value) =>
    priceOf({
      activation: { type: "action" },
      item: { type: "consumable", name: identifier, system: { identifier, type: { value } } }
    });
  assert.equal(price("cloud-potion-of-giant-strength", "potion"), "bonus");
  assert.equal(price("acid", "potion"), "action");
  assert.equal(price("boots-of-speed"), "bonus");
});
test("a healing wave with creatures to choose leaves the enemies out", async () => {
  const text = "<p>Choose up to six creatures in a 30-foot-radius Sphere. Each target regains Hit Points.</p>";
  for (const friend of [true, false]) {
    foe.token.disposition = friend ? caster.token.disposition : -1;
    foe.system.attributes.hp.value = 100;
    const { item, all, region } = cast(`wave-${friend}`, [{ type: "heal", damage: "9" }]);
    item.system.description.value = text;
    all[0].target = { template: { type: "sphere" }, affects: { type: "creature" } };
    const flow = new Flow(all[0], { usage: {}, results: { templates: [region] } });
    await flow.run();
    assert.equal(
      flow.targets.some(t => t.actor === foe),
      friend
    );
  }
});
