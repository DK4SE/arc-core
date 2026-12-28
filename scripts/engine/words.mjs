/**
 * Every word a rule can say in `do`: who carries it out, and at which moments somebody reads it.
 * A word nobody reads at its moment would do nothing for ever, so the rule book says so when the rule comes in.
 */

/** Words that perform.mjs carries out by itself, sorted by what they change. */
const CARRIED = {
  movement: "push pull lift dash teleport stride crossPlanes",
  condition: "status endStatus cure cureAll escape detach noRest exhaust loseConcentration",
  effect: "effect shapeShift endEffect endMine consume endUnless dispel useCharge repeatSave",
  save: "save burst",
  damage: "damageOther damageSelf damageOrigin damageHeld lowerMaximum endEnchantment loseHp finish splash",
  healing: "heal healOther tempHp tempHpOther",
  resource:
    "regain regainSlot recoverSlots refresh storeDice count mark inspire inspireOther addInitiative swapInitiative conjure",
  action: "use strike commandStrike",
  check: "check chance behaves",
  message: "note discern"
};
/** Words about a roll, a price or a question: read where that is decided. */
const ROLLED = {
  roll: `advantage disadvantage noAdvantage bonus criticalHit noCritical criticalFrom minD20 minTotal setDie reroll
    autoFail autoSucceed turnToHit turnToMiss ignoreCover ac decoy refund forgoAdvantage heighten burden evasion avoids unharmed ward
    saveOrMiss images counter cancel spare`,
  damage: `addDamage maximizeDamage rollTwice minimumDie dieSize rerollDice rerollOnes spendDice replaceDamage retype
    slay saveOrDouble ignoreResistance halfDamage halveDamage reduceDamage resist lessen worsen halves absorb drink leech share
    damagePer5ft projectWard`,
  healing: "noHealing closes setHp linger",
  effect: "immune effectNamed oneEffect allEffects extend itemEffects",
  action: "projectiles areaOnly noDamage rays moreTargets replay forbid subtle mastery farther distant",
  resource: "pickMore waive justOne",
  target: "pick"
};
const list = text => text.trim().split(/\s+/);
const EXECUTORS = new Map(
  [CARRIED, ROLLED].flatMap(table => Object.entries(table).flatMap(([who, words]) => list(words).map(w => [w, who])))
);
/** Which executor a word belongs to: "movement", "condition", "damage"… */
export const executorOf = word => EXECUTORS.get(word) ?? null;

const ALL = Object.values(CARRIED).flatMap(list).concat("pick");
const THOUGHTS =
  list(`use ac decoy reroll bonus turnToHit turnToMiss saveOrMiss projectWard images halveDamage reduceDamage
  halfDamage`);
const DAMAGE =
  list(`addDamage maximizeDamage rollTwice minimumDie dieSize rerollOnes spendDice replaceDamage retype slay
  ignoreResistance share`);
const ATTACK = list("advantage disadvantage noAdvantage bonus criticalHit noCritical minD20 ignoreCover consume ward");
const REACT = list(
  "effect status save damageOther tempHpOther mark consume useCharge teleport stride burst note strike"
);
const AGAIN = list("autoSucceed bonus reroll consume refund");
const D20 = list("advantage disadvantage bonus autoSucceed minD20 consume");
const RISE = list("setHp save endEffect linger note");
const LAND = list("autoSucceed reduceDamage consume");

