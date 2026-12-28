/** A spell that is already there: its later parts take no slot, and work at the level it was cast at. */
import { CAST_WITH, GOES_ON, LATER, REPLACES } from "../content/later-parts.mjs";

const named = activity => (activity._source?.name || activity.type || "").toLowerCase();
/** The Concentration of the caster on this very spell. */
const heldOn = ({ item, actor }) =>
  [...(actor?.concentration?.effects ?? [])].find(e => e.flags?.dnd5e?.item?.id === item.id) ?? null;
/** "On your later turns": what began in this turn is still being cast. */
function sinceEarlier({ start }) {
  const { combat } = game;
  return !(
    combat?.started &&
    start?.combat === combat.id &&
    start.round === combat.round &&
    start.turn === combat.turn
  );
}
/** Another part of the spell is the one that is cast. */
const partOfOther = ({ id, item, consumption }) =>
  consumption?.spellSlot === false &&
  [...(item.system.activities ?? [])].some(a => a.id !== id && a.consumption?.spellSlot !== false);

/**
 * @param {string} identifier  The name the rule book knows the spell by
 * @returns {{price?: string, level: number|null, begins: boolean}|null}  null for a spell that is being cast. Without
 *          `price` the data is right about it. `level`: what it was cast at, when that is known
 */
export function laterPart(activity, identifier) {
  const { item } = activity;
  if (item?.type !== "spell" || !(item.system.level > 0)) return null;
  const part = named(activity),
    held = heldOn(activity),
    again = held && sinceEarlier(held) ? GOES_ON[identifier]?.[part] : undefined,
    price = LATER[identifier]?.[part] ?? again;
  if (price === undefined && !partOfOther(activity)) return null;
  const above = held ? Number(held.flags.dnd5e.scaling) || 0 : null;
  return {
    ...(price === undefined ? {} : { price }),
    level: held ? item.system.level + above : price === undefined ? null : item.system.level,
    begins: !held || (again !== undefined && REPLACES.has(identifier))
  };
}
/** What casting it costs, when the data does not say it. */
export const castWith = (activity, identifier) => CAST_WITH[identifier]?.[named(activity)] ?? null;
/** Before dnd5e takes anything: no slot, the level it was cast at, and the Concentration that is there goes on. */
export function continueSpell(usage, later) {
  if (!later) return;
  if (usage.consume !== false) usage.consume = { ...usage.consume, spellSlot: false };
  if (later.level) usage.spell = { ...usage.spell, slot: `spell${later.level}` };
  if (!later.begins) usage.concentration = { begin: false, end: null };
}
