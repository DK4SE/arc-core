/**
 * Damage, from what was rolled to what was taken. The numbers are compared with two other calculators: the real code of
 * dnd5e, where it is installed, and one written here straight from the rule, one part of the damage at a time.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as fake from "./fake-foundry.mjs";
import { Reckoning, total } from "../scripts/engine/damage.mjs";
const { player, creature, giveItem, newScene, usersAre } = fake;
const { book } = await import("../scripts/shared.mjs");
const { soften } = await import("../scripts/foundry/wounds.mjs");
const { inflict, keepPromises } = await import("../scripts/foundry/harm.mjs");
const { tellDamage, afterDamage, perform } = await import("../scripts/foundry/perform.mjs");
const { stepsText } = await import("../scripts/ui/card.mjs");
const { withoutNames } = await import("../scripts/diagnostics.mjs");
const { Trace } = await import("../scripts/engine/trace.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");

const TYPES = ["fire", "cold", "slashing"];
/** Always the same numbers, so that a failure can be looked at again. */
function dice(seed) {
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  return {
    upTo: n => Math.floor(next() * (n + 1)),
    often: part => next() < part,
    one: list => list[Math.floor(next() * list.length)]
  };
}
const hp = actor => actor.system.attributes.hp.value;
function table() {
  const me = player("Me", { isGM: true });
  usersAre(me, [me]);
  return { me, scene: newScene() };
}
const say = log => (target, done, taken) => tellDamage(target, done, taken, log);

test("28, 5 less, resisted, doubled: 22", () => {
  const sum = new Reckoning([{ value: 28, type: "fire" }]);
  sum
    .reduce(5, "Aura")
    .resist(() => true, "Resistance")
    .double(() => true, "Vulnerability");
  assert.deepEqual(
    sum.steps.map(s => s.value),
    [28, 23, 11, 22]
  );
});
test("each type is halved and rounded down by itself, and halves of two types are not lost twice", () => {
  const parts = [5, 5].map((value, i) => ({ value, type: TYPES[i] }));
  assert.equal(new Reckoning(parts).resist(() => true, "Resistance").total, 4);
  assert.equal(new Reckoning(parts).multiply(0.5).round().total, 5);
});

test("the card shows whole numbers, and rounding is no step of its own", () => {
  const sum = new Reckoning([{ value: 31, type: "fire" }]).multiply(0.5).round();
  assert.deepEqual(sum.steps, [
    { label: "Damage rolled", value: 31 },
    { label: "Half damage, rounded down", value: 15 }
  ]);
});

/* The real thing */

const system = new URL("../../../systems/dnd5e/dnd5e.mjs", import.meta.url);
/** The calculation of dnd5e itself, cut out of its file. */
function theirs() {
  const text = fs.readFileSync(system, "utf8"),
    from = text.indexOf("  calculateDamage(damages, options={}) {"),
    to = text.lastIndexOf("  /* ---", text.indexOf("  async applyTempHP(", from));
  assert.ok(from > 0 && to > from, "dnd5e has moved its calculation");
  const types = Object.fromEntries(TYPES.map(t => [t, { isPhysical: t === "slashing" }])),
    CONFIG = { DND5E: { damageTypes: types, healingTypes: { healing: {}, temphp: {} }, damageResistanceTypes: {} } },
    foundry = { utils: { deepClone: list => list.map(d => ({ ...d })) } };
  const make = new Function("CONFIG", "foundry", "Hooks", "simplifyBonus", `return class { ${text.slice(from, to)} }`);
  return make(CONFIG, foundry, { call: () => true }, Number);
}
test("the same result as dnd5e, whatever the sheet says", { skip: !fs.existsSync(system) }, async () => {
  const Theirs = theirs(),
    { upTo, often, one } = dice(20);
  table();
  for (let n = 0; n < 4000; n++) {
    const some = () => new Set(TYPES.concat("ALL").filter(() => often(0.2))),
      target = new Theirs();
    Object.assign(target, { uuid: "Actor.t", items: [], effects: [], getRollData: () => ({}) });
    const amount = Object.fromEntries(
      TYPES.concat("ALL")
        .filter(() => often(0.15))
        .map(t => [t, upTo(12) - 6])
    );
    target.system = {
      attributes: { hp: { value: 99, max: 99, ...(often(0.1) ? { dt: 10 } : {}) } },
      traits: { di: { value: some() }, dr: { value: some() }, dv: { value: some() }, dm: { amount } }
    };
    const parts = TYPES.filter(() => often(0.6)).map(type => ({ value: upTo(30), type }));
    if (!parts.length) continue;
    const multiplier = one([1, 1, 0.5, 2]),
      ignore = often(0.2) ? [one(TYPES)] : [],
      copy = () => parts.map(p => ({ ...p }));
    const wanted = target.calculateDamage(copy(), { multiplier, ignore: { resistance: new Set(ignore) } }).amount,
      ours = await soften(target, copy(), { multiplier, ignore, log: new Log() }),
      dealt = target.calculateDamage(ours.amounts, { multiplier: ours.multiplier, ignore: ours.ignore }).amount;
    const about = JSON.stringify({
      n,
      parts,
      multiplier,
      ignore,
      amount,
      sheet: Object.values(target.system.traits).map(t => [...(t.value ?? [])])
    });
    assert.equal(dealt, wanted, about);
    assert.equal(ours.steps.at(-1).value, wanted, `the card, ${about}`);
  }
});

