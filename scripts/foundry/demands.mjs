/**
 * What the text of a monster's attack asks for (engine/clauses.mjs), checked against the creatures on the map:
 * the target's size and kind, a charge, a save after the hit, a second failure.
 */
import { ID, book, setting } from "../shared.mjs";
import {
  readClauses,
  sectionOf,
  clauseFor,
  demandOf,
  afterSave,
  choicesOf,
  otherwiseDamage,
  unmet,
  straightRun
} from "../engine/clauses.mjs";
import { strip } from "../engine/reader.mjs";
import { extraIn, rolled, versionIn } from "../engine/versions.mjs";
import { actorOf, activeEffects, creature, distance, evaluate, tokenOf, identifierOf } from "./facts.mjs";
import { act } from "./authority.mjs";
import { alliesOf, context, rulesFor } from "./candidates.mjs";
import { inFight, pathsWork, footOf } from "./walk.mjs";
import { ask } from "./prompts.mjs";
import { filled, heldBy, htmlOf, savesOf, saysWhom } from "./traits.mjs";
import { nameOf } from "./log.mjs";
import { heldWith } from "./grips.mjs";
import { totalFor } from "./formulas.mjs";
import { afterDamage, perform } from "./perform.mjs";
import { drainMaximum, giveEffect, statusName, withered, setStatus } from "./effects.mjs";
import { inFeet } from "./units.mjs";

const NOTHING = Object.freeze({ hit: [], save: null, alone: null, stages: [], extra: null, heal: null, unread: [] });
const speed = (key, type, value) => [{ key: `system.attributes.movement.${key}`, type, value }];
const lower = (key, value) => ({ key, type: "add", value });
const SIX = ["str", "dex", "con", "int", "wis", "cha"],
  WAYS = ["mwak", "rwak", "msak", "rsak"];
const during = (when, act, more = {}) => ({ when, holder: "effect", do: act, ...more });
const BURDENS = {
  concentration: () => [lower("system.attributes.concentration.roll.mode", "-1")],
  save: abilities => abilities.map(a => lower(`system.abilities.${a}.save.roll.mode`, "-1")),
  check: abilities => abilities.map(a => lower(`system.abilities.${a}.check.roll.mode`, "-1")),
  attack: () => []
};
const LESS = {
  attack: dice => WAYS.map(way => lower(`system.rolls.attack.${way}.bonus`, `-${dice}`)),
  damage: dice => WAYS.map(way => lower(`system.rolls.damage.${way}.bonus`, `-${dice}`)),
  save: dice => [lower("system.rolls.ability.save.bonus", `-${dice}`)],
  check: dice => [lower("system.rolls.ability.check.bonus", `-${dice}`)]
};
const KINDS = { save: "saves", check: "ability checks", attack: "attacks", concentration: "Concentration saves" };
/** What the text does besides conditions, as effects: with a source the rule book already knows, or with their own rules. */
const MARKS = {
  noHealing: () => ({ source: "chill-touch", name: "Can't regain Hit Points" }),
  noReactions: () => ({ source: "no-reactions", name: "No Reactions" }),
  noOpportunity: () => ({ source: "shocking-grasp", name: "No Opportunity Attacks" }),
  disadvantage: () => ({ source: "vicious-mockery", name: "Disadvantage on its next attack" }),
  advantage: () => ({ source: "guiding-bolt", name: "Next attack against it has Advantage" }),
  still: () => ({ source: "text-speed", name: "Speed 0", changes: speed("multiplier", "override", "0") }),
  halved: () => ({ source: "text-speed", name: "Half Speed", changes: speed("multiplier", "multiply", "0.5") }),
  slower: feet => ({ source: "text-speed", name: `Speed -${feet} ft`, changes: speed("bonus", "add", `-${feet}`) }),
  noBonus: () => ({
    name: "No Bonus Actions",
    rules: [during("beforeUse", { forbid: "It can't take Bonus Actions." }, { if: { cost: ["bonus"] } })]
  }),
  weakened: () => ({ name: "Disadvantage on attack rolls", rules: [during("attack", { disadvantage: true })] }),
  exposed: () => ({ name: "Attacks against it have Advantage", rules: [during("attacked", { advantage: true })] }),
  burden: ({ kinds, abilities }) => ({
    name: `Disadvantage on ${abilities.length ? `${abilities.join(", ").toUpperCase()} ` : ""}${kinds.map(k => KINDS[k]).join(" and ")}`,
    changes: kinds.flatMap(kind => BURDENS[kind](abilities.length ? abilities : SIX)),
    ...(kinds.includes("attack")
      ? {
          rules: [during("attack", { disadvantage: true }, abilities.length ? { if: { usesAbility: abilities } } : {})]
        }
      : {})
  }),
  ac: value => ({ name: `AC -${value}`, changes: [lower("system.attributes.ac.bonus", `-${value}`)] }),
  minus: ({ dice, on }) => ({
    name: `-${dice} to ${on.join(" and ")} rolls`,
    changes: on.flatMap(kind => LESS[kind](dice))
  }),
  ongoing: ({ formula, type, when, theirs, more }) => ({
    name: type
      ? `${[{ formula, type }, more].flatMap(p => (p ? `${p.formula} ${p.type}` : [])).join(" and ")} each turn`
      : theirs
        ? `Loses ${formula} HP each turn`
        : `Wounded: -${formula} HP each turn`,
    rules: [
      during(
        `${theirs ? "otherTurn" : "turn"}${when === "end" ? "End" : "Start"}`,
        type ? { damageSelf: more ? [{ formula, type }, more] : { formula, type } } : { loseHp: formula },
        // On the turns of what has swallowed it.
        theirs ? { if: { otherIsOrigin: true } } : {}
      ),
      // Healing closes a wound that only takes Hit Points.
      ...(type || theirs ? [] : [during("healing", { closes: true })])
    ]
  }),
  oneAction: () => ({
    name: "An action or a Bonus Action, not both",
    rules: ["bonus", "action"].map((cost, i, both) =>
      during(
        "beforeUse",
        { forbid: "An action or a Bonus Action, not both." },
        { if: { cost: [cost], spent: [both[1 - i]] } }
      )
    )
  }),
  guarded: value => ({ name: `AC +${value}`, changes: [lower("system.attributes.ac.bonus", `+${value}`)] }),
  favoured: ({ attack, save }) => ({
    name: `Advantage on ${[attack && "attacks", save && "saves"].filter(Boolean).join(" and ")}`,
    rules: [attack && during("attack", { advantage: true }), save && during("save", { advantage: true })].filter(
      Boolean
    )
  }),
  mute: () => ({
    name: "Can't speak",
    rules: [
      during(
        "beforeUse",
        { forbid: "The spell needs a Verbal component, and it can't speak." },
        { if: { property: ["vocal"] } }
      )
    ]
  }),
  restless: kinds => ({
    name: `No benefit from a ${kinds.map(k => k[0].toUpperCase() + k.slice(1)).join(" or ")} Rest`,
    rules: kinds.map(kind => during(kind === "long" ? "rested" : "shortRested", { noRest: true }))
  }),
  // The one it becomes is somebody else's to play: the card says so when it happens.
  reborn: ({ as, hp }) => ({
    name: `Becomes a ${as} at 0 HP`,
    rules: [
      during("dropped", {
        setHp: String(hp),
        endEffect: true,
        note: `it is a ${as} now, under the GM's control. Change its sheet by hand.`
      })
    ]
  }),
  attached: () => ({ name: "Something is attached to it" }),
  shares: () => ({ name: "Takes half of what hurts the one that holds it" })
};
/** What a mark changes on the sheet, to see whether the item's own effect does it already. */
const DOES = { ac: /\.ac\./, guarded: /\.ac\./ };
/** Marks that happen at once and leave no effect behind. */
const AT_ONCE = [
  "push",
  "maximum",
  "feeds",
  "exhaustion",
  "drops",
  "dies",
  "slain",
  "drained",
  "corroded",
  "rusted",
  "freed",
  "stable"
];
/** What lasts as long as the condition it was told with. */
const HANGS_ON = ["ongoing", "mute", "shares", "restless"];
const SPEEDS = ["still", "halved", "slower"];
const changesOf = effect => [...(effect.system?.changes ?? effect.changes ?? [])];
const known = new WeakMap();

