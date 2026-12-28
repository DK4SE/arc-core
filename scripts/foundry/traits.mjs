/** The text of an item, with the numbers dnd5e keeps elsewhere written into it, and the traits read from it. */
import { fillLookups } from "../engine/clauses.mjs";
import { readTraits, readWeapon } from "../engine/traits.mjs";
import { strip } from "../engine/reader.mjs";
import { passesAlways, shotAt, whomSaid } from "../engine/plans.mjs";
import { SIZES } from "../engine/conditions.mjs";
import { setting } from "../shared.mjs";
import { creature, featureOf, identifierOf, oneWithin, strayEffect } from "./facts.mjs";

/** Who fails takes it, and nothing says that a success halves it. */
const ALL_OR_NOTHING =
  /\bmust succeed on [^.]*?\bsav(?:e|ing throw)\b[^.]*? or (?:take|be struck)\b|\bfailure ?: |\bon a failed save, [^.]*?\btakes?\b/i;
/**
 * What is left of the damage after a successful save. dnd5e's form says "half" unless somebody changes it, and several
 * items of its own compendiums, Holy Water and Caltrops among them, kept that although their text says otherwise.
 */
export function onSaveOf(activity) {
  const { item, damage } = activity,
    data = damage?.onSave,
    html = item?.system?.description?.value ?? "";
  if (!damage?.parts?.length || !setting("textReader") || /@Embed\[|damage\.onSave/.test(html)) return data;
  const text = strip(filled(item));
  if (data === "half") return !/\bhal(?:f|ves|ved)\b/i.test(text) && ALL_OR_NOTHING.test(text) ? "none" : data;
  const alone = listOf(item).filter(a => a.type === "save").length === 1;
  return data === "none" && alone && /\bsuccess: half damage\b/i.test(text) ? "half" : data;
}

const ABILITIES = {
  strength: "str",
  dexterity: "dex",
  constitution: "con",
  intelligence: "int",
  wisdom: "wis",
  charisma: "cha"
};
/** The abilities a save may use. A few items, Phantasmal Killer among them, come without: their text names it. */
export function savesOf(activity) {
  const given = [...(activity.save?.ability ?? [])].filter(Boolean);
  if (given.length) return given;
  const text = strip(activity.item ? filled(activity.item) : ""),
    [, said] = /\b(strength|dexterity|constitution|intelligence|wisdom|charisma) sav(?:e|ing)\b/i.exec(text) ?? [],
    [, short] = /\bability=(str|dex|con|int|wis|cha)\b/i.exec(htmlOf(activity.item) ?? "") ?? [];
  return [ABILITIES[said?.toLowerCase()] ?? short?.toLowerCase() ?? "con"];
}

const SECONDS = { minute: 60, hour: 3600, day: 86400 };
/**
 * An effect of "1 round" on a spell that lasts longer, and whose text speaks of no turn: Dispel Evil and Good kept the
 * length that Foundry gives a new effect. Then it lasts as long as the text, or else the spell, says.
 */
export function spellTime(item, duration = {}) {
  // dnd5e's Potion of Invulnerability lasts 10 minutes. Its text says 1.
  const drunk =
    item?.type === "consumable" && /\bfor (\d+) (minute|hour)s? after you drink\b/i.exec(strip(filled(item)));
  if (drunk && duration.units === "seconds") return { ...duration, value: drunk[1] * SECONDS[drunk[2].toLowerCase()] };
  if (item?.type === "feat" && item.actor?.type === "npc") return ownTime(item, duration);
  if (item?.type !== "spell" || duration.value !== 1 || duration.units !== "rounds") return duration;
  const text = strip(filled(item));
  if (/\buntil the (?:start|end) of\b|\bnext turn\b|\b1 round\b/i.test(text)) return duration;
  const [, count, unit] = /\bfor (\d+) (minute|hour|day)s?\b/i.exec(text) ?? [],
    { value, units } = item.system.duration ?? {},
    seconds = count ? count * SECONDS[unit.toLowerCase()] : Number(value) * SECONDS[units];
  return seconds > 0 ? { ...duration, value: seconds, units: "seconds" } : duration;
}
/**
 * An import takes "immune to this Drone for 24 hours" for the length of the Drone itself, and the roar of a lion has
 * "1 minute" where its text names a turn. A time that the text does not give to the effect is left out.
 */
function ownTime(item, duration) {
  const { value, units = "" } = duration,
    seconds = Number(value) * (/^seconds?$/.test(units) ? 1 : (SECONDS[units.replace(/s$/, "")] ?? 0));
  if (!(seconds >= 60) || !setting("textReader")) return duration;
  const text = strip(filled(item)).replace(/[^.]*\bimmun(?:e|ity) to\b[^.]*\.?/gi, ""),
    times = [...text.matchAll(/\b(\d+) (minute|hour|day)s?\b/gi)].map(m => m[1] * SECONDS[m[2].toLowerCase()]);
  if (times.includes(seconds) || !/\buntil the (?:start|end) of\b|\brepeats the sav/i.test(text)) return duration;
  // "The target succeeds automatically after 10 minutes."
  const [, count, unit] = /\bsucceeds automatically after (\d+) (minute|hour)/i.exec(text) ?? [];
  return count
    ? { ...duration, value: count * SECONDS[unit.toLowerCase()], units: "seconds" }
    : { ...duration, value: null, expiry: null };
}
/** "For 2d4 minutes", on an effect that has no length in the data: { dice, unit in seconds }, or null. Dust of Disappearance. */
export function rolledTime(item, duration = {}) {
  if (Number(duration.value) > 0 || !setting("textReader")) return null;
  const [, dice, unit] = /\bfor (?:r )?(\d+d\d+) (minute|hour|day)s?\b/i.exec(strip(filled(item))) ?? [];
  return dice ? { dice, unit: SECONDS[unit.toLowerCase()] } : null;
}

/**
 * "Until the end of your next turn", when a text names one such moment and no other: dnd5e's data says "1 round" or
 * "1 turn", which ends at the start of the user's turn. The event, or null. When a monster may act again is another matter.
 */
export function turnSaid(item, { value, units } = {}) {
  if (!item || value !== 1 || !["rounds", "turns"].includes(units)) return null;
  const text = strip(filled(item)).replace(/[^.]*\bcan't take this action again\b[^.]*\.?/gi, ""),
    said = text.matchAll(
      /\buntil the (start|end)(?: of)? (your|its|their|the [\w -]{2,40}?(?:['’]s?)?['’]?) next turn\b/gi
    ),
    events = new Set();
  for (const [, end, whose] of said) {
    const who = /^(?:its|their|the (?:target|creature)['’]s?)$/i.test(whose) ? "target" : "source";
    events.add(who + (/start/i.test(end) ? "Start" : "End"));
  }
  return events.size === 1 ? [...events][0] : null;
}

const listOf = item => [...(item.system.activities ?? [])];
const NAMED = { small: "sm", medium: "med", large: "lg", gargantuan: "grg" };
/** Does this creature pass the save without a roll? The text says so, no data does. */
export function passes(item, target) {
  if (!item || !setting("textReader")) return false;
  const spared = passesAlways(strip(filled(item))),
    { kinds = [], size } = creature(target);
  return spared.some(s => kinds.some(k => String(k).toLowerCase().includes(s)) || SIZES[size] === (NAMED[s] ?? s));
}
const whom = new WeakMap();
/** Whom the text of a feature is for, when its data says no more than "self". See whomSaid. Null when the data knows. */
export function saysWhom(activity) {
  const { type, item, range, target } = activity;
  if (item?.type !== "feat" || !["save", "damage", "utility"].includes(type) || !setting("textReader")) return null;
  if (
    !["self", ""].includes(range?.units ?? "") ||
    (target?.template?.type && !oneWithin(activity)) ||
    target?.affects?.type === "self"
  )
    return null;
  // Beside a save, the text speaks of that one.
  if (type === "utility" && listOf(item).some(a => a.type !== "utility")) return null;
  // Whom an eye ray can reach is said once for all of them.
  const source = featureOf(item),
    html = htmlOf(source);
  if (whom.get(item)?.html !== html)
    whom.set(item, { html, said: (source === item ? whomSaid : shotAt)(strip(filled(source, html))) });
  return whom.get(item).said;
}
const CHOSEN =
  /\b(?:each|one|any|to (?:two|three|four|five|six|eight|ten|twelve)) creatures? of (?:your|its|his|her|their|the [\w ]+['\u2019]s) choice|\bcreatures of your choice have\b|\bchoose up to \w+ creatures\b/i;
/** "Each creature of your choice in the area": whoever is on the side of the user is left out. */
export const choosesWhom = activity => setting("textReader") && CHOSEN.test(strip(filled(activity.item)));

/** "An unwilling creature makes a save": the others do not roll. */
export const savesIfUnwilling = item =>
  setting("textReader") && /\bunwilling (?:creature|target)\b/i.test(strip(filled(item)));

const TYPED =
  /\b(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder) damage\b/gi;
/** Damage that a form leaves without a type is of the one type that its text names. Null when it names several. */
export function saidType(item) {
  const types = new Set([...strip(filled(item)).matchAll(TYPED)].map(([, type]) => type.toLowerCase()));
  return types.size === 1 ? [...types][0] : null;
}
/** The effects of an item that this activity gives. */
export function heldBy(item, activity) {
  const given = new Set([...(activity.applicableEffects ?? activity.effects ?? [])].map(p => p._id)),
    stray = strayEffect(item, activity);
  return [...(item.effects ?? [])].filter(e => given.has(e.id ?? e._id) || e === stray);
}
/** "2d6 + @abilities.str.mod" as "2d6 + 3". What is not a number stays. */
function numbers(formula, activity) {
  const data = activity.getRollData?.() ?? activity.item?.getRollData?.() ?? {};
  return String(formula)
    .replace(/@([\w.]+)/g, (whole, path) => {
      const value = foundry.utils.getProperty(data, path);
      return Number.isFinite(value) ? value : whole;
    })
    .replace(/ \+ -/g, " - ")
    .replace(/ [+-] 0$/, "");
}
/** "(2d8 type=acid)", as the rest of the text would say it. */
function diceOf(activity, base) {
  const said = ({ formula, types }) => {
    const [type = base] = [...(types ?? [])];
    return type ? `(${numbers(formula, activity)} type=${type})` : String(formula);
  };
  const parts = [...(activity?.damage?.parts ?? [])].filter(p => p.formula);
  if (parts.length) return parts.map(said).join(" plus ");
  return activity?.healing?.formula ? String(activity.healing.formula) : null;
}
/** The weapon's own dice, for an attack that adds nothing to them. */
function baseOf(activity) {
  const base = activity?.damage?.includeBase ? activity.item?.system.damage?.base : null,
    [type] = [...(base?.types ?? [])];
  return base?.formula && type ? `(${numbers(`${base.formula} + @mod`, activity)} type=${type})` : null;
}
export const htmlOf = item =>
  item.system.description?.value || item.system.activities?.contents?.[0]?.description?.value || "";

/** "1 minute", from the numbers: dnd5e's own label may be in the user's language. */
const spelled = ({ duration: { value, units } = {} }) =>
  Number(value) > 0 && units ? `${value} ${units.replace(/s$/, "")}${Number(value) === 1 ? "" : "s"}` : null;
/** The description with its lookups filled in. Still with its tags. */
export function filled(item, html = htmlOf(item)) {
  const { activities } = item.system;
  let data = null;
  const value = (path, id) => {
    const activity = id ? activities?.get?.(id) : null;
    if (path === "dice") return diceOf(activity) ?? baseOf(activity);
    if (activity && path === "labels.duration") return spelled(activity) ?? activity.labels?.duration;
    if (activity) return foundry.utils.getProperty(activity, path);
    if (path === "name") return item.actor?.name;
    if (path === "item.name") return item.name;
    return foundry.utils.getProperty((data ??= item.getRollData?.() ?? {}), path);
  };
  // Without an id it means the first activity that has any.
  const plain = kind => whole =>
    diceOf(
      listOf(item).find(a => (kind === "heal" ? a.type === "heal" : a.type !== "heal" && a.damage?.parts?.length))
    ) ?? whole;
  // "must succeed on a [[/save]] saving throw": which one, and how hard, is in the item's data.
  const saves = listOf(item).filter(a => a.type === "save"),
    asked = (whole, id) => {
      const a = id ? saves.find(s => s.id === id) : saves[0],
        [ability] = a ? savesOf(a) : [];
      return ability ? `[[/save ability=${ability} dc=${a.save?.dc?.value ?? ""} id=${a.id}]]` : whole;
    };
  const text = fillLookups(html, value).replace(/\[\[\/save(?: activity=(\w+))?(?: format=\w+)?\]\]/g, asked);
  // A weapon says "extended" for the hit itself. The plain one comes again later: the rug, at the start of each turn.
  if (item.type === "weapon") {
    const later = listOf(item).find(a => a.type === "damage" && a.damage?.parts?.length),
      [type] = [...(item.system.damage?.base?.types ?? [])];
    return text.replace(/\[\[\/damage(?: average)?\]\]/g, whole => diceOf(later, type) ?? whole);
  }
  if (item.type !== "feat") return text;
  return text
    .replace(/\[\[\/damage(?: average)?\]\]/g, plain("damage"))
    .replace(/\[\[\/heal(?:ing)?(?: average)?(?: temp)?\]\]/g, plain("heal"));
}

const known = new WeakMap();
/** Rules of a monster's trait. Everything else has none here. */
export function traitsOf(item) {
  if (!["feat", "weapon"].includes(item?.type) || item.actor?.type !== "npc") return [];
  const html = htmlOf(item),
    before = known.get(item);
  if (before?.html === html) return before.rules;
  const activities = listOf(item).map(a => ({ id: a.id, type: a.type, cost: a.activation?.type ?? "" }));
  const text = html ? strip(filled(item)) : "",
    rules = item.type === "weapon" ? readWeapon(text, activities) : readTraits(text, activities, identifierOf(item));
  known.set(item, { html, rules });
  return rules;
}
