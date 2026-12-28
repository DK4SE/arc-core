/**
 * Rules: { when, holder?, if?, do, limit?, cost?, spend?, ask?, radius?, foes?, around?, label?, group? }
 *
 *   when    the moment (MOMENTS)
 *   holder  who carries the rule: "item"   the actor has the item on its sheet (default)
 *                                 "effect" the actor bears an effect that came from the item; self = bearer
 *                                 "concentration" the actor is concentrating on the spell
 *                                 "mark"   the other creature bears an effect the holder put there
 *                                 "use"    the item is the one being used right now
 *                                 "aura"   the rule helps allies within `radius` feet of the holder
 *                                 "zone"   the area the item placed; self = the creature in the area, other = the caster
 *                                 "mastery" the weapon being used has this mastery
 *                                 "everyone" every creature, always (conditions, range, legality)
 *   group   of several choices with the same group, only one can be taken at a time
 *   foes    an aura that burdens enemies instead of helping allies
 *   steady  an aura that does not stop while its holder is Incapacitated
 *   around  "other": an aura measured from its holder to the creature being attacked
 *   ask     the rules of the game leave a choice (it spends something), so its owner decides
 *   priority, after, before, conflicts, requires   in which order, and with whom: engine/agenda.mjs
 */
import { check, failures, unknownConditions } from "./conditions.mjs";
import { AGENDA_KEYS, circle, compatible, inOrder } from "./agenda.mjs";
import { CUSTOM, isRead, misfit } from "./words.mjs";