/** What is read at each moment. A moment that is not here reads every word that is carried out. */
const READ = {
  attack: ATTACK,
  attacked: ATTACK,
  aiming: [...ALL, ...DAMAGE, ...list("advantage forgoAdvantage setDie leech saveOrDouble mastery")],
  facing: ["disadvantage"],
  bracing: ["advantage"],
  hit: [...ALL, ...DAMAGE, ...list("leech saveOrDouble mastery")],
  miss: [...THOUGHTS, ...list("consume effect damageOther burst mark note refund")],
  hitBy: [...THOUGHTS, ...REACT],
  allyHitBy: [...THOUGHTS, ...REACT],
  allyMissed: THOUGHTS,
  casting: [...DAMAGE, ...list("refresh damageSelf count note spare heighten subtle burden extend moreTargets setDie")],
  damage: DAMAGE,
  damageRolled: ["rerollDice", "strike"],
  used: [...ALL, "projectiles", "areaOnly", "noDamage", "rays", "justOne"],
  cast: ["counter", "cancel"],
  // minD20: only for death saving throws.
  save: [...D20, ...list("autoFail evasion avoids unharmed minTotal criticalFrom minD20")],
  selfSaveFailed: AGAIN,
  allySaveFailed: AGAIN,
  checkFailed: AGAIN,
  selfSaveMade: ["unharmed"],
  saveFailed: [...ALL, "halfDamage"],
  saveMade: [...ALL, "halfDamage"],
  concentration: D20,
  breaking: D20,
  targeted: list("advantage disadvantage autoFail spare"),
  targetedBy: ["saveOrMiss"],
  aimedAt: ["turnToMiss", "use"],
  reached: ["turnToMiss"],
  effects: ["effectNamed", "oneEffect", "allEffects"],
  choosing: ["pickMore"],
  paying: ["waive"],
  measuring: ["farther", "distant"],
  beforeUse: ["forbid"],
  opportunity: ["forbid"],
  aloft: ["forbid"],
  hurting: list("resist worsen lessen halves absorb drink consume"),
  healing: ["noHealing", "bonus", "closes"],
  afflicted: ["immune"],
  dropped: RISE,
  allyDropped: RISE,
  falling: LAND,
  allyFalling: LAND,
  zoneInside: ["effect"],
  zoneMove: ["damagePer5ft"],
  zoneEnter: ["replay"],
  zoneArrives: ["replay"],
  zoneTurnStart: ["replay"],
  zoneTurnEnd: ["replay"],
  zoneCasterTurnEnd: ["replay"]
};
/** Does anybody read `word` at this moment? */
export const isRead = (moment, word) => (READ[moment] ?? ALL).includes(word);

/** Words other modules added: word → { type, run }. */
export const CUSTOM = new Map();
/** A new word of another module, "my-module.word". It can never take the place of one of ours. */
export function addWord(word, { type = "object", executor = "message", run } = {}) {
  if (!/^[\w-]+\.[\w-]+$/.test(word)) throw new Error('A new word needs the name of its module: "my-module.word".');
  if (CUSTOM.has(word)) throw new Error(`"${word}" is already there.`);
  if (typeof run !== "function") throw new Error("A word needs a function to run.");
  if (!Object.hasOwn(FITS, type)) throw new Error(`Unknown type "${type}".`);
  CUSTOM.set(word, { type, run });
  EXECUTORS.set(word, executor);
  ALL.push(word);
  READ.hit.push(word);
  READ.aiming.push(word);
  READ.used.push(word);
  READ.saveFailed.push(word);
  READ.saveMade.push(word);
}
/** Take back the words of one module. */
export function removeWords(source) {
  for (const word of [...CUSTOM.keys()].filter(w => w.startsWith(`${source}.`))) {
    CUSTOM.delete(word);
    EXECUTORS.delete(word);
    for (const words of [ALL, ...Object.values(READ)]) {
      const at = words.indexOf(word);
      if (at >= 0) words.splice(at, 1);
    }
  }
}

const isText = v => typeof v === "string" && v.trim() !== "",
  isObject = v => !!v && typeof v === "object" && !Array.isArray(v),
  isFormula = v => isText(v) || Number.isFinite(v),
  each = test => v => [v].flat().length > 0 && [v].flat().every(test);
const FITS = {
  boolean: v => typeof v === "boolean",
  number: v => typeof v === "number" && Number.isFinite(v),
  text: isText,
  formula: isFormula,
  list: each(isText),
  statuses: each(isText),
  damage: each(v => isObject(v) && isFormula(v.formula) && isText(v.type)),
  object: isObject
};
const WANTED = {
  boolean: "true or false",
  number: "a number",
  text: "a text",
  formula: "a formula",
  list: "a name or a list of names",
  statuses: "a condition or a list of them",
  damage: "{ formula, type }, or a list of these",
  object: "an object"
};
/** What is wrong with the value of a word, or null. */
export const misfit = (type, value) => (FITS[type]?.(value) === false ? `needs ${WANTED[type]}` : null);
