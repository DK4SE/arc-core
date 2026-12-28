/** Formulas in rules: fill in the @values, tidy them up, roll them. `c` is always a candidate rule (see facts.mjs). */
import { ID } from "../shared.mjs";
import { check } from "../engine/conditions.mjs";
import { rollData, evaluate } from "./facts.mjs";

/** One thing or a list of things, as a list. */
export const parts = value => [value].flat().filter(Boolean);

/**
 * Values for a rule's formulas. Beyond the sheet's own: @damage taken, @charges left on the effect,
 * @counts.name since the last Long Rest, @weaponDie, @slot, @above, @sw.… and @origin.…
 */
export function dataFor(c, extra = {}) {
  const data = rollData(c.actor, c.item, {
    origin: c.ctx.origin,
    castLevel: c.ctx.activity?.level ?? 0,
    slot: c.slot?.level ?? 0,
    mod: c.mod ?? 0,
    above: c.ctx.activity?.scaling ?? 0,
    damage: c.ctx.roll?.damage ?? 0,
    charges: c.effect?.flags?.[ID]?.charges ?? 0,
    counts: c.actor?.flags?.[ID]?.counts ?? {},
    weaponDie: c.ctx.activity?.weaponDie ?? 0,
    ...(c.src?.level ? { spellLevel: c.src.level } : {}),
    ...extra
  });
  // A maneuver that cost no die rolls the die its rule says.
  if (c.freeDie) data.sw = { ...data.sw, superiority: c.freeDie };
  return data;
}

/** Resolve arithmetic around dice, so "(3 - 1)d6" becomes "2d6" and criticals can double it. Without dice, "2 + 1 + 0" is 3. */
function simplify(formula) {
  const sum = text => {
    try {
      const n = Roll.safeEval(text);
      return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
    } catch {
      return null;
    }
  };
  if (/^\s*\d+(?:\s*\+\s*\d+)+\s*$/.test(formula)) return String(sum(formula) ?? formula);
  const group = String.raw`\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|\d+`;
  return formula.replace(new RegExp(`(${group})d(${group})`, "g"), (match, count, faces) => {
    const a = sum(count),
      b = sum(faces);
    return a === null || b === null ? match : `${a}d${b}`;
  });
}

export const fill = (formula, data) => simplify(Roll.replaceFormulaData(String(formula), data, { missing: "0" }));
export const formulaFor = (c, formula, extra) => fill(formula, dataFor(c, extra));

const rollFor = (c, formula, extra) => evaluate(formulaFor(c, formula, extra), {});
export const totalFor = async (c, formula, extra) => (await rollFor(c, formula, extra)).total;

/** "weapon" as a damage type means whatever the item itself deals. */
export const resolveType = (type, activity) => {
  if (type !== "weapon") return type;
  const own = [...(activity?.damage?.parts ?? [])].flatMap(p => [...(p.types ?? [])])[0];
  return own ?? [...(activity?.item.system.damage?.base?.types ?? [])][0] ?? "force";
};

/** Damage parts a list of rules adds to a roll, ready for dnd5e's own damage roll (so criticals double them). */
export function damageParts(rules, activity, extra = {}) {
  const spentDice = rules.reduce((n, c) => n + (c.rule.do.spendDice ?? 0), 0);
  const properties = Array.from(activity?.item.system.properties ?? []);
  const nothing = /^(0|0d\d+)$/,
    counted = new Set(),
    // Dice several options share count once: Brutal Strike with two effects.
    first = ({ once }) => !once || (!counted.has(once) && !!counted.add(once));
  return rules
    .flatMap(c =>
      parts(c.rule.do.addDamage)
        .filter(p => check(p.if, c.ctx) && first(p))
        .map(p => ({
          data: dataFor(c, { spentDice, ...extra }),
          parts: [formulaFor(c, p.formula, { spentDice, ...extra })],
          options: { type: resolveType(p.oneOf ? (c.picked ?? p.type) : p.type, activity), properties },
          label: c.name,
          // The Temporary Hit Points of an Executioner's Axe.
          ...(p.shelters ? { shelters: c } : {})
        }))
    )
    .filter(p => !nothing.test(p.parts[0]));
}