/* Rules and the sheet together, against the rule as it is written */

const RULES = {
  "damp-cloak": { when: "hurting", do: { resist: ["fire", "cold"] } },
  "thick-hide": { when: "hurting", do: { lessen: "5" } }
};
book.register(RULES);
test("a reduction comes before Resistance, wherever the two come from, and Resistance counts once", async () => {
  const { me } = table(),
    { upTo, often } = dice(7);
  for (let n = 0; n < 1500; n++) {
    const target = creature("Target", { owner: me, scene: newScene(), hp: 500 }),
      worn = Object.keys(RULES).filter(() => often(0.5)),
      { traits } = target.system;
    for (const id of worn) giveItem(target, id);
    traits.di = { value: new Set() };
    traits.dv = { value: new Set() };
    for (const trait of ["di", "dr", "dv"]) for (const type of TYPES) if (often(0.2)) traits[trait].value.add(type);
    const parts = TYPES.map(type => ({ value: upTo(25), type })),
      half = often(0.3);
    let less = worn.includes("thick-hide") ? 5 : 0,
      wanted = 0;
    for (const { value, type } of parts) {
      const cut = Math.min(value, less);
      less -= cut;
      let left = (value - cut) * (half ? 0.5 : 1);
      if (traits.di.value.has(type)) left = 0;
      if (traits.dr.value.has(type) || (worn.includes("damp-cloak") && type !== "slashing"))
        left = Math.floor(left / 2);
      if (traits.dv.value.has(type)) left *= 2;
      wanted += left;
    }
    const { amounts } = await soften(target, parts, { multiplier: half ? 0.5 : 1, log: new Log() });
    assert.equal(total(amounts), Math.floor(wanted), JSON.stringify({ n, parts, half, worn }));
  }
});
test("the card says how it came about", async () => {
  const { me, scene } = table(),
    target = creature("Target", { owner: me, scene, hp: 50 }),
    log = new Log();
  giveItem(target, "thick-hide");
  target.system.traits.dr.value.add("fire");
  target.system.traits.dv = { value: new Set(["fire"]) };
  await inflict([{ target, amounts: [{ value: 28, type: "fire" }], multiplier: 1 }], {}, log, { told: say(log) });
  assert.equal(hp(target), 28);
  assert.deepEqual(
    log.lines[0].steps.map(s => s.value),
    [28, 23, 11, 22]
  );
  assert.match(log.lines[0].text, /takes 22 damage \(28 fire\)/);
});

/* All at once */

function crowd(scene, me, size) {
  return Array.from({ length: size }, (_, i) => creature(`Foe ${i}`, { owner: me, scene, hp: 40, x: i * 100 }));
}
const blast = (targets, value = 8) =>
  targets.map(target => ({ target, amounts: [{ value, type: "fire" }], multiplier: 1 }));
test("nobody waits for the others, and the card keeps their order", async () => {
  const { me, scene } = table(),
    foes = crowd(scene, me, 6),
    log = new Log();
  let busy = 0,
    most = 0;
  for (const [i, foe] of foes.entries()) {
    const { applyDamage } = foe;
    foe.applyDamage = async function (...args) {
      most = Math.max(most, ++busy);
      // The last one answers first.
      for (let n = 0; n < (6 - i) * 3; n++) await null;
      await applyDamage.apply(this, args);
      busy--;
    };
  }
  const order = [];
  await inflict(blast(foes), {}, log, {
    told: say(log),
    follow: async target => void order.push([target.name, hp(foes[5])])
  });
  assert.equal(most, 6);
  assert.deepEqual(foes.map(hp), Array(6).fill(32));
  assert.deepEqual(
    log.lines.map(l => l.text.slice(0, 5)),
    foes.map(f => f.name)
  );
  assert.deepEqual(
    order,
    foes.map(f => [f.name, 32]),
    "what follows waits until everyone is hurt"
  );
  assert.deepEqual(log.plan, []);
});
test("one that goes wrong keeps nobody else from its share", async () => {
  const { me, scene } = table(),
    foes = crowd(scene, me, 3),
    log = new Log();
  foes[0].applyDamage = async () => {
    throw new Error("another module");
  };
  await assert.rejects(inflict(blast(foes), {}, log, { told: say(log) }), /another module/);
  assert.deepEqual(foes.map(hp), [40, 32, 32]);
  assert.equal(log.lines.length, 2);
  assert.deepEqual(
    log.plan.map(e => e.actor),
    [foes[0].uuid],
    "the card still knows who was left out"
  );
});
test("a creature hurt twice at the same moment loses both", async () => {
  const { me, scene } = table(),
    [foe] = crowd(scene, me, 1),
    log = new Log();
  await Promise.all([1, 2, 3].map(() => inflict(blast([foe]), {}, log, { told: say(log) })));
  assert.equal(hp(foe), 16);
  assert.deepEqual(log.plan, []);
});

