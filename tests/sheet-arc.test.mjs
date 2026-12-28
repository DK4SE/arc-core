/**
 * What ARC of today does where the 21 cases ask for something that no other test covers. Played by the real engine in the
 * simulated Foundry. A difference from the book that is known and not mended yet would be marked with gap(): it is run, it
 * fails, and the suite goes on. sheet/audit.mjs has the list. Today there is none.
 */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
import { AUDIT } from "./sheet/audit.mjs";
const { player, creature, giveItem, affect, newScene, usersAre, FakeRoll, newCombat, posted } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { overcome, turnMoment } = await import("../scripts/foundry/turns.mjs");
const { basicAction } = await import("../scripts/foundry/basic-actions.mjs");
const { markUsed } = await import("../scripts/foundry/authority.mjs");
const { setStatus } = await import("../scripts/foundry/effects.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");
const { readClauses } = await import("../scripts/engine/clauses.mjs");
const { rulesFor } = await import("../scripts/foundry/candidates.mjs");
const { auras } = await import("../scripts/foundry/auras.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, npcLegendary: false });

CONFIG.DND5E.conditionTypes ??= {};

let scene, me;
beforeEach(() => {
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  me = player("me");
  usersAre(me);
  FakeRoll.next = [];
  posted.length = 0;
  game.user.targets = new Set();
});
const answer = pattern =>
  (me.query = async (query, payload) => {
    if (query.endsWith(".dismiss")) return;
    me.asked.push(payload);
    return payload.sections
      .flatMap(s => s.options)
      .filter(o => pattern.test(o.label))
      .map(o => o.id);
  });
const hero = (more = {}) => creature("Hero", { x: 0, owner: me, scene, hp: 50, ...more });
const foe = (more = {}) => creature("Foe", { x: 100, side: -1, type: "npc", owner: me, scene, hp: 50, ...more });
const act = (item, options = {}) => fake.activity(item, { Flow, ...options });
const sword = (actor, options) =>
  act(giveItem(actor, "longsword", { type: "weapon", system: { equipped: true } }), options);
const spell = (actor, id, level, options) =>
  act(giveItem(actor, id, { type: "spell", system: { level, method: "spell", prepared: true } }), {
    classification: "spell",
    ...options
  });
const run = (activity, targets) => new Flow(activity, { usage: { arc: { targets: targets.map(t => t.uuid) } } }).run();
const offered = pattern => me.asked.some(a => a.sections.some(s => s.options.some(o => pattern.test(o.label))));
const next = () =>
  Object.assign(game.combat, { previous: { round: 2, turn: game.combat.turn }, turn: game.combat.turn + 1 });
/** A gap that is in the list: when somebody mends it, the list has to say so too. */
const gap = (id, body) => test(id, { todo: AUDIT.gaps[id].what }, body);

test("Shield is offered against a hit that it would turn into a miss", async () => {
  const h = hero({ ac: 14 });
  spell(h, "shield", 1, { type: "utility" });
  h.system.spells = { spell1: { value: 2, max: 2, level: 1 } };
  answer(/shield/i);
  await run(sword(foe(), { d20: 15 }), [h]);
  assert.ok(offered(/shield/i));
  assert.equal(h.system.attributes.hp.value, 50);
});
test("Shield is offered when Magic Missile targets its caster, and no dart hurts", async () => {
  const h = hero();
  spell(h, "shield", 1, { type: "utility" });
  h.system.spells = { spell1: { value: 2, max: 2, level: 1 } };
  answer(/shield/i);
  await run(spell(foe(), "magic-missile", 1, { type: "damage", damage: "4", damageType: "force" }), [h]);
  assert.ok(offered(/shield/i), "Shield was not offered");
  assert.equal(h.system.attributes.hp.value, 50);
});
test("Rage is over as soon as the barbarian is Incapacitated", async () => {
  const h = hero({ features: ["rage"] });
  await affect(h, "rage", h, { item: h.items[0].uuid });
  await overcome(h, { statuses: new Set(["stunned"]) });
  assert.equal(h.effects.filter(e => e.name === "rage").length, 0);
});
test("an attack on a friend does not keep Rage going", async () => {
  const h = hero({ features: ["rage"] }),
    friend = creature("Friend", { x: 100, scene, hp: 50 });
  game.combat.combatants = [{ actor: h }];
  await affect(h, "rage", h, { item: h.items[0].uuid });
  await run(sword(h), [friend]);
  next();
  answer(/nothing/);
  await turnMoment(h, "turnEnd");
  assert.equal(h.effects.length, 0);
});
test("Aura of Protection is off while its paladin is Incapacitated", async () => {
  const paladin = hero(),
    friend = creature("Friend", { x: 100, scene });
  giveItem(paladin, "aura-of-protection");
  paladin.system.classes = { paladin: { levels: 6 } };
  const there = () => auras(friend, { self: friend }, "save").length;
  const before = there();
  paladin.statusSet.add("incapacitated");
  assert.deepEqual([before, there()], [1, 0]);
});
test("a Cloak of Displacement does nothing at Speed 0, whatever the reason", async () => {
  const h = hero();
  giveItem(h, "cloak-of-displacement", { type: "equipment", system: { equipped: true, attuned: true } });
  h.system.attributes.movement.walk = 0;
  const attack = sword(foe());
  await run(attack, [h]);
  assert.ok(!attack.rolled[0].disadvantage);
});
test("a condition that ends when the watcher is Incapacitated is not one more condition for the target", () => {
  // Own words, in the shape of the ray.
  const { stages } = readClauses(
    "Strength Saving Throw: DC 15. Failure: The target has the Restrained condition until the start of the watcher's next turn or until the watcher has the Incapacitated condition."
  );
  assert.deepEqual([stages[0].clauses[0].statuses, stages[0].clauses[0].whileAble], [["restrained"], true]);
});
test("a summoned spirit without a command takes the Dodge action", async () => {
  const druid = hero(),
    spirit = creature("Bestial Spirit", { x: 100, scene, type: "npc" });
  const from = giveItem(druid, "summon-beast", {
    type: "spell",
    system: { description: { value: "<p>If you don't issue any, it takes the Dodge action and stays safe.</p>" } }
  });
  spirit.flags.dnd5e = { summon: { origin: from.uuid } };
  game.combat.combatants = [{ actor: druid }, { actor: spirit }];
  game.combat.combatant = game.combat.combatants[1];
  // Commanded: it attacked.
  await markUsed(spirit, "action");
  await turnMoment(spirit, "turnEnd");
  assert.ok(!spirit.statuses.has("dodging"));
  game.combat.turn++;
  await turnMoment(spirit, "turnEnd");
  assert.ok(spirit.statuses.has("dodging"));
});
test("the vibrations of Quivering Palm can be ended without harm", async () => {
  const monk = hero(),
    f = foe();
  giveItem(monk, "quivering-palm");
  assert.equal(await basicAction("still-the-vibrations", monk.token, f.token), false, "there are none yet");
  await affect(f, "quivering-palm", monk, { item: monk.items[0].uuid });
  assert.equal(await basicAction("still-the-vibrations", monk.token, f.token), true);
  assert.deepEqual([f.effects.length, f.system.attributes.hp.value], [0, 50]);
});

test("ordinary healing gives a dead creature nothing", async () => {
  const f = foe();
  f.system.attributes.hp.value = 0;
  await setStatus(f, "dead", new Log());
  await run(spell(hero(), "cure-wounds", 1, { type: "heal", damage: "2d8" }), [f]);
  assert.equal(f.system.attributes.hp.value, 0);
  await run(spell(hero(), "revivify", 3, { type: "heal", damage: "1" }), [f]);
  assert.deepEqual([f.system.attributes.hp.value, f.statuses.has("dead")], [1, false], "magic that revives does");
});

test("what lasts until its owner is Incapacitated ends at that moment, on everyone who has it", async () => {
  const stunned = { statuses: new Set(["stunned"]) },
    h = hero({ features: ["elemental-attunement", "bulwark-of-force", "unbreakable-majesty"] }),
    friend = creature("Friend", { x: 100, scene, hp: 20 });
  for (const id of ["elemental-attunement", "unbreakable-majesty"]) await affect(h, id, h, {});
  await affect(friend, "bulwark-of-force", h, {});
  await affect(friend, "bless", friend, {});
  await overcome(h, stunned);
  assert.deepEqual([h.effects.length, friend.effects.length], [0, 1]);
});
test("a persistent Rage goes on until its barbarian is Unconscious", async () => {
  const h = hero({ features: ["rage", "persistent-rage"] });
  await affect(h, "rage", h, {});
  await setStatus(h, "stunned", new Log());
  await overcome(h, { statuses: new Set(["stunned"]) });
  assert.ok(h.effects.some(e => e.flags["arc-core"]?.effect?.source === "rage"));
  await setStatus(h, "unconscious", new Log());
  await overcome(h, { statuses: new Set(["unconscious"]) });
  assert.ok(!h.effects.some(e => e.flags["arc-core"]?.effect?.source === "rage"));
});
test("Envenom Weapons: its poison ignores Resistance, and hurts again when the next save fails too", async () => {
  const h = hero({ features: ["sneak-attack", "envenom-weapons"] }),
    f = foe({ dr: ["poison"] });
  f.nextSaves = [1, 1];
  answer(/Envenomed/);
  const dagger = giveItem(h, "dagger", { type: "weapon", system: { equipped: true, properties: new Set(["fin"]) } });
  h.advantage = true;
  await run(act(dagger, { damage: "1d1" }), [f]);
  const after = f.system.attributes.hp.value;
  assert.ok(f.statuses.has("poisoned"));
  await turnMoment(f, "turnEnd");
  assert.ok(f.system.attributes.hp.value < after);
});

/* What a monster's text says besides its dice: sizes, times, and when an aura stops. The words are our own. */

test("a size that a text asks for is asked for, however it is put", () => {
  const sizeOf = text => readClauses(text).hit[0].demand?.maxSize;
  assert.equal(sizeOf("If target is a Large or smaller creature, it has the Prone condition."), "lg");
  assert.equal(
    sizeOf("Creatures there lose Concentration and, if Medium or smaller, have the Prone condition."),
    "med"
  );
  assert.equal(sizeOf("The target has the Prone condition."), undefined);
});
test("a condition that takes the place of another keeps its own time", () => {
  const { stages } = readClauses(
    "Constitution Saving Throw: DC 11. First Failure: The target has the Restrained condition. Second Failure: The target has the Petrified condition, instead of the Restrained condition, for 24 hours."
  );
  assert.deepEqual([stages[1].clauses[0].statuses, stages[1].clauses[0].seconds], [["petrified"], 86400]);
});
test("an aura stops while its owner can do nothing", async () => {
  const f = foe({ x: 0 }),
    h = hero({ x: 100 });
  const aura = giveItem(f, "burning-air", {
    system: {
      description: {
        value:
          "<p>At the end of each of the beast's turns, each creature in a 5-foot Emanation originating from the beast takes 5 (1d10) Fire damage unless the beast has the Incapacitated condition.</p>"
      }
    }
  });
  act(aura, { type: "damage", damage: "1d10", damageType: "fire", cost: "" });
  await turnMoment(f, "turnEnd");
  const left = h.system.attributes.hp.value;
  assert.ok(left < 50);
  await setStatus(f, "stunned", new Log());
  await turnMoment(f, "turnEnd");
  assert.equal(h.system.attributes.hp.value, left);
});
test("whoever resists a stench is safe from that one, or from the whole kind if the text says so", async () => {
  const smell = (owner, whose, time) => {
    const item = giveItem(owner, "reek", {
      system: {
        description: {
          value: `<p>Constitution Saving Throw: DC 12, any creature that starts its turn in a 5-foot Emanation originating from it. Failure: The target has the Poisoned condition until the start of its next turn. Success: The target is immune to ${whose} for ${time}.</p>`
        }
      }
    });
    return act(item, { type: "save", damage: null, cost: "" });
  };
  for (const [whose, rolled] of [
    ["this beast's Reek", 2],
    ["the Reek of all beasts", 1]
  ]) {
    scene.tokens.length = 0;
    const h = hero(),
      reeks = [foe(), foe({ x: -100 })].map(f => smell(f, whose, "1 hour"));
    h.nextSaves = [18, 18, 18, 18];
    await turnMoment(h, "turnStart");
    await turnMoment(h, "turnStart");
    assert.ok(reeks.every(a => a.used));
    assert.equal(4 - h.nextSaves.length, rolled, whose);
    assert.ok(h.effects.every(e => e.duration.value === 3600));
  }
});

test("every entry of the audit leads to a test that is there, and every gap is played", async () => {
  const { readFileSync } = await import("node:fs");
  const read = name => readFileSync(new URL(`./${name}.test.mjs`, import.meta.url), "utf8");
  for (const [id, tests] of Object.entries(AUDIT.covered))
    for (const [file, words] of tests) assert.ok(read(file).includes(words), `${id}: ${words}`);
  for (const id of Object.keys(AUDIT.gaps)) assert.ok(read("sheet-arc").includes(`gap("${id}"`), id);
});

/* Where the text can be read in two ways, or was read wrongly: what the books say, rule by rule */

const shielded = () => {
  const h = hero({ ac: 10 });
  spell(h, "shield", 1, { type: "utility" });
  h.system.spells = { spell1: { value: 2, max: 2, level: 1 } };
  return h;
};
test("Shield is offered at every hit, and nobody says whether it will help", async () => {
  const h = shielded();
  answer(/nothing/);
  await run(sword(foe(), { d20: 19 }), [h]);
  assert.ok(offered(/shield/i));
  assert.doesNotMatch(JSON.stringify(me.asked.map(a => a.sections.map(s => s.text))), /\d/);
});

const paladin = (name, cha, features, x, more = {}) => {
  const p = creature(name, { x, owner: me, scene, hp: 50, ...more });
  p.system.abilities.cha = { mod: cha, save: cha };
  p.system.classes = { paladin: { levels: 11 } };
  for (const id of ["aura-of-protection", ...features]) giveItem(p, id);
  return p;
};
const bonusFor = actor =>
  auras(actor, {}, "save")
    .filter(c => c.identifier === "aura-of-protection")
    .map(c => `${c.actor.name} ${c.rule.do.bonus}`);

test("the better of two auras counts by itself when the other brings nothing more", async () => {
  const friend = creature("Friend", { x: 100, owner: me, scene });
  paladin("Low", 2, [], 0);
  paladin("High", 4, ["aura-of-courage"], 200);
  answer(/./);
  await turnMoment(friend, "turnStart");
  assert.equal(me.asked.length, 0);
  assert.match(bonusFor(friend).join(), /^High /);
});
test("with different auras the creature chooses, and has nothing of the other one", async () => {
  const friend = creature("Friend", { x: 100, owner: me, scene });
  paladin("Brave", 2, ["aura-of-courage"], 0);
  paladin("High", 4, [], 200);
  const fearless = () => auras(friend, {}, "afflicted").some(c => c.rule.do.immune);
  // Before it has answered, the greater bonus.
  assert.match(bonusFor(friend).join(), /^High /);
  assert.equal(fearless(), false);
  answer(/^Brave/);
  await turnMoment(friend, "turnStart");
  assert.match(bonusFor(friend).join(), /^Brave /);
  assert.equal(fearless(), true);
  const { length } = me.asked;
  await turnMoment(friend, "turnStart");
  assert.equal(me.asked.length, length, "asked once for the same paladins");
});
test("a paladin beside another one does not add both auras up", () => {
  const low = paladin("Low", 2, [], 0),
    high = paladin("High", 4, [], 100);
  for (const p of [low, high])
    p.items.find(i => i.name === "aura-of-protection").effects = [
      { transfer: true, changes: [{ key: "system.bonuses.abilities.save", value: "@abilities.cha.mod" }] }
    ];
  // dnd5e has put its own 2 on the sheet.
  assert.deepEqual(bonusFor(low), ["High 2"]);
  assert.deepEqual(bonusFor(high), []);
  high.statusSet.add("incapacitated");
  assert.deepEqual(bonusFor(low), []);
  assert.deepEqual(bonusFor(high), ["Low -2"]);
});

test("Hold Person on what is no Humanoid: the slot is gone, and it seems to have saved", async () => {
  const h = hero(),
    beast = foe();
  beast.system.details = { type: { value: "beast" } };
  const hold = spell(h, "hold-person", 2, { type: "save", save: ["wis"], dc: 15, damage: null });
  const { lines } = await run(hold, [beast]),
    seen = lines.filter(l => !l.gm).map(l => l.text);
  assert.ok(
    seen.some(t => /WIS save \d+ vs DC 15, success/.test(t)),
    seen.join(" | ")
  );
  assert.doesNotMatch(seen.join(), /valid|affected|Humanoid/i);
  assert.ok(lines.some(l => l.gm && /valid target/.test(l.text)));
  assert.equal(beast.statuses.size, 0);
});

test("eye rays: the die says which, and none twice in a turn", async () => {
  const { drawRay, raysOf } = await import("../scripts/foundry/drawn-rays.mjs"),
    eye = foe(),
    text = "The eye randomly shoots one of the following rays at a target (roll [[/r 1d4]]; reroll if it was used):",
    main = giveItem(eye, "eye-rays", { system: { description: { value: text } } });
  main.name = "Eye Rays";
  const named = [1, 2, 3, 4].map(n => {
    const ray = giveItem(eye, `eye-rays-${n}`);
    ray.name = `Eye Rays: ${n}: Ray`;
    return ray;
  });
  const { shotAt } = await import("../scripts/engine/plans.mjs");
  assert.deepEqual(
    shotAt("The eye shoots one of the following rays at a target it can see within 120 feet of itself:"),
    {
      count: 1,
      feet: 120
    }
  );
  const { faces, rays } = raysOf(main);
  assert.deepEqual([faces, [...rays.values()]], [4, named]);
  assert.equal(raysOf(named[0]), null);
  const drawn = new Set(),
    got = [];
  FakeRoll.next = [3, 3, 1, 3, 4, 2];
  for (let i = 0; i < 4; i++) got.push((await drawRay(main, { faces, rays }, drawn)).n);
  assert.deepEqual(got, [3, 1, 4, 2]);
  assert.equal(await drawRay(main, { faces, rays }, drawn), null);
  await markUsed(eye, "eye-rays-2");
  FakeRoll.next = [2, 1];
  assert.equal((await drawRay(main, { faces, rays })).n, 1);
});

test("the name of a spell is kept back while Counterspell may answer it", async () => {
  const { veil, isVeiled } = await import("../scripts/foundry/veil.mjs"),
    caster = hero(),
    fire = spell(caster, "fireball", 3, { type: "save" }),
    enemy = foe(),
    config = {};
  veil(fire, config);
  assert.deepEqual(config, {}, "nobody can answer");
  spell(enemy, "counterspell", 3, { type: "save" });
  enemy.system.spells = { spell3: { value: 1, max: 1, level: 3 } };
  veil(fire, config);
  assert.equal(config.data?.flags["arc-core"].veiled, true);
  const message = { ...config.data, isAuthor: false };
  const gm = game.user.isGM;
  game.user.isGM = false;
  assert.equal(isVeiled(message), true);
  assert.equal(isVeiled({ ...message, isAuthor: true }), false);
  game.user.isGM = gm;
});
test("a summoned creature belongs to the players of its summoner", async () => {
  const { obeysItsSummoner } = await import("../scripts/foundry/bonds.mjs");
  globalThis.CONST = { ...globalThis.CONST, DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 } };
  const token = {};
  obeysItsSummoner({ actor: { ownership: { default: 0, me: 3, other: 1 } } }, null, token);
  assert.deepEqual(token.delta.ownership, { me: 3 });
});
test("the emanations of Spirit Guardians and Conjure Woodland Beings ask for no save when they appear", () => {
  for (const id of ["spirit-guardians", "conjure-woodland-beings"])
    assert.ok(
      book.get(id).some(r => r.do.areaOnly),
      id
    );
});
test("a troll at 0 Hit Points is Unconscious, not dead", async () => {
  const troll = foe({ hp: 5 });
  giveItem(troll, "regeneration", {
    system: {
      description: {
        value:
          "The troll regains 15 Hit Points at the start of each of its turns. The troll dies only if it starts its turn with 0 Hit Points and doesn't regenerate."
      }
    }
  });
  fake.SETTINGS.markDead = true;
  await run(sword(hero(), { d20: 19, damage: "20", damageType: "slashing" }), [troll]);
  assert.deepEqual([troll.system.attributes.hp.value, [...troll.statuses]], [0, ["unconscious"]]);
});