const SECONDS = { round: 6, turn: 6, minute: 60, hour: 3600, day: 86400 };
/** What these give depends on more than one sentence: Hit Points in steps, a list of diseases, a choice of two. */
const TANGLED = new Set([
  "divine-word",
  "antipathy-sympathy",
  "freezing-sphere",
  "contagion",
  "vitriolic-sphere",
  "acid-arrow",
  "symbol",
  "prismatic-spray",
  "prismatic-wall"
]);
/** A spell that an importer left without effects and that has no rule: its words are all there is. */
const isBare = item => !hasEffects(item) && !TANGLED.has(identifierOf(item)) && !hasRules(item);
/** What a spell gives lasts as long as the spell, unless its text names another time. */
function spellText(item, words) {
  const { value, units } = item.system.duration ?? {},
    seconds = (Number(value) || 0) * (SECONDS[units] ?? 0),
    text = readClauses(words, {
      friendly: ![...(item.system.activities ?? [])].some(a => ["attack", "save", "damage"].includes(a.type))
    }),
    timed = c =>
      c.until || c.seconds || c.along || c.statuses.join() === "prone" ? c : { ...c, endless: undefined, seconds };
  if (!seconds) return text;
  return { ...text, hit: text.hit.map(timed), stages: text.stages.map(s => ({ ...s, clauses: s.clauses.map(timed) })) };
}
/** Does its text say that one of these conditions ends when whoever gave it is Incapacitated? */
export function endsWithItsHolder(item, statuses) {
  const { hit = [], stages = [] } = textOf(item);
  return [...hit, ...stages.flatMap(s => s.clauses)].some(
    c => c.whileAble && c.statuses.some(s => statuses.includes(s))
  );
}
/** What the item's text says, read once. Spells have rules or effects of their own, nearly always. */
export function textOf(item) {
  if (!setting("textReader") || !item || (item.type === "spell" && !isBare(item))) return NOTHING;
  const html = htmlOf(item),
    before = known.get(item);
  if (before?.html === html) return before.text;
  if (item.type === "spell") {
    const text = spellText(item, filled(item, html));
    known.set(item, { html, text });
    return text;
  }
  const hurts = [...(item.system.activities ?? [])].some(a => ["attack", "save", "damage"].includes(a.type)),
    text = readClauses(filled(item, html), { friendly: !hurts });
  known.set(item, { html, text });
  return text;
}

const parted = new WeakMap();
/** The same for one of several saves of an item. `sole`: the text is sure to speak of this one. */
function textFor(item, activity) {
  const all = textOf(item),
    saves = [...(item?.system.activities ?? [])].filter(a => a.type === "save");
  if (all === NOTHING || activity?.type !== "save" || saves.length < 2) return { ...all, sole: saves.length === 1 };
  const html = htmlOf(item);
  let mine = parted.get(item);
  if (mine?.html !== html) parted.set(item, (mine = { html, by: new Map() }));
  if (!mine.by.has(activity.id)) {
    const about = { id: activity.id, ability: savesOf(activity)[0], name: activity.name },
      part = sectionOf(filled(item, html), about);
    const spell = item.type === "spell",
      read = part ? { ...(spell ? spellText(item, part) : readClauses(part)), sole: true } : null;
    // Older spells come with a second save for the end of a turn. The text gives its effect at the first one.
    mine.by.set(activity.id, read ?? (spell ? { ...(activity.id === saves[0].id ? all : NOTHING), sole: true } : null));
  }
  return mine.by.get(activity.id) ?? { ...all, sole: false };
}

/** The conditions of an effect. Some items carry one called "Poisoned" that holds another condition: then the name counts. */
function statusesOf(effect, clauses) {
  const statuses = [...(effect.statuses ?? [])],
    name = (effect.name ?? "").trim().toLowerCase();
  const slip =
    statuses.length === 1 && statuses[0] !== name && clauseFor(clauses, [name]) && !clauseFor(clauses, statuses);
  return slip ? [name] : statuses;
}
const timing = ({ until, seconds, endless }) => ({ until, seconds, ...(endless ? { endless } : {}) });
/** An item with rules of its own has said everything already: its text would do it twice. */
const hasRules = item => {
  const { from, rules } = rulesFor(item);
  if (!/^(?:item|rule book|behaves like .*)$/.test(from ?? "")) return false;
  // Hold Person's rule waits for its effect. Without one on the item, only the text can give it.
  return hasEffects(item) || !rules.length || rules.some(r => !waits(r));
};
/** Rules that only speak of an effect that is there, of its area, or of who the target is. */
const waits = ({ holder, when, do: act }) =>
    ["effect", "concentration", "mark", "zone"].includes(holder) ||
    when === "targeted" ||
    (when === "effects" && !act.oneEffect),
  hasEffects = item => [...(item.effects ?? [])].some(e => !e.transfer);
