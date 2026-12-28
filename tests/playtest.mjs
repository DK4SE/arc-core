/**
 * Uses everything: each spell, feature, item and monster action of dnd5e's 2024 content, once with a hit and a failed save
 * and once with a miss and a success. Looks for errors, impossible Hit Points, broken words on the card, and an Undo that forgets.
 *   node tests/playtest.mjs <Foundry's resources/app> <a COPY of dnd5e's packs folder> [part of a name]
 * ROUND=1 goes on for a round after each hit: what hurts, repeats a save or ends on later turns. No Undo then.
 * SHARD=2/4 plays the second quarter of it, to run four at once.
 * TEXT=1 takes every effect off the monsters' actions, as importers leave them: only the words say what happens.
 * TEXT=all does the same to spells and everything else.
 * SET="economy:false;multiattack:never" plays with other settings.
 * UP=2 casts every spell two levels above its own.
 * MONSTERS=monsters plays the monsters of the 2014 rules that dnd5e still ships, in place of everything else.
 * PACKS=spells,items plays the items of those packs and no monster.
 * SHOW=1 writes every card. DIRE=1 plays it with everyone at half their Hit Points or less, and the target Prone.
 */
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as fake from "./fake-foundry.mjs";
const [app, packs, only = ""] = process.argv.slice(2);
if (!app || !packs) throw new Error("node tests/playtest.mjs <Foundry's resources/app> <a copy of dnd5e's packs>");
const { ClassicLevel } = createRequire(pathToFileURL(join(app, "package.json")))("classic-level");
const { player, creature, giveItem, newScene, usersAre, docs, newCombat, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow, HANDLED } = await import("../scripts/foundry/flow.mjs");
const { turnMoment } = await import("../scripts/foundry/turns.mjs");
const { act } = await import("../scripts/foundry/authority.mjs");
const { filled } = await import("../scripts/foundry/traits.mjs");
const { gameMaster, onScreenOf, sitDown, protect } = await import("./as-player.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, promptSeconds: 0, textReader: true });
CONFIG.DND5E.conditionTypes = {};

const ID = "arc-core",
  problems = new Map();
const { PLAYER, ME, DIRE, ROUND, SHOW, TEXT, MONSTERS, PACKS, UP = 0, SET = "", SHARD = "1/1" } = process.env,
  [shard, shards] = SHARD.split("/").map(Number);
for (const pair of SET.split(";").filter(Boolean)) {
  const [key, value] = pair.split(":");
  fake.SETTINGS[key] = /^(?:true|false|\d+)$/.test(value) ? JSON.parse(value) : value;
}
let turn = 0;
let playing = "",
  uses = 0;
const wrong = (what, detail) => {
  const key = `${what}: ${detail}`.slice(0, 260);
  problems.set(key, [...(problems.get(key) ?? []), playing]);
};
for (const level of ["error", "warn"])
  console[level] = (...args) =>
    wrong(level, args.map(a => (a instanceof Error ? a.stack.split("\n").slice(0, 3).join(" ") : String(a))).join(" "));
process.on("unhandledRejection", err => wrong("lost", err?.stack?.split("\n").slice(0, 3).join(" ")));

async function read(pack) {
  const db = new ClassicLevel(join(packs, pack), { valueEncoding: "json" }),
    rows = [];
  for await (const [key, value] of db.iterator()) {
    const [, table, ids] = key.split("!");
    rows.push({ table, ids: ids.split("."), value });
  }
  await db.close();
  return rows;
}
const DATA = { prof: 3, mod: 3, scaling: 1, abilities: {}, attributes: {}, scale: {} };
const formulaOf = p =>
  (p.custom?.enabled
    ? p.custom.formula
    : p.number && p.denomination
      ? `${p.number}d${p.denomination}${p.bonus ? ` + ${p.bonus}` : ""}`
      : p.bonus) || "";
/** Numbers in place of what the sheet would fill in, and "(1 + 1)d6" worked out. */
const plain = f =>
  FakeRoll.replaceFormulaData(f, DATA)
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\(([\d+\-*/ ]+)\)d/g, (m, sum) => `${FakeRoll.safeEval(sum)}d`)
    .replace(/(d\d+)[a-z][a-z0-9<>=]*/g, "$1")
    .replace(/\b0?d\d+/g, m => (m.startsWith("0") ? "0" : m))
    .trim() || "0";

