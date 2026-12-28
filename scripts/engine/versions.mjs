/**
 * Damage with an "if": "or 3 (1d6) Piercing damage if the swarm is Bloodied", "plus 2 (1d4) Slashing damage if the attack
 * roll had Advantage". And attacks "with Advantage if …". Pure text, as strip() leaves it.
 */
import { DAMAGE } from "./clauses.mjs";

const VERSION = /(?:,|—|–) ?(or|plus) ((?:(?!(?:,|—|–) ?(?:or|plus) )[^.;])*?) if ((?:the|it)\b[^.;]*)/i;

/** "(2d8 + 3 type=piercing) plus (1d4 type=acid)", "2 (1d4) Slashing damage", "1 Piercing damage". */
function partsOf(said) {
  const dice = [...said.matchAll(new RegExp(`(\\d*d\\d+(?: ?[+-] ?\\d+)?)\\)? ?(?:type=)?(${DAMAGE})`, "gi"))],
    flat = dice.length ? null : new RegExp(`\\b(\\d+) (${DAMAGE})`, "i").exec(said);
  return [...dice, ...(flat ? [flat] : [])].map(m => ({ formula: m[1], type: m[2].toLowerCase() }));
}
/** @returns {{instead: boolean, parts: {formula: string, type: string}[], when: string}|null} */
export function versionIn(text) {
  const m = VERSION.exec(text),
    parts = m ? partsOf(m[2]) : [];
  return parts.length ? { instead: m[1].toLowerCase() === "or", parts, when: m[3].toLowerCase() } : null;
}
/** "The target takes an extra 7 (2d6) Piercing damage", after a charge. */
export const extraIn = text => partsOf(/\bextra ([^.;]*?\bdamage)\b/i.exec(text)?.[1] ?? "");
/** What a rule does to roll it: the first part takes the place of the ordinary damage, the others are added. */
export const rolled = ({ instead, parts: [first, ...more] }) =>
  instead ? { replaceDamage: first, ...(more.length ? { addDamage: more } : {}) } : { addDamage: [first, ...more] };

function conditionOf(when) {
  if (/\bhad advantage\b/.test(when)) return { advantage: true };
  if (/\btarget is bloodied\b/.test(when)) return { otherBloodied: true };
  if (/\bis bloodied\b/.test(when)) return { selfBloodied: true };
  if (/\btarget is grappled by\b/.test(when)) return { otherStatusMine: ["grappled"] };
  return null;
}
/** The second attack of dnd5e's own monsters. */
const PICKED = ["attack with", "attack at", "bloodied", "if grappling"].map(activityName => ({ activityName }));
/** The rules of an attack whose roll or damage depends on something. A charge is counted where the hit is. */
export function versions(text) {
  const rules = [],
    better = /\bwith advantage (?:if|during) ([^.;)]*)/i.exec(text)?.[1].toLowerCase() ?? "";
  const sooner = /doesn't have all its hit points?/.test(better)
    ? { otherWounded: true }
    : /first round of/.test(better)
      ? { inCombat: true, firstRound: true }
      : conditionOf(better);
  if (sooner) rules.push({ when: "attack", holder: "use", if: sooner, do: { advantage: true } });
  const version = versionIn(text),
    asks = version && conditionOf(version.when);
  // Somebody may still pick the second attack by hand: that one has the dice already.
  if (asks) rules.push({ when: "hit", holder: "use", if: { ...asks, not: PICKED }, do: rolled(version) });
  // "—or 12 (2d8 + 3) if the target is Grappled by the mimic—plus 4 (1d8) Acid damage": the last part always counts.
  // An import makes an attack of its own of it. Where the data of this one has the type already, nothing is added.
  const always = version?.instead ? partsOf(/(?:,|—|–) ?plus ((?:(?! if ).)*)$/i.exec(version.when)?.[1] ?? "") : [];
  for (const part of always)
    rules.push({ when: "hit", holder: "use", if: { not: { damageType: [part.type] } }, do: { addDamage: [part] } });
  return rules;
}