/** Nothing on the sheet, or changes that miss: a creature has no "system.armor.value". The mark takes its place. */
const isIdle = (effect, marks) =>
  changesOf(effect).every(
    c => c.key === "system.armor.value" || (marks.includes("burden") && /abilities\.\w+\.bonuses\.check$/.test(c.key))
  );
/** An effect that is only a name, such as "Next Attack: Disadvantage". The mark read from the text takes its place. */
const isEmpty = effect => !effect.statuses?.size && !effect.statuses?.length && !changesOf(effect).length;
/**
 * An import puts every condition that a text names into one effect, called like the item: Prone among them, which only
 * comes when the worm spits its victim out. Then the text decides what is given, when, and for how long.
 */
function isLump(item, effect) {
  // "Petrifying Gaze (Recharge 4-6)" is that of "Petrifying Gaze".
  const statuses = [...(effect.statuses ?? [])],
    bare = ({ name } = {}) =>
      (name ?? "")
        .replace(/\s*\([^)]*\)\s*$/, "")
        .trim()
        .toLowerCase(),
    same = bare(effect) === bare(item);
  if (!same || !statuses.length || !["feat", "weapon"].includes(item.type) || changesOf(effect).length) return false;
  if (hasRules(item)) return false;
  const { hit, stages } = textOf(item),
    clauses = [...hit, ...stages.flatMap(s => s.clauses)].filter(c => c.statuses.length);
  return clauses.length > 0 && !clauses.some(c => statuses.every(s => c.statuses.includes(s)));
}
/** Conditions and marks the text gives and none of these activities does. An effect nobody applies counts for nothing. */
function forgotten(item, clauses, from) {
  if (hasRules(item)) return [];
  const own = from.flatMap(a => (a ? heldBy(item, a).filter(e => !isLump(item, e)) : [])),
    held = new Set(own.flatMap(e => statusesOf(e, clauses))),
    does = pattern => own.some(e => changesOf(e).some(c => pattern.test(c.key ?? ""))),
    slows = does(/movement/);
  const left = marks =>
    Object.entries(marks ?? {}).filter(
      ([mark]) =>
        !(slows && SPEEDS.includes(mark)) &&
        !(DOES[mark] && does(DOES[mark])) &&
        !(mark === "exhaustion" && held.has(mark))
    );
  return clauses
    .map(c => ({ ...c, statuses: c.statuses.filter(s => !held.has(s)), beside: c.statuses, marks: left(c.marks) }))
    .filter(c => c.statuses.length || c.marks.length);
}

/* The charge */

/** Feet the attacker has just moved straight at the target. Null when nobody kept count: outside a fight, or without squares. */
function chargeOf(attacker, target) {
  const me = tokenOf(attacker),
    other = tokenOf(target);
  if (!me || !other || !inFight(me) || !pathsWork()) return null;
  const { size, distance } = me.parent.grid,
    here = footOf(me);
  let path = [];
  for (const { x, y, action } of me.movementHistory ?? []) {
    // Being pushed or teleported is no charge.
    if (["displace", "blink"].includes(action)) path = [];
    path.push({ i: Math.round(y / size), j: Math.round(x / size) });
  }
  const last = path.at(-1);
  if (last?.i !== here.i || last?.j !== here.j) path.push(here);
  return straightRun(path, footOf(other), inFeet(distance || 5));
}
const afterMoving = a =>
  a.type === "attack" && (/^moving\b/i.test(a.name ?? "") || /\bmoved\b/i.test(a.activation?.condition ?? ""));

/** What a check to pull it off has to reach. The stirge asks for none. */
const detachDC = item => [...item.system.activities].find(a => a.type === "check")?.check?.dc?.value ?? null;

/** One hit, and what it brings besides damage. `attack`: the Attack of attack.mjs. */
export class Hit {
  constructor(attack) {
    this.attack = attack;
    this.item = attack.flow.item;
    this.text = textFor(this.item, attack.activity);
    /** The user chose the attack that is made after moving: take their word for it. */
    this.charge = afterMoving(attack.activity) ? Infinity : undefined;
    /** The same attack after a charge, when the item has it as a separate one. */
    this.twin = this.charge ? null : ([...(this.item.system.activities ?? [])].find(afterMoving) ?? null);
  }

  /** Is the target what the text asks for? The reason goes under "Why?". */
  async allows(demand, what) {
    if (!demand) return true;
    const { attacker, target, log } = this.attack,
      { size, kinds, statuses, hp: now } = creature(target),
      // "If it has 100 Hit Points or fewer" speaks of what it had before the damage of this very use.
      hp = demand.maxHp ? (this.attack.flow.before?.get(target.uuid) ?? now) : now,
      held = demand.limbs ? heldWith(attacker, this.item, target) : 0,
      why = charge =>
        unmet(demand, { size, kinds, statuses, hp, charge, held, advantage: this.attack.facts?.advantage });
    if (demand.charge && this.charge === undefined) this.charge = chargeOf(attacker, target);
    let reason = why(this.charge ?? null);
    if (!reason && demand.charge && this.charge === null) {
      const label = `It moved ${demand.charge} ft or more straight at ${nameOf(target)}`,
        text = "Outside combat nobody counts the movement. No answer means no.",
        options = [{ id: "yes", label, img: this.item.img }];
      this.charge = (await ask(attacker, { title: this.item.name, text, options })).length ? Infinity : 0;
      reason = why(this.charge);
    }
    if (reason) log.because(`${nameOf(target)}: no ${what}, ${reason}`);
    return !reason;
  }

  /** The extra damage of a charge, when the attack chosen was the ordinary one. */
  async riders() {
    const { twin, item, text, attack } = this;
    // The attack with the charge in it was chosen by hand.
    if (!text.extra || (this.charge === Infinity && !twin)) return [];
    const said = strip(filled(item)),
      version = versionIn(said);
    if (!twin || version?.instead) {
      const parts = extraIn(said),
        act = version?.instead ? rolled(version) : { addDamage: parts };
      if (!version?.instead && !parts.length) return [];
      return (await this.allows(text.extra, "extra damage")) ? [this.charged(act)] : [];
    }
    const own = [...(attack.activity.damage?.parts ?? [])].map(p => p.formula);
    const more = [...(twin.damage?.parts ?? [])].filter(p => {
      const at = own.indexOf(p.formula);
      if (at >= 0) own.splice(at, 1);
      return at < 0;
    });
    if (!more.length || !(await this.allows(text.extra, "extra damage"))) return [];
    return [this.charged({ addDamage: more.map(p => ({ formula: p.formula, type: [...p.types][0] ?? "weapon" })) })];
  }
  charged(act) {
    const { attacker: actor } = this.attack,
      rule = { when: "hit", do: act };
    return { identifier: "charge", name: "Charge", rule, item: this.item, actor, ctx: context({ self: actor }) };
  }

