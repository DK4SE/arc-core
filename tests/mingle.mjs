/**
 * Creatures made of random rules from the whole book, fighting each other: attacks, saves, healing and turns, with every offer
 * accepted. Rules that work alone can still trip over each other.
 *   node tests/mingle.mjs [how many fights] [first seed]
 * PLAYER=1: a player has one side and the GM the other, each on their own screen.
 * UNSEEN=1 also lists the rules that never showed on a card.
 */
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, newScene, usersAre, docs, newCombat, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { act } = await import("../scripts/foundry/authority.mjs");
const { turnMoment } = await import("../scripts/foundry/turns.mjs");
const { SETTINGS, defaultOf } = await import("../scripts/settings-data.mjs");
const { gameMaster, onScreenOf, sitDown, protect, protectItem } = await import("./as-player.mjs");
const { PLAYER } = process.env;
const [fights = 500, first = 1] = process.argv.slice(2).map(Number);
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, promptSeconds: 5, textReader: true });
CONFIG.DND5E.conditionTypes = {};

const ID = "arc-core",
  ALL = book.entries.map(e => e.id),
  problems = new Map(),
  fired = new Set();
let seed = 0,
  played = 0,
  story = [];
const wrong = (what, detail) => {
  const key = `${what}: ${detail}`.replace(/\.\d+/g, "").slice(0, 420),
    had = problems.get(key) ?? [];
  problems.set(key, [...had, `seed ${seed} [${story.slice(-1)}]`]);
};
for (const level of ["error", "warn"])
  console[level] = (...args) =>
    wrong(level, args.map(a => (a instanceof Error ? a.stack.split("\n").slice(0, 5).join(" ") : String(a))).join(" "));
process.on("unhandledRejection", err => wrong("lost", err?.stack?.split("\n").slice(0, 5).join(" ")));