test("a Beholder uses its Eye Rays three times with one action", async () => {
  const { readPlan } = await import("../scripts/engine/plans.mjs"),
    { readMultiattack } = await import("../scripts/engine/economy.mjs"),
    said = times => `The eye uses Eye Rays ${times}.`,
    count = text => readPlan(text, [{ name: "Eye Rays", ids: [] }]).ways[0][0].count;
  assert.deepEqual([count(said("three times")), count(said("twice")), count("The eye uses Eye Rays.")], [3, 2, 1]);
  const { attacks, times } = readMultiattack(said("three times"));
  assert.deepEqual([attacks, times], [0, 3]);
});

test("a Multiattack takes no action of its own: its first attack does", async () => {
  const { spend } = await import("../scripts/foundry/legality.mjs"),
    beast = foe(),
    item = giveItem(beast, "multiattack", {
      system: { description: { value: "The beast makes two Claw attacks." }, activities: [] }
    });
  item.name = "Multiattack";
  await spend(act(item, { type: "utility", damage: null }));
  assert.equal(beast.flags["arc-core"]?.spent?.action, undefined);
  const claw = giveItem(beast, "claw", { system: { activities: [] } });
  await spend(act(claw, { type: "utility", damage: null }));
  assert.ok(beast.flags["arc-core"].spent.action);
});