  /** The hold in place of the damage, when the text gives that choice. */
  async spares() {
    const { attacker, target } = this.attack,
      // Arrow of Restraint: the save is what comes instead.
      save = [...(this.item.system.activities ?? [])].find(
        a => a.type === "save" && /\binstead of dealing damage\b/i.test(a.activation?.condition ?? "")
      ),
      either = this.text.hit.find(c => c.instead) ?? (save && { statuses: [save.name], demand: null });
    if (!either || !(await this.allows(either.demand, either.statuses.join(" and ")))) return false;
    const text = `${nameOf(target)} is hit. Hold it, or deal the damage?`,
      options = [
        { id: "hold", label: `Hold it: ${either.statuses.join(" and ")}`, img: this.item.img },
        { id: "hurt", label: "Deal the damage", img: this.item.img }
      ],
      [picked] = await ask(attacker, { title: this.item.name, text, options });
    if (picked === "hold") return true;
    this.declined = either.statuses;
    this.noSave = !!save;
    return false;
  }
  /** Part of the hold that was not chosen? */
  isDeclined({ instead, along } = {}) {
    return !!this.declined && (!!instead || this.declined.includes(along));
  }

  /** The effects and conditions of the hit, then the save it asks for. */
  async brings() {
    const { attack, item, text, twin } = this,
      { flow, target, activity } = attack;
    if (target.statuses?.has("dead")) return;
    const all = [...text.hit, ...text.stages.flatMap(s => s.clauses)],
      special = activity.target?.affects?.special,
      otherwise = special ? demandOf(`if the target is a ${special} creature`) : null;
    const rest = await this.oneOf(forgotten(item, text.hit, [activity, twin])),
      clings = rest.find(c => c.marks.some(([mark]) => mark === "attached"));
    // First of all: the rest lasts as long as this does.
    if (clings && (await this.allows(clings.demand, "hold"))) await this.give(clings);
    const how = async effect => {
      if (isLump(item, effect)) return null;
      const statuses = statusesOf(effect, all),
        clause = clauseFor(text.hit, statuses);
      if (this.isDeclined(clause ?? undefined) || statuses.some(s => this.declined?.includes(s))) return null;
      // It does not hold on to one that is too large.
      if (clings && !this.clinging) return null;
      // The save decides about this one.
      if (!clause && text.save && text.stages.some(s => clauseFor(s.clauses, statuses))) return null;
      if (isEmpty(effect) && text.hit.some(c => c.marks) && !hasRules(item)) return null;
      // The penalty to armor adds up, and only counts for who wears any.
      if (
        text.hit.some(c => c.marks?.corroded) &&
        changesOf(effect).every(c => /\.ac\./.test(c.key ?? "")) &&
        !hasRules(item)
      )
        return null;
      if (!(await this.allows(clause ? clause.demand : otherwise, effect.name))) return null;
      // "Its Speed decreases until the end of its next turn": the text knows how long.
      const slows = !statuses.length && changesOf(effect).some(c => /movement/.test(c.key ?? "")),
        slower = slows && text.hit.find(c => SPEEDS.some(s => c.marks && s in c.marks));
      const tie = clause?.tied && !statuses.includes(clause.tied) ? this.holding(clause.tied) : null,
        on = this.clinging ?? tie,
        along = on ? { along: { uuid: on.uuid, name: on.name } } : {};
      return { statuses, dc: clause?.escape, ...timing(clause ?? (slower || {})), ...along };
    };
    await flow.applyEffects([{ actor: target }], { how });
    if (twin) {
      const own = new Set((activity.applicableEffects ?? []).map(p => p._id));
      await flow.applyEffects([{ actor: target }], { from: twin, how: e => (own.has(e.id) ? null : how(e)) });
    }
    for (const clause of rest)
      if (
        clause !== clings &&
        (!clause.clung || this.clinging) &&
        !this.isDeclined(clause) &&
        (await this.allows(clause.demand, clause.statuses.join(" and ") || "effect"))
      )
        await this.give(clause);
    this.byHand(text.unread);
    if (text.save && !this.noSave) await this.asks(text.save);
  }
  /** "Its choice of (A) … or (B) …": asked, among those that this target can get. */
  async oneOf(clauses, choices = []) {
    if (choices.length) return this.oneNamed(clauses, choices);
    const options = clauses.filter(c => c.option);
    if (options.length < 2) return clauses;
    const { die } = options[0];
    if (die) {
      const { total } = await evaluate(`1d${die}`, {});
      this.attack.log.note(`1d${die}: ${total}`, "dice");
      return clauses.filter(c => !c.option || Number(c.option) === total);
    }
    const able = [];
    for (const c of options) if (await this.allows(c.demand, c.statuses.join(" and "))) able.push(c);
    const { attacker, target } = this.attack,
      about = { title: this.item.name, text: `Which one for ${nameOf(target)}?` },
      list = able.map(c => ({ id: c.option, label: c.statuses.map(statusName).join(" and "), img: this.item.img })),
      [picked = able[0]?.option] = able.length > 1 ? await ask(attacker, { ...about, options: list }) : [];
    return clauses.filter(c => !c.option || c.option === picked);
  }
  /** "One of the following effects": chosen once for all targets of this use, with the damage it has. */
  async oneNamed(clauses, choices) {
    const { flow, attacker, target, log } = this.attack,
      { item } = this;
    flow.chosen ??= ask(attacker, {
      title: item.name,
      text: "Which effect?",
      options: choices.map(({ name }) => ({ id: name, label: name, img: item.img }))
    }).then(([id]) => id ?? choices[0].name);
    const picked = await flow.chosen,
      { damage } = choices.find(c => c.name === picked);
    if (damage) {
      const c = {
        identifier: identifierOf(item),
        name: item.name,
        item,
        actor: attacker,
        rule: { do: { damageOther: damage } }
      };
      await perform({ ...c, ctx: context({ self: attacker }) }, { target, log }, ["damageOther"]);
    }
    return clauses.filter(c => !c.option || c.option === picked);
  }
  /** A staff that shatters some day, or healing that has an activity of its own: nothing to do at this hit. */
  isNoise(sentence) {
    const { item } = this;
    // A rule of the item gives this Disadvantage already.
    if (/\bhas Disadvantage on the save\b/i.test(sentence))
      return rulesFor(item).rules.some(r => r.when === "targeted" && r.do?.disadvantage);
    if (/\bregains\b[^.]*\bhit points\b/i.test(sentence))
      return [...(item.system.activities ?? [])].some(a => a.type === "heal");
    return item.type === "weapon" && item.actor?.type !== "npc" && !/\b(?:target|creature)\b/i.test(sentence);
  }
  /** What the text says and nobody carries out: a line on the card, not silence. */
  byHand(sentences) {
    const { log } = this.attack;
    if (this.item.type === "spell" || hasRules(this.item)) return;
    for (const s of sentences) {
      const text = `By hand: ${s}`;
      if (!log.lines.some(l => l.text === text) && !this.isNoise(s)) log.note(text, "hand-pointer");
    }
  }
  /** The effect of this attacker that holds a condition: what "while Poisoned" hangs on. */
  holding(status) {
    const mine = activeEffects(this.attack.target).filter(e => e.statuses?.has(status));
    return mine.find(e => e.flags?.[ID]?.effect?.origin === this.attack.attacker.uuid) ?? mine[0] ?? null;
  }
  /** Conditions and marks that are only in the text. `dc`, `ability`: the save that can end them, when it is `repeated`. */
  async give(
    { statuses, marks, escape, until, seconds, tied, along: said, clung, whileAble, beside = [] },
    { dc = null, ability, repeated = false, held = [], worse = null } = {}
  ) {
    const { attacker: actor, target, log } = this.attack,
      { item } = this;
    const c = {
      identifier: identifierOf(item),
      name: item.name,
      item,
      actor,
      scaling: this.attack.flow?.scaling,
      rule: { do: {} },
      ctx: context({ self: actor })
    };
    // The Poisoned condition "until the grapple ends", where the item brings only the grapple.
    const along = said ?? (tied && !statuses.includes(tied) ? tied : null),
      anchor = along ? this.holding(along) : null;
    // An immune creature is not Poisoned, so nothing comes along with it.
    if (along && !anchor && !target.statuses?.has(along)) return;
    /** What this hangs on: the condition it comes with, or the first effect of a save that is repeated. */
    let on = anchor ?? held.map(s => this.holding(s)).find(Boolean) ?? (clung ? this.clinging : null) ?? null;
    const later = () => (on?.uuid ? { along: { uuid: on.uuid, name: on.name } } : {});
    if (statuses.length) {
      const ends = worse ? { worse, repeat: "turnEnd" } : { until, seconds },
        spec = { status: statuses, whileAble, ...ends, ...later() },
        made = await giveEffect(target, spec, c, log, { dc: escape ?? dc, ability });
      if (repeated && made?.uuid) on = made;
    }
    for (const [mark, value] of marks) {
      if (AT_ONCE.includes(mark)) {
        await this.atOnce(mark, value, c);
        continue;
      }
      // Swallowed, and hurt every turn: the hurt ends with what holds it.
      if (HANGS_ON.includes(mark) && !until && !seconds)
        on ??= beside.map(s => this.holding(s)).find(Boolean) ?? this.clinging ?? null;
      if (mark === "shares" && !on) continue;
      const spec = { source: "text", part: mark, until, seconds, ...MARKS[mark](value), ...later() };
      if (repeated && !on && ability)
        spec.rules = [...(spec.rules ?? book.get(spec.source)), during("turnEnd", { repeatSave: {} })];
      const made = await giveEffect(target, spec, c, log, { dc: mark === "attached" ? detachDC(item) : dc, ability });
      if (repeated && made?.uuid) on ??= made;
      if (mark === "attached" && made?.uuid) this.clinging = made;
    }
  }
  /** What this attacker held it with is over: it is inside now. */
  async letGo() {
    const { target, attacker, log } = this.attack,
      mine = e => e.statuses?.has("grappled") && e.flags?.[ID]?.effect?.origin === attacker.uuid;
    for (const { uuid } of activeEffects(target).filter(mine)) log.did(await act("removeEffect", { uuid }));
  }
  /** Moved, drained, exhausted: done and over. */
  async atOnce(mark, value, c) {
    const { target, attacker, log, flow } = this.attack;
    if (mark === "stable") return void (target.statuses?.has("dead") || (await setStatus(target, "stable", log)));
    if (mark === "push") return perform({ ...c, rule: { do: { push: value } } }, { target, log }, ["push"]);
    if (mark === "exhaustion") return perform({ ...c, rule: { do: { exhaust: value } } }, { target, log }, ["exhaust"]);
    if (mark === "slain") return creature(target)?.hp <= 0 ? this.kill() : undefined;
    if (mark === "drained") return this.drain(value, c);
    if (mark === "corroded") return this.corrode(c);
    if (mark === "rusted") return this.rust(c);
    if (mark === "freed") return this.letGo();
    if (mark === "drops" || mark === "dies") {
      if (creature(target)?.hp > 0) {
        const done = log.did(await act("hp", { actor: target.uuid, value: 0 }));
        if (done) await afterDamage(target, attacker, log, done, { activity: this.attack.activity, reactions: false });
      }
      return mark === "dies" ? this.kill() : undefined;
    }
    if (mark === "feeds" && value?.dice)
      return perform({ ...c, rule: { do: { heal: value.dice } } }, { target: attacker, log }, ["heal"]);
    if (mark === "maximum" && value?.dice) return drainMaximum(target, await totalFor(c, value.dice), log);
    const taken = flow.taken?.get(target.uuid) ?? {},
      amount = value === "any" ? Object.values(taken).reduce((n, v) => n + v, 0) : (taken[value] ?? 0);
    if (!(amount > 0)) return;
    if (mark === "feeds")
      return perform({ ...c, rule: { do: { heal: String(amount) } } }, { target: attacker, log }, ["heal"]);
    // dnd5e has done it already when the damage itself says so.
    if (taken.maximum) return withered(target, log);
    await drainMaximum(target, amount, log);
  }
  async kill() {
    const { target, log } = this.attack;
    if (!target.statuses?.has("dead")) await setStatus(target, "dead", log);
  }
  /** "The target's Strength score decreases by 1d4." It adds up, and at 0 the creature dies. */
  async drain({ ability, dice }, c) {
    const { target, log } = this.attack,
      less = await totalFor(c, dice),
      left = (target.system.abilities?.[ability]?.value ?? 10) - less,
      changes = [lower(`system.abilities.${ability}.value`, `-${less}`)];
    const spec = {
      source: "text",
      part: "drained",
      stack: "multi",
      name: `${ability.toUpperCase()} -${less}`,
      changes
    };
    await giveEffect(target, spec, c, log);
    if (left > 0) return;
    const done = log.did(await act("hp", { actor: target.uuid, value: 0 }));
    if (done) await this.kill();
  }
  /** Acid that eats armor: -1 to its AC each time, and at 10 there is nothing left of it. */
  async corrode(c) {
    const { target, log } = this.attack,
      armor = [...(target.items ?? [])].find(
        i => i.type === "equipment" && i.system.equipped && ["light", "medium", "heavy"].includes(i.system.type?.value)
      );
    if (!armor) return log.because(`${nameOf(target)} wears no armor`);
    if (armor.system.properties?.has?.("mgc")) return log.because(`${armor.name} is magical`);
    const part = `corroded-${armor.id}`,
      times = activeEffects(target).filter(e => e.flags?.[ID]?.effect?.part === part).length + 1,
      changes = [lower("system.attributes.ac.bonus", "-1")];
    await giveEffect(target, { source: "text", part, stack: "multi", name: `${armor.name}: AC -1`, changes }, c, log);
    if ((armor.system.armor?.value ?? 99) - times <= 10)
      log.note(`${armor.name} is destroyed. Take it off ${nameOf(target)}'s sheet by hand.`, "hand-pointer");
  }
  /** The touch of a rust monster: the armor or a weapon, whichever its user picks. A weapon at -5 is gone. */
  async rust(c) {
    const { target, attacker, log } = this.attack,
      bare = [...(target.items ?? [])].filter(i => i.system.equipped && !i.system.properties?.has?.("mgc")),
      worn = bare.find(i => i.type === "equipment" && ["light", "medium", "heavy"].includes(i.system.type?.value)),
      things = [
        worn,
        ...bare.filter(i => i.type === "weapon" && !["natural", "improv"].includes(i.system.type?.value))
      ].filter(Boolean);
    if (!things.length) return log.because(`${nameOf(target)} carries nothing that rusts`);
    const options = things.map(i => ({ id: i.id, label: i.name, img: i.img })),
      text = `What does it touch on ${nameOf(target)}? Only metal rusts.`,
      [picked] = things.length > 1 ? await ask(attacker, { title: this.item.name, text, options }) : [things[0].id],
      thing = things.find(i => i.id === picked);
    if (!thing) return;
    if (thing === worn) return this.corrode(c);
    const part = `rusted-${thing.id}`,
      times = activeEffects(target).filter(e => e.flags?.[ID]?.effect?.part === part).length + 1,
      rules = [during("attack", { bonus: "-1" }, { if: { item: [identifierOf(thing)] } })];
    await giveEffect(target, { source: "text", part, stack: "multi", name: `${thing.name}: -1 to hit`, rules }, c, log);
    if (times >= 5)
      log.note(`${thing.name} is destroyed. Take it off ${nameOf(target)}'s sheet by hand.`, "hand-pointer");
  }
  /** After a save: what the text says of its result and the item does not hold. */
  async unsaid({ margin, dc, ability, byWords = false, from, success = false }) {
    const due = this.text.stages.filter(
        s =>
          s.kind === "always" ||
          (!success && ((s.kind === "fail" && !(s.less && margin <= -s.less)) || (s.kind === "by" && margin <= -s.by)))
      ),
      // Poisoned for an hour instead of a turn: the worse failure takes the place of the other.
      far = due.filter(s => s.kind === "by").flatMap(s => s.clauses.flatMap(c => c.statuses)),
      milder = (s, c) =>
        s.kind === "fail" && !c.marks && c.statuses.length > 0 && c.statuses.every(x => far.includes(x)),
      clauses = due.flatMap(s => s.clauses.filter(c => !milder(s, c))),
      repeated = due.some(s => s.repeats),
      held = repeated ? clauses.flatMap(c => (c.along ? [] : c.statuses)) : [],
      // A first failure waits for the second one.
      second = this.text.stages.find(s => s.kind === "second"),
      worse = second && due.some(s => s.kind === "fail" && s.repeats) && this.next(second);
    for (const clause of await this.oneOf(
      forgotten(this.item, clauses, from),
      success ? [] : choicesOf(strip(filled(this.item)))
    )) {
      // After a save that was rolled as an activity, the text reader's own rule pushes.
      if (!byWords) clause.marks = clause.marks.filter(([mark, feet]) => mark !== "push" || feet < 0);
      if (!(await this.allows(clause.demand, clause.statuses.join(" and ") || "effect"))) continue;
      const others = held.filter(s => !clause.statuses.includes(s));
      await this.give(clause, { dc, ability, repeated, held: clause.along ? [] : others, worse });
    }
    this.byHand(due.flatMap(s => s.unread));
  }
  /** What the second failure brings: an effect of the item, or only words. */
  next(second) {
    const { item, attack } = this,
      saves = [...(item.system.activities ?? [])].filter(a => a.type === "save"),
      activity = saves[0] ?? attack.activity;
    return worseOf(
      { activity, item },
      second,
      this.text.stages.flatMap(s => s.clauses)
    );
  }
  /** The save after the hit: an activity of its own on the item, or only words. */
  async asks(save) {
    if (hasRules(this.item) || !(await this.allows(save.demand, "saving throw"))) return;
    const { attack, item } = this,
      { flow, target, log } = attack,
      saves = [...(item.system.activities ?? [])].filter(a => a.type === "save");
    const plain = saves.filter(a => !a.target?.template?.type && !a.consumption?.targets?.length),
      activity = saves.find(a => a.id === save.id) ?? (plain.length === 1 ? plain[0] : null);
    const marks = log.journal.length,
      said = log.lines.length;
    // A save that costs something is used by hand.
    const result = activity
      ? await flow.saveAfterHit(activity, target)
      : save.dc && !saves.length
        ? await this.byWords(save)
        : null;
    if (!result) return;
    const { success, margin } = result,
      dc = activity?.save?.dc?.value ?? save.dc;
    const from = [activity ?? attack.activity];
    await this.unsaid({ margin, success, dc, ability: save.ability, byWords: !activity, from });
    if (success) return;
    if (log.journal.length === marks && !log.lines.slice(said).some(l => l.text.startsWith("By hand")))
      log.note(`${nameOf(target)} failed: the text of ${item.name} says what happens.`, "hand-pointer");
  }
  async byWords({ ability, dc, damage }) {
    const { attack, text } = this,
      { flow, target } = attack;
    const result = await flow.savesAgainst(target, ability, dc);
    if (!result) return null;
    const margin = (result.total ?? -Infinity) - dc;
    if (damage && (!result.success || damage.half)) {
      const { formula, type } = damage,
        rule = { do: { damageOther: { formula: result.success ? `floor((${formula}) / 2)` : formula, type } } },
        { item, attack: at } = this;
      const c = { identifier: identifierOf(item), name: item.name, item, actor: at.attacker, rule };
      await perform({ ...c, ctx: context({ self: at.attacker }) }, { target, log: at.log }, ["damageOther"]);
    }
    if (!result.success)
      for (const { effect } of await flow.profiles()) {
        if (isLump(this.item, effect)) continue;
        const statuses = statusesOf(
          effect,
          text.stages.flatMap(s => s.clauses)
        );
        // The hit gave this one already.
        if (clauseFor(text.hit, statuses) || !text.stages.some(s => clauseFor(s.clauses, statuses))) continue;
        const { due, ...time } = afterSave(text.stages, { name: effect.name, statuses }, { success: false, margin });
        if (due) await flow.applyEffect(target, effect, { statuses, dc, ability, ...timing(time) });
      }
    return { success: result.success, margin };
  }
}

