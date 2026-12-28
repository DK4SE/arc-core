/** The plan in a monster's text (engine/plans.mjs), matched with the items on its sheet. */
import { readPlan, bareName } from "../engine/plans.mjs";
import { rollData } from "./facts.mjs";

const raw = item => String(item?.system?.description?.value ?? "");
const plain = item => raw(item).replace(/<[^>]+>/g, " ");
/** Links to items hold dots, which end no sentence. */
const unlinked = text =>
  text
    .replace(/\[\[lookup [^\]]*\]\](?:\{([^}]*)\})?/g, (_, word) => word ?? "it")
    .replace(/\[\[\/item [^\]]*\]\](?:\{[^}]*\})?|@UUID\[[^\]]*\](?:\{[^}]*\})?/g, "Something");
export const isMultiattack = item => /^multiattack\b/i.test(item?.name ?? "") && item.actor?.type === "npc";

const attackOf = item => [...(item.system.activities ?? [])].find(a => a.type === "attack");
/** The ids a link to this item can hold: its own, and that of the item it was copied from. */
const idsOf = item => [
  item.id,
  ...(String(item.flags?.dnd5e?.cachedFor ?? "").match(/\w{16}/g) ?? []),
  // A link to a spell leads to its book, not to the copy on the sheet.
  ...(item.type === "spell" ? (String(item._stats?.compendiumSource ?? "").match(/\w{16}$/) ?? []) : [])
];
const usable = (item, except, casts) =>
  item !== except &&
  item.id !== except.id &&
  (item.type !== "spell" || casts) &&
  [...(item.system.activities ?? [])].length > 0;
/** "It uses Spellcasting to cast Fear", "uses its Antennae": something else on its sheet. */
const USES = /(?:^|[.:,] )(?:and |then )?(?:[Tt]he |[Aa]n? )?(?:[\w'-]+ ){0,3}uses (?:its |the )?[A-Z]/,
  CASTS = /\buses? [^.]*\bto cast\b/i;

/** Does the text speak of this item? */
export const speaksOf = (text, item) =>
  idsOf(item).some(id => id && text.includes(id)) || text.toLowerCase().includes(bareName(item.name).toLowerCase());

/**
 * The level of the spell that summoned it. dnd5e remembers it; other imports only leave it in the damage:
 * [[/damage 1d10 + 3 + 4]]{1d10 + 3 + the spell's level}.
 */
function spellLevelOf(actor) {
  const known = Number(actor.flags?.dnd5e?.summon?.level);
  if (known) return known;
  for (const item of actor.items ?? []) {
    const found = /\+ ?(\d+)\s*\]\]\{[^}]*\+ (?:the|this) spell(?:'|’|&#39;)s level\s*\}/i.exec(raw(item));
    if (found) return Number(found[1]);
  }
  return null;
}
/** "A number of attacks equal to half the spell's level". Null when nobody can say. */
export function attacksBySpell(actor, item) {
  const formula = /\[\[(?!\/|lookup\b)([^\]]+)\]\]/.exec(raw(item))?.[1];
  if (formula) {
    const filled = Roll.replaceFormulaData(formula, rollData(actor, item), { missing: "0" });
    let total = 0;
    try {
      total = Number(Roll.safeEval(filled));
    } catch {
      // Not a sum after all.
    }
    if (total >= 1) return Math.floor(total);
  }
  const level = /half (?:the|this) spell(?:'|’|&#39;)s level/i.test(plain(item)) ? spellLevelOf(actor) : null;
  return level ? Math.max(1, Math.floor(level / 2)) : null;
}

/**
 * What using this item makes its owner do. Null when the text names nothing to do.
 * @returns {{ways: Array<Array<{count: number|null, items: Item[], attack: boolean}>>, swap: {count, items}|null}|null}
 */
export function planOf(item) {
  const { actor } = item;
  if (actor?.type !== "npc" || item.type === "spell") return null;
  const text = plain(item),
    all = isMultiattack(item),
    said = unlinked(text).replace(/\s+/g, " ").trim(),
    uses = !all && item.type === "feat" && USES.test(said),
    casts = !all && CASTS.test(said);
  if (!all && !uses && !/\bmakes? (?:one|two|three|four|a number of)\b[^.]*\battacks?\b/i.test(said)) return null;
  const items = [...actor.items].filter(i => usable(i, item, casts)),
    { ways, swap } = readPlan(
      text,
      items.map(i => ({ name: i.name, ids: idsOf(i) }))
    ),
    of = list => {
      const found = list.map(n => items[n]),
        spells = found.filter(i => i.type === "spell");
      // "Uses Spellcasting to cast Fear" is Fear.
      return spells.length ? spells : found;
    },
    weapons = items.filter(i => i.type === "weapon" && attackOf(i));
  const real = ways
    .map(steps =>
      steps
        // Outside a Multiattack only an attack it names is certain.
        .filter(s => s.items.length || (all && weapons.length))
        .map(s => ({
          count: s.count ?? attacksBySpell(actor, item),
          attack: s.attack,
          items: s.items.length ? of(s.items) : weapons
        }))
    )
    .filter(steps => steps.some(s => s.attack) || ((all || uses) && steps.length));
  return real.length ? { ways: real, swap: swap && { count: swap.count, items: of(swap.items) } } : null;
}