/* After a reload */

test("what follows damage is finished too, from where it was, and the damage is not dealt again", async () => {
  const { me, scene } = table(),
    foes = crowd(scene, me, 2),
    log = new Log();
  let card;
  const reload = new Error("reload");
  await assert.rejects(
    inflict(blast(foes), { critical: true }, log, {
      told: say(log),
      async follow(target, source, log, done, { past }) {
        past.push("falls");
        card = structuredClone(log.plan);
        throw reload;
      }
    }),
    reload
  );
  const seen = [],
    after = new Log();
  await keepPromises(
    card,
    after,
    async (target, source, log, done, about) => void seen.push([target.name, about.past, about.critical, about.types])
  );
  assert.deepEqual(foes.map(hp), [32, 32]);
  assert.deepEqual(seen, [
    ["Foe 0", ["falls"], true, ["fire"]],
    ["Foe 1", [], true, ["fire"]]
  ]);
  assert.equal(after.journal.length, 0);
  foes[0].system.attributes.hp.value = 40;
  await keepPromises(card.slice(0, 1), after, async () => assert.fail("it was healed meanwhile"));
  assert.match(after.lines.at(-1).text, /See by hand what followed/);
});

/* What a report from a real table showed */

test("the copied report has the calculation, and falling and dying are one line", async () => {
  const { me, scene } = table(),
    source = creature("Mage", { owner: me, scene }),
    target = creature("Skeleton", { type: "npc", scene, hp: 13, side: -1 }),
    log = new Log();
  fake.SETTINGS.markDead = true;
  target.system.traits.dr.value.add("fire");
  const entry = { target, amounts: [{ value: 31, type: "fire" }], multiplier: 1 };
  await inflict([entry], { source }, log, { told: say(log), follow: afterDamage });
  assert.equal(stepsText(log.lines[0].steps), "\n    Damage rolled 31 → Resistance (fire), half 15");
  assert.deepEqual(
    log.lines.slice(1).map(l => l.text),
    ["Skeleton drops to 0 HP and is dead"]
  );
});
test("the same reason for many creatures is one line", () => {
  const log = new Log();
  log.because("Save +2, Half Cover", "Troll", "Vampire");
  log.because("Resistance, Cloak", "Tiger");
  log.because("Save +2, Half Cover", "Tiger", "Troll");
  log.because("Mastery: Vex");
  log.because("Mastery: Vex");
  assert.deepEqual(log.why, [
    "Save +2, Half Cover: Troll (Vampire), Tiger (Troll)",
    "Resistance, Cloak: Tiger",
    "Mastery: Vex"
  ]);
});
test("a rule about its own holder does not name somebody else as its target", async () => {
  const { me, scene } = table(),
    troll = creature("Troll", { owner: me, scene }),
    mage = creature("Mage", { scene }),
    trace = new Trace("a", "use"),
    log = Object.assign(new Log(), { action: { trace, step: (stage, data, work) => work(data) } }),
    c = {
      rule: { when: "damagedBy", do: { heal: "5" } },
      name: "Regeneration",
      identifier: "r",
      actor: troll,
      ctx: {}
    };
  await perform(c, { target: mage, log });
  assert.deepEqual(
    trace.entries.map(e => [e.word, e.target]),
    [["heal", "Troll"]]
  );
});
test("the time before the work began is not the module's", () => {
  const trace = new Trace("a", "use");
  trace.at -= 8000;
  trace.begin();
  trace.waited = 0;
  trace.close("done");
  assert.ok(trace.before >= 8000 && trace.own < 1000);
  assert.equal(trace.toJSON().own, trace.own);
});
test("a player's token called by another name than its sheet is hidden in reports too", () => {
  table();
  const before = game.actors;
  game.actors = [{ name: "Lady Aramil of the Vale", prototypeToken: { name: "Aramil" }, hasPlayerOwner: true }];
  assert.equal(withoutNames('"target": "Aramil"'), '"target": "Character 1"');
  game.actors = before;
});