const about = (flow, target) => new Hit({ flow, target, attacker: flow.actor, log: flow.log, activity: flow.activity });
/** A save that is an activity of its own: what only its text gives to who fails. */
export async function unsaid(flow, target, { success, margin, dc }) {
  const { activity } = flow;
  if (!tells(flow)) return;
  const ability = activity.save ? savesOf(activity)[0] : undefined;
  await about(flow, target).unsaid({ margin, success, dc, ability, from: [activity] });
}
/** Is this save the one the text of its item speaks of? */
function tells({ item, activity }) {
  const { alone, sole } = textFor(item, activity);
  // With several saves nobody knows which one a sentence belongs to, unless the text says it: Swallow, but not the
  // three Roars of a sphinx.
  const known = alone?.id === activity.id && textOf(item).stages.filter(s => s.kind === "fail").length === 1;
  return (sole || known) && !hasRules(item);
}
/** "If it has 20 Hit Points or fewer, it falls asleep. Otherwise, it takes 18 damage": is it spared the damage? */
export function sleepsInstead(flow, target) {
  const stage = tells(flow) && textFor(flow.item, flow.activity).stages.find(s => s.kind === "fail" && s.either),
    demand = stage && stage.clauses.find(c => c.demand?.maxHp)?.demand;
  return !!demand && !unmet(demand, creature(target));
}
/** "Otherwise, the target takes 10 (3d6) Psychic damage", of a save whose data holds no damage: the Wail of a banshee. */
export async function otherwiseHurt(flow, results) {
  const { item, activity, actor, log } = flow;
  if (activity.damage?.parts?.length || !tells(flow)) return;
  if (!textFor(item, activity).stages.some(s => s.kind === "fail" && s.either)) return;
  const damages = otherwiseDamage(strip(filled(item))),
    c = { identifier: identifierOf(item), name: item.name, item, actor, ctx: context({ self: actor }) },
    hurt = results.filter(r => !r.success && !sleepsInstead(flow, r.target));
  for (const { target } of hurt)
    for (const damageOther of damages)
      await perform({ ...c, rule: { do: { damageOther } } }, { target, log }, ["damageOther"]);
}
/** The second failure, when only the text knows of it. */
export async function secondly({ item, actor, log }, target, { dc, ability }) {
  if (!item) return;
  const activity = [...item.system.activities].find(a => a.type === "save") ?? [...item.system.activities][0],
    attacker = actor ?? item.actor,
    one = new Hit({ flow: { item, actor: attacker, log }, target, attacker, log, activity });
  for (const { clauses, repeats } of one.text.stages.filter(s => s.kind === "second"))
    for (const clause of clauses) {
      const held = clauses.flatMap(c => (c === clause || c.along ? [] : c.statuses));
      await one.give(
        { ...clause, marks: Object.entries(clause.marks ?? {}) },
        { dc, ability, repeated: repeats, held }
      );
    }
}
/** "Its allies within 60 feet can't be Charmed": an order that protects. */
export async function rally(flow) {
  const { item, actor, log } = flow,
    { allies } = textOf(item);
  if (!allies || hasRules(item)) return;
  const { within, statuses, until } = allies,
    c = {
      identifier: identifierOf(item),
      name: item.name,
      item,
      actor,
      rule: { do: {} },
      ctx: context({ self: actor })
    },
    spec = {
      source: "text",
      part: "guard",
      name: `Can't be ${statuses.join(" or ")}`,
      until,
      rules: [during("afflicted", { immune: statuses })]
    };
  for (const ally of alliesOf(actor))
    if (distance(tokenOf(actor), tokenOf(ally)) <= within) await giveEffect(ally, spec, c, log);
}
/** What the text of a use gives to whoever it is aimed at. Null when it asks for more than that. */
function plainText({ item, activity }) {
  const aimed =
    saysWhom(activity)?.count ||
    ["creature", "enemy", "ally", "any", "creatureOrObject", "willing"].includes(activity.target?.affects?.type);
  // With an attack or a save beside it, the text speaks of that one: the Protective Field of a shield that also bashes.
  const beside = [...item.system.activities].some(a => a !== activity && ["attack", "save"].includes(a.type));
  const swallows = item.type === "feat" && activity.activation?.type === "action" && /\bswallows\b/i.test(htmlOf(item));
  if (!(aimed || swallows) || beside || (item.type === "spell" && !isBare(item)) || hasRules(item)) return null;
  const { hit, save, alone, stages } = textOf(item);
  return save || alone || stages.length ? null : hit;
}
/** For applyEffects: an effect that is only a name gives way to what the text says. */
export const saidBetter = flow => effect =>
  (isEmpty(effect) && plainText(flow)?.some(c => c.marks)) || isMended(flow, effect) ? null : {};