/** The item in somebody's hands, with activities that roll what the data says. */
function give(actor, data, effects) {
  const item = giveItem(actor, data.system.identifier || data.name.slugify(), {
    type: data.type,
    system: { ...structuredClone(data.system), equipped: true, attuned: true },
    flags: structuredClone(data.flags ?? {}),
    effects: effects.map(e => ({
      ...structuredClone(e),
      id: e._id,
      documentName: "ActiveEffect",
      statuses: new Set(e.statuses ?? [])
    }))
  });
  for (const e of item.effects) {
    e.parent = item;
    e.uuid = `${item.uuid}.${e.id}`;
    e.toObject = () => structuredClone({ ...e, parent: undefined, toObject: undefined, statuses: [...e.statuses] });
    docs.set(e.uuid, e);
  }
  item.name = data.name;
  item.identifier = data.system.identifier || data.name.slugify();
  item.system.properties = new Set(data.system.properties ?? []);
  const list = Object.values(data.system.activities ?? {}),
    made = [];
  item.system.activities = fake.collection();
  for (const a of list) {
    const parts = (a.damage?.parts ?? []).concat(a.type === "heal" && a.healing ? [a.healing] : []);
    if (a.damage?.includeBase && data.system.damage?.base) parts.unshift(data.system.damage.base);
    const first = parts[0],
      one = fake.activity(item, {
        type: a.type,
        name: a.name,
        kind: a.attack?.type?.value || "melee",
        classification: a.attack?.type?.classification || "weapon",
        damage: first ? plain(formulaOf(first)) : null,
        damageType: [...(first?.types ?? [])][0] || "slashing",
        save: a.save?.ability?.length ? [].concat(a.save.ability) : [],
        dc: 13,
        cost: a.activation?.type || "action",
        Flow
      });
    one.dnd = a;
    one.id = a._id;
    one.damage.onSave = a.damage?.onSave ?? "half";
    one.damage.parts = parts.map(p => ({ ...p, types: new Set(p.types ?? []), formula: plain(formulaOf(p)) }));
    if (a.type === "heal") one.healing = one.damage.parts[0];
    one.target = structuredClone(a.target ?? {});
    one.range = structuredClone(a.range ?? {});
    one.effects = (a.effects ?? []).map(e => ({ ...e, effect: item.effects.find(x => x.id === e._id) }));
    one.applicableEffects = one.effects.map(e => ({ ...e, getEffect: async () => e.effect }));
    one.activation = { ...a.activation };
    one.duration = structuredClone(a.duration ?? {});
    made.push(one);
  }
  if (TEXT && (TEXT === "all" || (actor.type === "npc" && data.type !== "spell"))) {
    item.system.description = { ...item.system.description, value: filled(item) };
    for (const a of made) a.effects = a.applicableEffects = [];
    item.effects = fake.collection();
  }
  return { item, made };
}
String.prototype.slugify ??= function () {
  return this.toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
};

let cards = 0;
function card() {
  const message = {
    id: `q${++cards}`,
    uuid: `ChatMessage.q${cards}`,
    documentName: "ChatMessage",
    isOwner: true,
    isAuthor: true,
    author: game.user,
    system: {},
    flags: {}
  };
  message.update = async changes => {
    for (const [path, value] of Object.entries(changes)) {
      const keys = path.split("."),
        last = keys.pop();
      foundry.utils.mergeObject(
        keys.reduce((o, k) => (o[k] ??= {}), message),
        { [last]: value }
      );
    }
    return message;
  };
  message.delete = async () => docs.delete(message.uuid);
  docs.set(message.uuid, message);
  game.messages.push(message);
  return message;
}
ChatMessage.implementation.create = async data => Object.assign(card(), { flags: data?.flags ?? {} });
const picture = actors =>
  actors.map(a => ({
    name: a.name,
    hp: a.system.attributes.hp.value,
    temp: a.system.attributes.hp.temp || 0,
    tempmax: a.system.attributes.hp.tempmax || 0,
    exhaustion: a.system.attributes.exhaustion || 0,
    statuses: [...a.statuses].sort().join(),
    effects: a.effects
      .map(e => e.name)
      .sort()
      .join(),
    at: `${a.token.x},${a.token.y}`
  }));

