/** Rules that change damage or healing on its way to a creature: resistance from an aura, a ward, blocked healing. */
import { wasUsed, markUsed, act } from "./authority.mjs";
import { limitKey } from "../engine/rules.mjs";
import { Reckoning, total } from "../engine/damage.mjs";
import { standing } from "./auras.mjs";
import { pool } from "./choices.mjs";
import { parts as listed, totalFor } from "./formulas.mjs";
import { nameOf } from "./log.mjs";

const ALL = { resistance: true, vulnerability: true, threshold: true };
/** The calculation of dnd5e, asked and not applied. Another module may stop it: then dnd5e stops the damage too. */
const asked = (target, parts, ignore) =>
  target.calculateDamage?.(
    parts.map(p => ({ value: p.value, type: p.type, properties: new Set(p.properties ?? []) })),
    { ignore }
  ) || null;
/** What a sheet adds to or takes from each part. Compared, so that what other modules do there is not counted twice. */
function modsOf(target, parts) {
  if (!Object.values(target.system.traits?.dm?.amount ?? {}).some(Boolean)) return [];
  const [without, bare] = [ALL, true].map(ignore => asked(target, parts, ignore)),
    immune = asked(target, parts, {});
  return parts.map((p, i) =>
    without?.[i] && bare?.[i] && !says(immune?.[i], "immunity") ? without[i].value - bare[i].value : 0
  );
}
/** Does the sheet do this to one part of the damage? dnd5e marks it for all damage, for a type, or for a special kind. */
const says = (part, what) =>
  !!(
    part?.active?.all?.[what] ||
    part?.active?.type?.[what] ||
    Object.values(part?.active?.special ?? {}).some(s => s[what])
  );
const named = (word, parts, which) => `${word} (${[...new Set(parts.filter(which).map(p => p.type))].join(", ")})`;

/**
 * What a creature takes once the rules, the auras around it and its own sheet had their say.
 * @param {Array<{value, type, properties?}>} amounts
 * @param {object} about  { source, activity, multiplier, ignore, reduce, wards, log }  `ignore`: Resistances that do not
 *                        count; `reduce`: taken off by a Reaction; `wards`: absorbing rules of someone else
 * @returns {Promise<object>} { amounts, multiplier, ignore } for authority.mjs, and what the card shows:
 *                        { rolled, scale, steps }. Damage comes out final: nothing is left for dnd5e to change.
 */