function chance(from) {
  let a = (from * 7919) >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const whole = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  return { whole, one: list => list[whole(0, list.length - 1)], often: p => next() < p };
}
/** Half of the fights use the module as it comes; the others change a few settings. Prompts always get their answer. */
const FIXED = { enabled: true, promptSeconds: 5, logLevel: "errors" };
function setTable({ whole, one, often }) {
  for (const key of Object.keys(SETTINGS)) fake.SETTINGS[key] = FIXED[key] ?? defaultOf(key, "full");
  if (often(0.5)) return;
  for (let n = whole(1, 5); n > 0; n--) {
    const key = one(Object.keys(SETTINGS).filter(k => !(k in FIXED))),
      { type, choices, range } = SETTINGS[key];
    fake.SETTINGS[key] = choices
      ? one(Object.keys(choices))
      : type === Boolean
        ? often(0.5)
        : whole(range.min, range.max);
    story.push(`${key}: ${fake.SETTINGS[key]}`);
  }
}
let cards = 0;
function card(data = {}) {
  const message = {
    id: `r${++cards}`,
    uuid: `ChatMessage.r${cards}`,
    documentName: "ChatMessage",
    isOwner: true,
    isAuthor: true,
    author: game.user,
    system: {},
    flags: data.flags ?? {}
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
ChatMessage.implementation.create = async data => card(data);

const KINDS = [
  { type: "attack", kind: "melee" },
  { type: "attack", kind: "ranged", classification: "weapon" },
  { type: "attack", kind: "ranged", classification: "spell", spell: true, damage: "2d8", damageType: "fire" },
  { type: "save", spell: true, damage: "3d6", damageType: "cold", save: ["con"] },
  { type: "save", spell: true, damage: null, save: ["wis"] },
  { type: "damage", spell: true, damage: "3d4", damageType: "force" },
  { type: "heal", spell: true, damage: "2d8", damageType: "healing" },
  { type: "utility", damage: null }
];
/** What Undo must give back. */
const picture = actors =>
  actors.map(a => ({
    hp: a.system.attributes.hp.value,
    temp: a.system.attributes.hp.temp || 0,
    tempmax: a.system.attributes.hp.tempmax || 0,
    exhaustion: a.system.attributes.exhaustion || 0,
    statuses: [...a.statuses].sort().join(),
    effects: a.effects
      .map(e => `${e.name}:${JSON.stringify(e.flags?.[ID]?.charges ?? null)}`)
      .sort()
      .join(),
    uses: a.items.map(i => i.system.uses?.spent || 0).join(),
    at: `${a.token.x},${a.token.y}`
  }));
async function fight() {
  const { whole, one, often } = chance(seed),
    scene = newScene(),
    me = player("me", { wants: often(0.7) ? /./ : null });
  docs.clear();
  newCombat();
  usersAre(me);
  game.messages = [];
  const gm = PLAYER ? gameMaster(me) : { id: "gm", name: "GM", isGM: true, targets: new Set() };
  if (PLAYER) sitDown(me, gm, scene);
  else game.user = gm;
  const screenOf = actor => (PLAYER && actor.testUserPermission(me, "OWNER") ? me : gm);
  FakeRoll.next = [];
  story = [];
  setTable(chance(seed + 0.5));
  const people = ["Ann", "Bo", "Cy", "Di"].map((name, n) =>
    creature(name, {
      x: n * 100,
      owner: PLAYER && n % 2 ? gm : me,
      scene,
      hp: whole(20, 300),
      side: n % 2 ? -1 : 1,
      type: n % 2 ? "npc" : "character",
      classes: { [one(["fighter", "rogue", "wizard", "monk", "paladin"])]: whole(1, 20) }
    })
  );
  canvas.scene.tokens = scene.tokens;
  game.combat.combatants = people.map(actor => ({ id: actor.name, actor, tokenId: actor.token.id }));
  game.combat.turns = game.combat.combatants;
  for (const actor of people) {
    actor.system.attributes.hp.value = whole(1, actor.system.attributes.hp.max);
    for (let n = whole(5, 30); n > 0; n--) giveItem(actor, one(ALL), { type: often(0.3) ? "spell" : "feat", uses: 5 });
    if (often(0.3)) actor.statusSet.add(one(["prone", "poisoned", "blinded", "restrained", "invisible", "frightened"]));
  }
  if (PLAYER) people.forEach(protect);
  const journal = [],
    turns = often(0.5);
  let before = [];
  for (let n = whole(3, 8); n > 0; n--) {
    game.combat.turn = whole(0, 3);
    const { spell, ...kind } = one(KINDS),
      who = one(people),
      target = kind.type === "heal" ? one(people) : one(people.filter(p => p !== who)),
      targets = kind.type === "save" ? people.filter(p => p !== who).slice(0, whole(1, 3)) : [target];
    if (turns && often(0.5))
      await step(`${who.name} turn`, () => onScreenOf(gm, () => turnMoment(who, one(["turnStart", "turnEnd"]))));
    for (const p of people) p.nextSaves = Array.from({ length: 4 }, () => whole(1, 25));
    const item = giveItem(who, one(ALL), {
      type: spell ? "spell" : "weapon",
      system: { equipped: true, level: spell ? whole(0, 5) : 0, properties: new Set() }
    });
    const activity = fake.activity(item, { ...kind, d20: whole(2, 28), Flow }),
      message = onScreenOf(screenOf(who), card);
    if (PLAYER) protectItem(item);
    before.push(null);
    activity.crit = often(0.15);
    before[before.length - 1] = picture(people);
    const name = `${who.name} ${kind.type} ${item.identifier} on ${targets.map(t => t.name)}; has ${who.items.map(i => i.identifier)}; foes ${targets.map(t => t.items.map(i => i.identifier))}`;
    await step(name, () =>
      onScreenOf(screenOf(who), () =>
        new Flow(activity, { usage: { arc: { targets: targets.map(t => t.uuid) } }, results: { message } }).run()
      )
    );
    journal.push(message);
    for (const p of people) {
      const { value, max, temp } = p.system.attributes.hp;
      if (!(value >= 0 && value <= max && Number.isInteger(value)) || !(Number.isFinite(temp ?? 0) && (temp ?? 0) >= 0))
        wrong("hp", `${value}/${max} temp ${temp}`);
      for (const e of p.effects)
        if (/undefined|NaN|\[object/.test(JSON.stringify(e.toObject()))) wrong("effect", JSON.stringify(e.toObject()));
    }
    for (const m of game.messages)
      for (const l of m.flags[ID]?.result?.lines ?? [])
        if (/undefined|NaN|null|\[object|\{\w*\}|@\w+\./.test(l.text ?? "undefined")) wrong("words", `"${l.text}"`);
  }
  for (const m of game.messages)
    for (const w of [...(m.flags[ID]?.result?.why ?? []), ...(m.flags[ID]?.result?.lines ?? [])]) {
      const said = String(w.text ?? w.name ?? w);
      for (const id of ALL) if (said.includes(id)) fired.add(id);
    }
  for (const m of journal.reverse()) {
    // A Reaction that attacks has a card of its own, and is undone there.
    for (const later of game.messages.splice(game.messages.indexOf(m)).reverse())
      await step("undo", () => onScreenOf(later.author ?? gm, () => act("undo", { message: later.uuid })));
    const was = before.pop(),
      now = picture(people);
    if (!turns)
      for (const [i, p] of was.entries())
        for (const key of Object.keys(p))
          if (key === "uses" ? !now[i].uses.startsWith(p.uses) : now[i][key] !== p[key])
            wrong(
              `undo left ${key}`,
              `${p[key]} / ${now[i][key]} after ${story.filter(s => s !== "undo")[before.length]}`
            );
    if (m.flags[ID]?.result?.missed) wrong("undo missed", m.flags[ID].result.journal.map(j => j.op).join());
  }
}
async function step(name, work) {
  story.push(name);
  played++;
  try {
    await Promise.race([work(), new Promise((_, no) => setTimeout(() => no(new Error("never ended")), 3000).unref())]);
  } catch (err) {
    wrong("thrown", err.stack.split("\n").slice(0, 5).join(" "));
  }
}
for (seed = first; seed < first + fights; seed++) await fight();
console.log(
  `${fights} fights, ${played} steps, ${problems.size} kinds of problem, ${fired.size} of ${ALL.length} rules seen on cards`
);
// UNSEEN=1 lists the rules that did nothing in all this: some may never do anything.
if (process.env.UNSEEN) console.log(`UNSEEN ${ALL.filter(id => !fired.has(id)).join(" ")}`);
for (const [what, where] of [...problems].sort((a, b) => b[1].length - a[1].length))
  console.log(`\n${where.length}x ${what}\n   ${where[0].slice(0, 700)}`);
process.exit(problems.size ? 1 : 0);