export const MOMENTS = {
  beforeUse: "is about to use something",
  used: "finished using something",
  casting: "is casting a spell, before anything is rolled",
  aiming: "is choosing how to make an attack",
  facing: "is about to be attacked, and may do something about it",
  bracing: "is about to make a saving throw or an ability check",
  targeted: "picks a creature for a save",
  cast: "a creature casts a spell nearby",
  attack: "about to make an attack roll",
  attacked: "about to be attacked",
  hit: "hits with an attack",
  miss: "misses with an attack",
  hitBy: "is hit by an attack",
  missedBy: "is missed by an attack",
  allyHitBy: "an ally is hit by an attack",
  damage: "rolls damage",
  damageRolled: "has rolled damage, before it is applied",
  hurting: "is about to take damage",
  healing: "is about to regain Hit Points",
  afflicted: "is about to gain a condition",
  opportunity: "could make an Opportunity Attack",
  damagedBy: "has taken damage",
  save: "about to roll a saving throw",
  saveFailed: "a target failed the save",
  saveMade: "a target made the save",
  selfSaveFailed: "failed a saving throw",
  allySaveFailed: "an ally failed a saving throw",
  turnStart: "starts its turn",
  turnEnd: "ends its turn",
  kill: "reduces a creature to 0 HP",
  dropNearby: "another creature reduces someone to 0 HP",
  selfSaveMade: "made a saving throw",
  checkFailed: "failed an ability check",
  breaking: "a creature it damaged is about to save to keep Concentration",
  dropped: "drops to 0 HP",
  died: "has died",
  initiative: "combat starts",
  allyDropped: "an ally drops to 0 HP",
  allyMissed: "an ally misses with an attack",
  attackNearby: "another creature has made an attack",
  saveNearby: "another creature made its save",
  targetedBy: "is the target of a spell that asks for a save",
  aimedAt: "is the target of a spell that cannot miss",
  unable: "can take no actions any more",
  deflected: "has reduced an attack's damage to 0",
  effects: "is choosing which effects to apply",
  choosing: "is picking options of one group",
  paying: "is about to pay for something",
  measuring: "is working out how far something reaches",
  concentration: "is about to save to keep Concentration",
  otherTurnStart: "another creature starts its turn",
  otherTurnEnd: "another creature ends its turn",
  ended: "its effect has just ended",
  approached: "an enemy moves into its reach",
  reached: "a spell or attack is about to affect it",
  falling: "falls and is about to land",
  allyFalling: "an ally falls and is about to land",
  aloft: "has nothing to stand on",
  rested: "finishes a Long Rest",
  shortRested: "finishes a Short Rest",
  zoneInside: "is inside the area",
  zoneEnter: "enters the area",
  zoneArrives: "has the area move into its space",
  zoneTurnStart: "starts its turn in the area",
  zoneTurnEnd: "ends its turn in the area",
  zoneCasterTurnEnd: "is in the area when the caster's turn ends",
  zoneMove: "moves inside the area"
};
export const HOLDERS = ["item", "effect", "concentration", "mark", "use", "aura", "zone", "mastery", "everyone"];
/** How often: once per turn, per own turn, per target and turn, per round, per combat, or per action. */
export const LIMITS = ["turn", "ownTurn", "target", "round", "combat", "action"];
export const ACTIONS = {
  advantage: "boolean",
  disadvantage: "boolean",
  bonus: "formula",
  criticalHit: "boolean",
  addDamage: "damage",
  maximizeDamage: "boolean",
  rollTwice: "boolean",
  turnToHit: "boolean",
  counter: "boolean",
  cancel: "boolean",
  spare: "formula",
  minimumDie: "number",
  halfDamage: "boolean",
  projectiles: "formula",
  areaOnly: "boolean",
  noDamage: "boolean",
  rays: "object",
  loseConcentration: "boolean",
  ac: "formula",
  ignoreCover: "boolean",
  halveDamage: "boolean",
  reduceDamage: "formula",
  resist: "list",
  turnToMiss: "boolean",
  reroll: "object",
  autoFail: "boolean",
  autoSucceed: "boolean",
  evasion: "boolean",
  avoids: "boolean",
  unharmed: "boolean",
  refund: "boolean",
  mastery: "text",
  addInitiative: "formula",
  inspireOther: "boolean",
  criticalFrom: "number",
  effect: "object",
  itemEffects: "boolean",
  status: "list",
  endStatus: "list",
  endEffect: "boolean",
  endMine: "text",
  consume: "boolean",
  repeatSave: "object",
  save: "object",
  push: "number",
  pull: "number",
  damageOther: "damage",
  damageSelf: "damage",
  heal: "formula",
  tempHp: "formula",
  setHp: "formula",
  regain: "object",
  cure: "list",
  noAdvantage: "boolean",
  leech: "number",
  finish: "number",
  images: "number",
  ward: "text",
  damageOrigin: "boolean",
  forbid: "text",
  mark: "text",
  use: "object",
  replay: "object",
  damagePer5ft: "damage",
  spendDice: "number",
  strike: "object",
  splash: "object",
  burst: "object",
  forgoAdvantage: "boolean",
  heighten: "boolean",
  subtle: "boolean",
  rerollDice: "formula",
  dieSize: "number",
  ignoreResistance: "list",
  absorb: "boolean",
  drink: "list",
  linger: "boolean",
  noCritical: "boolean",
  exhaust: "number",
  noHealing: "boolean",
  closes: "boolean",
  loseHp: "formula",
  immune: "statuses",
  endUnless: "text",
  refresh: "text",
  inspire: "boolean",
  dash: "boolean",
  teleport: "number",
  stride: "object",
  pick: "object",
  healOther: "formula",
  tempHpOther: "formula",
  cureAll: "statuses",
  replaceDamage: "damage",
  retype: "object",
  lessen: "formula",
  worsen: "damage",
  rerollOnes: "boolean",
  slay: "boolean",
  saveOrMiss: "text",
  saveOrDouble: "object",
  projectWard: "boolean",
  minD20: "number",
  minTotal: "formula",
  setDie: "boolean",
  storeDice: "formula",
  burden: "boolean",
  extend: "boolean",
  moreTargets: "number",
  oneEffect: "boolean",
  allEffects: "boolean",
  effectNamed: "text",
  pickMore: "object",
  waive: "object",
  chance: "object",
  behaves: "object",
  commandStrike: "object",
  count: "text",
  useCharge: "number",
  regainSlot: "text",
  recoverSlots: "formula",
  justOne: "boolean",
  crossPlanes: "boolean",
  shapeShift: "boolean",
  conjure: "object",
  halves: "boolean",
  damageHeld: "boolean",
  detach: "boolean",
  noRest: "boolean",
  lowerMaximum: "text",
  endEnchantment: "text",
  dispel: "boolean",
  check: "object",
  escape: "list",
  lift: "number",
  share: "text",
  farther: "formula",
  distant: "boolean",
  decoy: "object",
  discern: "boolean",
  swapInitiative: "boolean",
  note: "text"
};