export async function soften(
  target,
  amounts,
  { source = null, activity = null, multiplier = 1, ignore = [], reduce = 0, wards = [], log }
) {
  const types = amounts.map(p => p.type),
    asItIs = { amounts, multiplier, ignore: [], rolled: amounts, scale: multiplier, steps: [] };
  if (types.includes("temphp")) return asItIs;
  const healing = types.includes("healing"),
    rules = standing(target, { other: source, activity, roll: { types } }, healing ? "healing" : "hurting", key =>
      wasUsed(target, key)
    );
  if (healing) return { ...asItIs, amounts: await mended(target, amounts, rules, log) };

  const who = nameOf(target),
    having = key => rules.filter(c => c.rule.do[key]),
    sum = new Reckoning(amounts);
  if (reduce > 0) sum.reduce(reduce, "Reaction");
  for (const c of having("drink")) await drink(c, target, sum, multiplier, log);
  for (const c of having("lessen")) {
    const less = Math.max(0, await totalFor(c, c.rule.do.lessen));
    sum.reduce(less, c.name);
    log.did(await markUsed(target, limitKey(c.identifier, c.rule, c.ctx)));
    log.because(`${less} less damage, ${c.name}`, who);
  }
  sum.modify(modsOf(target, sum.parts), "Its sheet");
  sum.multiply(multiplier);
  for (const c of having("worsen")) {
    const { formula, type } = c.rule.do.worsen,
      more = Math.max(0, await totalFor(c, formula));
    // All of it, also when only half of the rest is taken.
    sum.add({ value: more, type }, c.name);
    log.because(`${more} more damage, ${c.name}`, who);
    if (c.rule.do.consume && c.effect) log.did(await act("removeEffect", { uuid: c.effect.uuid }));
  }
  weigh(target, sum, having("resist"), ignore, log);
  for (const c of having("halves")) {
    sum.hold(Math.ceil(sum.total / 2), c.name);
    log.because(`${who} takes half, and what it holds takes as much: ${c.name}`);
  }
  for (const c of [...wards, ...having("absorb")]) await absorb(c, target, sum, log);
  // From here on the numbers are final: dnd5e only takes them off.
  return { amounts: sum.parts, multiplier: 1, ignore: true, rolled: amounts, scale: multiplier, steps: sum.steps };
}
/** Immunity, Resistance, Vulnerability and the damage threshold. Each counts once, wherever it comes from. */
function weigh(target, sum, resisting, ignore, log) {
  const { parts } = sum,
    sheet = asked(target, parts, { resistance: new Set(ignore) }),
    immune = (p, i) => says(sheet?.[i], "immunity"),
    helps = p => !ignore.includes(p.type) && resisting.find(c => listed(c.rule.do.resist).includes(p.type)),
    resists = (p, i) => !immune(p, i) && (says(sheet?.[i], "resistance") || !!helps(p)),
    suffers = (p, i) => !immune(p, i) && says(sheet?.[i], "vulnerability");
  const by = new Set(parts.filter((p, i) => resists(p, i) && !says(sheet?.[i], "resistance")).map(p => helps(p).name));
  for (const name of by) log.because(`Resistance, ${name}`, nameOf(target));
  sum
    .drop(immune, named("Immunity", parts, immune))
    .resist(resists, `${named("Resistance", parts, resists)}, half`)
    .double(suffers, `${named("Vulnerability", parts, suffers)}, double`)
    .round();
  const least = target.system.attributes?.hp?.dt ?? 0;
  if (sum.total > 0 && sum.total < least) sum.drop(() => true, `Damage threshold ${least}`);
}
/** Healing: blocked by a wound, or more of it. */
async function mended(target, amounts, rules, log) {
  for (const c of rules.filter(c => c.rule.do.closes && c.effect)) {
    log.did(await act("removeEffect", { uuid: c.effect.uuid }));
    log.note(`${nameOf(target)}: the wound closes (${c.name})`, "bandage");
  }
  const block = rules.find(c => c.rule.do.noHealing);
  if (!block) return bolstered(target, amounts, rules, log);
  log.note(`${nameOf(target)} cannot regain Hit Points (${block.name})`, "ban", {
    mark: [target, "No healing", false]
  });
  return amounts.map(p => ({ ...p, value: 0 }));
}

/** Fire Absorption: that damage heals instead. */
async function drink(c, target, sum, multiplier, log) {
  const mine = p => listed(c.rule.do.drink).includes(p.type) && p.value > 0,
    value = Math.floor(total(sum.parts.filter(mine)) * multiplier);
  if (value <= 0) return;
  // A wound that cannot be healed is not healed by this either.
  const { amounts: parts } = await soften(target, [{ value, type: "healing" }], { log });
  if (total(parts) > 0) {
    const done = log.did(await act("damage", { actor: target.uuid, parts }));
    log.note(`${nameOf(target)} regains ${done?.value ?? value} HP instead (${c.name})`, "heart");
  }
  sum.drop(mine, `Absorbed (${c.name})`);
}

/** Healing that gets a bonus from the one who is healed: Boon of Fortitude. */
async function bolstered(target, amounts, rules, log) {
  for (const c of rules.filter(c => c.rule.do.bonus)) {
    const more = Math.max(0, await totalFor(c, c.rule.do.bonus));
    amounts = [...amounts, { value: more, type: "healing" }];
    log.did(await markUsed(target, limitKey(c.identifier, c.rule, c.ctx)));
    log.because(`${nameOf(target)} regains ${more} more: ${c.name}`);
  }
  return amounts;
}

/** Arcane Ward: the item's uses are its Hit Points. Resistance and Vulnerability came first. */
async function absorb(c, target, sum, log) {
  const ward = pool(c.item),
    taken = Math.min(ward?.left ?? 0, sum.total);
  if (taken <= 0) return;
  log.did(await act("item", { uuid: c.item.uuid, path: ward.path, delta: taken }));
  log.note(`${c.name} absorbs ${taken} damage for ${nameOf(target)} (${ward.left - taken} left)`, "shield-halved", {
    mark: [target, `${c.name} -${taken}`, true]
  });
  sum.hold(taken, c.name);
}
