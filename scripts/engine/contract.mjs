/**
 * The public way to bring rules: { trigger, conditions, actions, … } with names that do not depend on how the engine works
 * inside. Here they become the engine's own blocks. Nothing is guessed: what has no counterpart is refused, with the reason.
 */
import { HOLDERS, LIMITS, MOMENTS, problems } from "./rules.mjs";
import { AGENDA_KEYS } from "./agenda.mjs";
import { CUSTOM } from "./words.mjs";

/** Changes when something that worked would stop working (first number) or something is added (second). */
export const API_VERSION = "1.0.0";

/** Typed phases → the engine's moments. `also`: a condition the phase brings with it. */
export const TRIGGERS = {
  "action.prepare": { when: "casting" },
  "action.validate": { when: "beforeUse" },
  "roll.before": { when: "attack" },
  "reaction.beforeRoll": { when: "attacked" },
  "attack.hit": { when: "hit" },
  "attack.critical": { when: "hit", also: { critical: true } },
  "attack.miss": { when: "miss" },
  "damage.modify": { when: "damage" },
  "damage.apply": { when: "hurting" },
  "damage.after": { when: "damagedBy" },
  "save.before": { when: "save" },
  "save.success": { when: "saveMade" },
  "save.failure": { when: "saveFailed" },
  "effect.apply": { when: "afflicted" },
  "turn.start": { when: "turnStart" },
  "turn.end": { when: "turnEnd" },
  "action.cleanup": { when: "used" }
};
/** Phases with no moment of the rules in them. A listener can still come in there. */
const ONLY_STAGES = { "roll.resolve": "roll", "movement.apply": "move" };

const list = v => [v ?? []].flat();
const time = ({ seconds, until }) => ({ ...(seconds ? { seconds } : {}), ...(until ? { until } : {}) });
const given = object => Object.fromEntries(Object.entries(object).filter(([, v]) => v !== undefined));
/** Typed actions → words. Each gets the action without its type. */
export const ACTION_TYPES = {
  "condition.apply": ({ condition, seconds, until, name }) =>
    seconds || until || name
      ? { effect: given({ name, status: list(condition), ...time({ seconds, until }) }) }
      : { status: list(condition) },
  "condition.remove": ({ condition, to }) => ({ [to === "self" ? "endStatus" : "cure"]: list(condition) }),
  "effect.apply": ({ condition, ...effect }) => ({
    effect: { ...effect, ...(condition ? { status: list(condition) } : {}) }
  }),
  "effect.end": () => ({ endEffect: true }),
  "damage.add": ({ formula, damageType }) => ({ addDamage: { formula, type: damageType ?? "weapon" } }),
  "damage.deal": ({ formula, damageType, to }) => ({
    [to === "self" ? "damageSelf" : "damageOther"]: { formula, type: damageType }
  }),
  "damage.reduce": ({ formula }) => ({ reduceDamage: formula }),
  "healing.apply": ({ formula, to }) => ({ [to === "self" ? "heal" : "healOther"]: formula }),
  "healing.temporary": ({ formula, to }) => ({ [to === "self" ? "tempHp" : "tempHpOther"]: formula }),
  "movement.push": ({ feet }) => ({ push: feet }),
  "movement.pull": ({ feet }) => ({ pull: feet }),
  "save.request": ({ condition, ...save }) => ({
    save: { ...save, ...(condition ? { status: list(condition) } : {}) }
  }),
  "roll.bonus": ({ formula }) => ({ bonus: formula }),
  "roll.advantage": () => ({ advantage: true }),
  "roll.disadvantage": () => ({ disadvantage: true }),
  "resource.regain": ({ item, amount }) => ({ regain: given({ item, by: amount }) }),
  "message.note": ({ text }) => ({ note: text })
};
const KNOWN = [
  "trigger",
  "holder",
  "conditions",
  "actions",
  "oncePer",
  "cost",
  "spend",
  "ask",
  "label",
  "radius"
].concat(["foes", "group", "source", "metadata", "id"], AGENDA_KEYS);

/** One definition as a rule of the engine: { rule, wrong }. `rule` is null when something is wrong. */
export function translate(definition) {
  const wrong = [],
    fail = text => ({ rule: null, wrong: [...wrong, text] });
  if (!definition || typeof definition !== "object") return fail("not a definition");
  // The engine's own form is welcome too.
  if (definition.when) {
    const bad = problems(definition);
    return { rule: bad.length ? null : definition, wrong: bad };
  }
  const { trigger, conditions, actions, oncePer } = definition,
    place = Object.hasOwn(TRIGGERS, trigger) ? TRIGGERS[trigger] : trigger in MOMENTS ? { when: trigger } : null;
  if (!place)
    return fail(
      Object.hasOwn(ONLY_STAGES, trigger)
        ? `"${trigger}" has no rules: use onStage("${ONLY_STAGES[trigger]}", …)`
        : `unknown trigger "${trigger}"`
    );
  for (const key of Object.keys(definition)) if (!KNOWN.includes(key)) wrong.push(`unknown key "${key}"`);
  if (oncePer && !LIMITS.includes(oncePer)) wrong.push(`unknown oncePer "${oncePer}"`);
  const act = {};
  for (const { type, ...about } of list(actions)) {
    const words = Object.hasOwn(ACTION_TYPES, type)
      ? ACTION_TYPES[type](about)
      : CUSTOM.has(type)
        ? { [type]: about.value }
        : null;
    if (!words) wrong.push(`unknown action type "${type}"`);
    for (const [word, value] of Object.entries(words ?? {})) {
      const mergeable = ["addDamage", "damageOther", "damageSelf", "status", "cure", "endStatus"].includes(word);
      if (!(word in act)) act[word] = value;
      else if (mergeable) act[word] = [act[word], value].flat();
      else wrong.push(`"${type}" twice in one rule: write two rules`);
    }
  }
  const all = [...list(conditions), ...(place.also ? [place.also] : [])],
    { holder, cost, spend, ask, label, radius, foes, group } = definition;
  const rule = given({
    when: place.when,
    holder,
    if: all.length > 1 ? { all } : all[0],
    do: act,
    limit: oncePer,
    cost,
    spend,
    ask,
    label,
    radius,
    foes,
    group,
    ...Object.fromEntries(AGENDA_KEYS.map(key => [key, definition[key]]))
  });
  wrong.push(...problems(rule));
  return { rule: wrong.length ? null : rule, wrong };
}
/** A whole table: { rules: identifier → [rule], wrong: ["identifier: what"] }. */
export function translateAll(table) {
  const rules = {},
    wrong = [];
  for (const [id, definitions] of Object.entries(table ?? {}))
    for (const definition of [definitions].flat()) {
      const one = translate(definition);
      if (one.rule) (rules[id] ??= []).push(one.rule);
      wrong.push(...one.wrong.map(text => `${id}: ${text}`));
    }
  return { rules, wrong };
}
/** What this version understands. */
export const vocabulary = () => ({
  triggers: Object.keys(TRIGGERS),
  actionTypes: [...Object.keys(ACTION_TYPES), ...CUSTOM.keys()],
  holders: [...HOLDERS],
  oncePer: [...LIMITS]
});