/** One turn after the other, each with its beginning and its end. */
async function aRound(fighters) {
  const { combat } = game,
    said = [];
  for (const [i, actor] of fighters.entries()) {
    combat.turn = i;
    combat.combatant = combat.combatants[i];
    for (const when of ["turnStart", "turnEnd"]) {
      const cards = game.messages.length;
      await turnMoment(actor, when);
      for (const m of [...game.messages].slice(cards))
        for (const l of m.flags[ID]?.result?.lines ?? [])
          said.push(`${actor.name}, ${when === "turnStart" ? "start" : "end"}: ${l.text}`);
    }
  }
  return said;
}

async function play(name, data, effects, siblings = []) {
  if (only && !name.toLowerCase().includes(only.toLowerCase())) return;
  if (turn++ % shards !== shard - 1) return;
  for (const well of [true, false]) {
    playing = name;
    const count = Object.keys(data.system.activities ?? {}).length;
    for (let n = 0; n < count; n++) {
      const scene = newScene(),
        me = player("me", { wants: /./ });
      docs.clear();
      newCombat();
      usersAre(me);
      game.messages = [];
      const gm = PLAYER ? gameMaster(me) : { id: "gm", name: "GM", isGM: true, targets: new Set() };
      if (PLAYER) sitDown(me, gm, scene);
      else game.user = gm;
      FakeRoll.next = [];
      const [who, foe, friend] = [
        creature("User", { x: 0, owner: me, scene, hp: 80, type: siblings.length ? "npc" : "character" }),
        creature("Foe", { x: 100, owner: PLAYER ? gm : me, side: -1, scene, hp: 60, ac: 12, type: "npc" }),
        creature("Friend", { x: 200, owner: me, scene, hp: 60 })
      ];
      canvas.scene.tokens = scene.tokens;
      for (const a of [who, foe, friend]) {
        a.system.attributes.hp.value -= DIRE ? 45 : 20;
        a.nextSaves = Array(6).fill(well ? 1 : 30);
      }
      if (DIRE) foe.statusSet.add("prone");
      game.combat.combatants = [who, foe, friend].map(actor => ({ actor, tokenId: actor.token.id }));
      game.combat.turns = game.combat.combatants;
      try {
        for (const s of siblings) if (s.value !== data) give(who, s.value, s.effects);
        const { made } = give(who, data, effects),
          activity = made[n];
        if (!activity) continue;
        if (PLAYER) [who, foe, friend].forEach(protect);
        const before = picture([who, foe, friend]),
          message = card();
        if (activity.type === "attack")
          activity.rollAttack = (
            r => async c =>
              (await r(c)).map(x => ({ ...x, total: well ? 25 : 2 }))
          )(activity.rollAttack);
        const kind = activity.target?.affects?.type;
        const targets =
          kind === "self" || (ME && ["creature", "ally", "willing"].includes(kind))
            ? [who]
            : ["ally", "willing"].includes(kind)
              ? [friend]
              : activity.target?.template?.type
                ? [foe, friend]
                : [foe];
        uses++;
        const scaling = activity.item.type === "spell" && activity.item.system.level ? Number(UP) : 0;
        if (scaling) foundry.utils.mergeObject(activity.item.flags, { dnd5e: { scaling } });
        const flow = new Flow(activity, {
          usage: { scaling, arc: { targets: targets.map(a => a.uuid) } },
          results: { message }
        });
        await Promise.race([
          HANDLED.includes(activity.type) ? flow.run() : flow.aside(),
          new Promise((_, no) => setTimeout(() => no(new Error("never ended")), 4000).unref())
        ]);
        if (SHOW)
          console.log(
            `\n${name}, ${activity.type}${activity.name ? ` (${activity.name})` : ""}, ${well ? "hit" : "miss"}\n  ` +
              flow.log.lines.map(l => l.text).join("\n  ")
          );
        for (const a of [who, foe, friend]) {
          const { value, max } = a.system.attributes.hp;
          if (!(value >= 0 && value <= max && Number.isInteger(value))) wrong("hp", `${a.name} ${value}/${max}`);
          for (const e of a.effects)
            if (/undefined|\bNaN\b|\[object/.test(JSON.stringify(e.toObject())))
              wrong("effect", JSON.stringify(e.toObject()));
        }
        const result = message.flags[ID]?.result;
        for (const l of result?.lines ?? []) {
          const [, gone, whose] = /^(.*) ends on (.*)$/.exec(l.text ?? "") ?? [];
          if (
            gone &&
            !before
              .find(a => a.name === whose)
              ?.effects.split(",")
              .includes(gone)
          )
            wrong("ended by its own use", l.text);
          const bad = /undefined|NaN|null|\[object|\{\w*\}|@\w+\./.exec(l.text ?? "undefined");
          if (bad) wrong("words", `${l.icon} "${l.text}"`);
        }
        if (ROUND && well) {
          const said = await onScreenOf(gm, () => aRound([foe, friend, who]));
          if (SHOW && said.length) console.log(`  a round later\n    ${said.join("\n    ")}`);
        } else if (result && !result.undone) {
          await act("undo", { message: message.uuid });
          if (message.flags[ID].result.missed) wrong("undo missed", JSON.stringify(result.journal.map(j => j.op)));
          const after = picture([who, foe, friend]);
          for (const [i, was] of before.entries())
            for (const k of Object.keys(was)) if (was[k] !== after[i][k]) wrong(`undo left ${k}`, "");
        }
      } catch (err) {
        wrong("thrown", err.stack.split("\n").slice(0, 4).join(" "));
      }
    }
  }
}
for (const pack of PACKS
  ? PACKS.split(",")
  : MONSTERS
    ? []
    : ["spells24", "classes24", "feats24", "origins24", "equipment24"]) {
  const rows = await read(pack);
  for (const r of rows.filter(r => r.table === "items" && r.value.system?.activities))
    await play(
      `${pack}: ${r.value.name}`,
      r.value,
      rows.filter(e => e.table === "items.effects" && e.ids[0] === r.ids[0]).map(e => e.value)
    );
}
// MONSTERS=monsters plays the ones of the 2014 rules that dnd5e still ships, and nothing else.
const rows = PACKS ? [] : await read(MONSTERS ?? "actors24"),
  effectsOf = {};
for (const e of rows.filter(r => r.table === "actors.items.effects"))
  (effectsOf[e.ids.slice(0, 2).join(".")] ??= []).push(e.value);
for (const actor of rows.filter(r => r.table === "actors" && (r.value.type === "npc" || MONSTERS))) {
  const mine = rows
    .filter(r => r.table === "actors.items" && r.ids[0] === actor.ids[0] && (r.value.type !== "spell" || MONSTERS))
    .map(r => ({ value: r.value, effects: effectsOf[r.ids.join(".")] ?? [] }));
  for (const i of mine) await play(`${actor.value.name}: ${i.value.name}`, i.value, i.effects, mine);
}
console.log(`${uses} uses, ${problems.size} kinds of problem`);
for (const [what, where] of [...problems].sort((a, b) => b[1].length - a[1].length))
  console.log(`\n${where.length}x ${what}\n   ${[...new Set(where)].slice(0, 5).join(" | ")}`);
process.exit(problems.size ? 1 : 0);