/** A vampire in its coffin is Paralyzed until it regains any Hit Points: the healing that ends it does not bring it. */
const isMended = ({ item, activity }, effect) =>
  activity.type === "heal" &&
  statusesOf(effect, []).length > 0 &&
  /\buntil (?:it|the [\w' -]+) regains (?:any|at least 1) hit points?\b/i.test(strip(htmlOf(item)));
/** A use that rolls nothing against its target, but whose text gives it something: "One creature it can see is Blinded". */
export async function plainly(flow) {
  const { item, activity, actor } = flow,
    hit = plainText(flow);
  if (!hit) return;
  for (const { actor: target } of flow.targets) {
    if (target === actor && activity.type !== "heal") continue;
    const one = about(flow, target);
    // What another of its uses gives, a save for one, is not given by this one.
    for (const clause of forgotten(item, hit, [...item.system.activities]))
      if (await one.allows(clause.demand, clause.statuses.join(" and ") || "effect")) await one.give(clause);
  }
}
/** Imports leave some uses as mere text: "Constitution Saving Throw: your spell save DC", "the target regains 2d8". */
export function onlyWords({ type, item }) {
  if (type !== "utility" || !item) return null;
  const { alone, heal } = textOf(item);
  if (!(alone || heal) || [...item.system.activities].some(a => a.type !== "utility") || hasRules(item)) return null;
  return { alone, heal };
}
/** The save DC of whoever summoned it, for "your spell save DC". */
function summonerDC(actor) {
  const origin = actor.flags?.dnd5e?.summon?.origin;
  const caster = (origin ? actorOf(origin) : null) ?? game.user.character;
  return caster?.system.attributes?.spell?.dc ?? actor.system.attributes?.spell?.dc ?? null;
}
/** "Your spell save DC", of a creature that nobody summoned: the DC is only its own, and the card says so. */
export function doubtDC({ actor, item, log }, dc) {
  if (actor?.type !== "npc" || item?.type === "spell" || actor.flags?.dnd5e?.summon?.origin) return;
  if (!/\byour spell save DC\b/i.test(htmlOf(item).replace(/<[^>]+>/g, ""))) return;
  log.note(
    `DC ${dc} is ${nameOf(actor)}'s own: no spell summoned it. By the rules it is the DC of whoever casts the spell.`,
    "triangle-exclamation"
  );
}
/** Carry out such a use. False when there is nothing of the kind. */
export async function byText(flow) {
  const words = onlyWords(flow.activity);
  if (!words) return false;
  const { log, item, actor } = flow,
    { alone, heal } = words,
    dc = alone && (alone.dc ?? summonerDC(actor));
  if (dc && dc === actor.system.attributes?.spell?.dc) doubtDC(flow, dc);
  if (alone && !dc) log.note(`${item.name}: the DC is not on the sheet. Ask for the save by hand.`, "hand-pointer");
  for (const { actor: target } of flow.targets) {
    if (dc) await about(flow, target).asks({ ...alone, dc });
    if (!heal) continue;
    const rule = { do: { healOther: heal } },
      c = { identifier: identifierOf(item), name: item.name, item, actor, rule, ctx: context({ self: actor }) };
    await perform(c, { target, log }, ["healOther"]);
  }
  return true;
}

/**
 * Which effects of a save a creature gets, and for how long. For flow.applyEffects.
 * A first failure remembers what the second one brings: turns.mjs reads it when the save is repeated.
 */
export function savedHow(flow, effects, result) {
  const { stages } = textFor(flow.item, flow.activity),
    all = stages.flatMap(s => s.clauses),
    own = effects.filter(e => !isLump(flow.item, e)),
    judged = effect => afterSave(stages, { name: effect.name, statuses: statusesOf(effect, all) }, result);
  // Somebody used the second save by hand.
  const onlySecond = own.length > 0 && own.every(e => judged(e).second);
  if (!all.length || onlySecond) return () => ({});
  const second = stages.find(s => s.kind === "second"),
    again = stages.some(s => s.kind === "fail" && s.repeats),
    // What the text says better than an effect that is only a name.
    marks =
      !result.success && tells(flow)
        ? stages.filter(s => s.kind === "fail").flatMap(s => s.clauses.flatMap(c => Object.keys(c.marks ?? {})))
        : [];
  return async effect => {
    if (!own.includes(effect)) return null;
    const { due, ...time } = judged(effect),
      statuses = statusesOf(effect, all);
    if (!due) return null;
    // What has no end of its own stays: the jaws of a hunting trap.
    const brief = effect.duration?.value || effect.duration?.expiry;
    if (brief && marks.some(m => !AT_ONCE.includes(m)) && !statuses.length && isIdle(effect, marks)) return null;
    const demand = !result.success && clauseFor(all, statuses)?.demand;
    if (demand && result.target && !(await about(flow, result.target).allows(demand, effect.name))) return null;
    // "Its Speed is halved until the end of its next turn": the text knows how long.
    const slower =
      !result.success &&
      !statuses.length &&
      changesOf(effect).some(c => /movement/.test(c.key ?? "")) &&
      stages
        .filter(s => s.kind === "fail")
        .flatMap(s => s.clauses)
        .find(c => SPEEDS.some(s => c.marks && s in c.marks));
    // Petrified at once, because it failed by 5: that one waits for no second save.
    const milder = stages.filter(s => s.kind === "fail").flatMap(s => s.clauses),
      first = !result.success && second && again && clauseFor(milder, statuses),
      escape = clauseFor(all, statuses)?.escape;
    return {
      statuses,
      ...(escape ? { dc: escape, escape } : {}),
      ...timing(slower || time),
      ...(first ? { worse: worseOf(flow, second, all) } : {})
    };
  };
}
/** The second failure itself. What the text gives no end to does not end by itself. */
export function secondHow(item, effect) {
  const { stages } = textOf(item),
    all = stages.flatMap(s => s.clauses),
    statuses = statusesOf(effect, all),
    second =
      clauseFor(
        stages.filter(s => s.kind === "second").flatMap(s => s.clauses),
        statuses
      ) ?? {};
  const endless = !second.until && !second.seconds && effect.duration?.units === "turns";
  return { statuses, ...timing(second), endless };
}
/** The effect of the second failure: in the same activity, or in the item's second save. */
function worseOf({ activity, item }, second, all) {
  const wanted = second.clauses.flatMap(c => c.statuses);
  for (const a of [activity, ...[...item.system.activities].filter(a => a.type === "save" && a.id !== activity.id)])
    for (const { _id } of a.effects ?? []) {
      const effect = item.effects.get(_id);
      if (effect && !isLump(item, effect) && statusesOf(effect, all).some(s => wanted.includes(s)))
        return { activity: a.uuid, effect: _id };
    }
  return { words: true };
}