const KEYS = ["when", "holder", "if", "do", "limit", "cost", "spend", "ask"].concat([
  "radius",
  "foes",
  "around",
  "steady",
  "label",
  "self",
  "group",
  ...AGENDA_KEYS
]);
/** Words that hold a rule's worth of words of their own. */
const actsOf = act => [
  act ?? {},
  ...["check", "chance"].flatMap(word => (act?.[word]?.do ? actsOf(act[word].do) : []))
];
const isWord = word => word in ACTIONS || CUSTOM.has(word);
/** What a rule says at a moment where nobody listens. */
export const unheard = rule => Object.keys(rule.do ?? {}).filter(word => isWord(word) && !isRead(rule.when, word));
/** Problems in a rule, as readable strings. An invalid rule is never run. */
export function problems(rule) {
  const out = [];
  if (!rule || typeof rule !== "object") return ["not a rule"];
  if (!(rule.when in MOMENTS)) out.push(`unknown moment "${rule.when}"`);
  if (!HOLDERS.includes(rule.holder ?? "item")) out.push(`unknown holder "${rule.holder}"`);
  if (rule.limit && !LIMITS.includes(rule.limit)) out.push(`unknown limit "${rule.limit}"`);
  if (rule.cost && !["reaction", "bonus"].includes(rule.cost)) out.push(`unknown cost "${rule.cost}"`);
  if (rule.holder === "aura" && !rule.radius) out.push("an aura needs a radius");
  if (rule.when?.startsWith?.("zone") !== (rule.holder === "zone"))
    out.push("zone moments and the zone holder go together");
  if (rule.cost === "reaction" && !rule.ask) out.push("a reaction must ask");
  out.push(...unknownConditions(rule.if).map(k => `unknown condition "${k}"`));
  const acts = Object.keys(rule.do ?? {});
  if (!acts.length) out.push("does nothing");
  for (const act of actsOf(rule.do))
    for (const [word, value] of Object.entries(act)) {
      const wrong = isWord(word) && misfit(ACTIONS[word] ?? CUSTOM.get(word).type, value);
      if (!isWord(word)) out.push(`unknown action "${word}"`);
      else if (wrong) out.push(`"${word}" ${wrong}`);
    }
  if (rule.when in MOMENTS && acts.length && unheard(rule).length === acts.length)
    out.push(`nothing in it is read at the moment "${rule.when}"`);
  if (rule.priority !== undefined && !Number.isFinite(rule.priority)) out.push('"priority" needs a number');
  for (const k of Object.keys(rule)) {
    if (!KEYS.includes(k)) out.push(`unknown key "${k}"`);
  }
  return out;
}

/** The registry: item identifier → rules. */
export class RuleBook {
  #rules = new Map();
  #everyone = [];
  #actions = new Map();
  /** What this world switched off: identifiers, and "action:" plus the id of an action. */
  off = new Set();
  /** Rules that hold for every creature. */
  get everyone() {
    return this.#everyone.filter(([identifier]) => !this.off.has(identifier)).map(([, rule]) => rule);
  }
  /** Actions that need no item: id → { label, icon, on, rule, refuse }. */
  get actions() {
    return new Map([...this.#actions].filter(([id]) => !this.off.has(`action:${id}`)));
  }
  /** Compendium items that stand for an identifier: uuid → { identifier, source }. */
  sources = new Map();
  /** Where a rule stands in the books: identifier → "PHB 2024, p. 316". */
  #pages = new Map();
  /**
   * @param {object} table  identifier → rule, or a list of them
   * @param {string} source  who brings them
   * @param {object} from   compendium uuid → identifier, for items whose own identifier says nothing
   * @returns {string[]}    what was wrong. A rule with a problem is left out, the others stay
   */
  register(table = {}, source = "module", from = {}) {
    const wrong = [];
    for (const [uuid, identifier] of Object.entries(from ?? {})) this.sources.set(uuid, { identifier, source });
    for (const [identifier, rules] of Object.entries(table)) {
      for (const rule of [rules].flat()) {
        const bad = problems(rule),
          tell = text => {
            wrong.push(`${identifier}: ${text}`);
            console.warn(`arc-core | ${wrong.at(-1)}`);
          };
        const round = bad.length ? null : this.#circleWith(identifier, rule);
        if (round) bad.push(`goes in a circle: ${round.join(" > ")}`);
        if (bad.length) {
          tell(bad.join("; "));
          continue;
        }
        const lost = unheard(rule);
        if (lost.length)
          tell(`"${lost.join('", "')}" is not read at the moment "${rule.when}": that part does nothing`);
        if (!this.#rules.has(identifier)) this.#rules.set(identifier, []);
        const entry = Object.freeze({ ...rule, source });
        this.#rules.get(identifier).push(entry);
        if (rule.holder === "everyone") this.#everyone.push([identifier, entry]);
      }
    }
    return wrong;
  }
  /** Would this rule close a circle of "after" and "before"? */
  #circleWith(identifier, rule) {
    if (rule.after === undefined && rule.before === undefined) return null;
    const pairs = [...this.#rules].flatMap(([id, rules]) => rules.filter(r => r.when === rule.when).map(r => [id, r]));
    return circle([...pairs, [identifier, rule]]);
  }
  registerActions(table, source = "module") {
    const wrong = [];
    for (const [id, action] of Object.entries(table)) {
      const bad = problems(action.rule);
      if (bad.length) {
        wrong.push(`action ${id}: ${bad.join("; ")}`);
        console.warn(`arc-core | ${wrong.at(-1)}`);
      } else this.#actions.set(id, Object.freeze({ on: "self", icon: "bolt", ...action, source }));
    }
    return wrong;
  }
  /** `pages`: book → "identifier:page identifier:page …". */
  registerPages(pages) {
    for (const [book, list] of Object.entries(pages))
      for (const [identifier, page] of list.split(/\s+/).map(entry => entry.split(":")))
        this.#pages.set(identifier, `${book} 2024, p. ${page}`);
  }
  /** Where this rule can be read, or null: a house rule, or one of another module. */
  pageOf(identifier) {
    return this.#pages.get(identifier) ?? null;
  }
  /** "Shield (PHB 2024, p. 316)" */
  cite(name, identifier) {
    const page = this.pageOf(identifier);
    return page ? `${name} (${page})` : name;
  }
  /** Take back everything one source brought. */
  unregister(source) {
    for (const [identifier, rules] of this.#rules) {
      const kept = rules.filter(rule => rule.source !== source);
      if (kept.length) this.#rules.set(identifier, kept);
      else this.#rules.delete(identifier);
    }
    this.#everyone = this.#everyone.filter(([, rule]) => rule.source !== source);
    for (const [id, action] of this.#actions) if (action.source === source) this.#actions.delete(id);
    for (const [uuid, from] of this.sources) if (from.source === source) this.sources.delete(uuid);
  }
  /** Something switched off is still in the book, but has no rules. */
  get(identifier) {
    return this.off.has(identifier) ? [] : (this.#rules.get(identifier) ?? []);
  }
  /** Everything there is to switch: [{ id, rules, action? }]. Also what is off. */
  get entries() {
    return [
      ...[...this.#rules].map(([id, rules]) => ({ id, rules })),
      ...[...this.#actions].map(([id, action]) => ({ id: `action:${id}`, rules: [action.rule], action }))
    ];
  }
  has(identifier) {
    return this.#rules.has(identifier);
  }
  get identifiers() {
    return [...this.#rules.keys()];
  }
}

/**
 * Rules that apply at this moment, out of candidates [{ identifier, name, rule, ctx, … }].
 * `used(key)` says whether a limited rule was already spent.
 * `dropped(c, when, code, detail)` hears of every rule of this moment that is left out, and why.
 */
export function applicable(candidates, when, used = () => false, dropped = null) {
  const found = candidates.filter(c => {
    if (c.rule.when !== when) return false;
    const reason = whyNot(c, used);
    if (reason) dropped?.(c, when, ...reason);
    return !reason;
  });
  return compatible(inOrder(found), (c, code, detail) => dropped?.(c, when, code, detail));
}
function whyNot({ identifier, rule, ctx }, used) {
  if (used(limitKey(identifier, rule, ctx))) return ["LIMIT_USED"];
  if (rule.limit === "ownTurn" && !ctx.combat?.ownTurn && ctx.combat?.active) return ["NOT_OWN_TURN"];
  if (check(rule.if, ctx)) return null;
  return ["CONDITION", failures(rule.if, ctx).map(inBrief).join(", ")];
}
const inBrief = ({ key, value }) => `${key}: ${JSON.stringify(value)}`.slice(0, 120);

/** "round_" and "combat_" in front say how long authority.mjs has to remember it. */
export function limitKey(identifier, rule, ctx) {
  const { limit, when } = rule;
  if (!limit) return null;
  const span = ["round", "combat"].includes(limit) ? `${limit}_` : "";
  return `${span}${identifier}:${when}${limit === "target" ? `:${ctx.other?.uuid}` : ""}`;
}
