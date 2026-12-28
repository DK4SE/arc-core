/** Reads Foundry and dnd5e documents into the plain facts the engine works with. Nothing here changes a document. */
import { HELD, SIZES } from "../engine/conditions.mjs";
import { classValues } from "../engine/core-rules.mjs";
import { ID, book } from "../shared.mjs";
import { levelsApart } from "../engine/jumps.mjs";
import { LIGHTS } from "../engine/terrain.mjs";
import { castWith, laterPart } from "./later.mjs";
import { look, heightOf, onGround, standsIn } from "./sight.mjs";
import { inFeet, spot } from "./units.mjs";

export const docOf = uuid => (uuid ? fromUuidSync(uuid, { strict: false }) : null);
export const actorOf = uuid => {
  const d = docOf(uuid);
  return d?.actor ?? d ?? null;
};
export const tokenOf = actor => {
  if (!actor) return null;
  if (actor.token) return actor.token;
  // With several tokens of one character, the selected one acts.
  const chosen = globalThis.canvas?.tokens?.controlled?.find?.(t => t.document?.actor === actor);
  if (chosen) return chosen.document;
  return actor.getActiveTokens?.(true, true)?.[0] ?? actor.getActiveTokens?.(false, true)?.[0] ?? null;
};
const slug = s =>
  (s ?? "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
/** The feature that a ray belongs to: the text of a Multiattack speaks of "Eye Rays", not of each of them. */
export function featureOf(ray) {
  const [, name] = /^(.+?): \d+: /.exec(ray.name) ?? [];
  return (name && [...(ray.actor?.items ?? [])].find(i => i.name === name)) || ray;
}
/**
 * The name the rule book knows an item by. Another module can say it for a compendium item; otherwise it is the
 * identifier on the sheet. An import that wrote "Channel Divinity: Turn Undead" or "Sneak Attack (3d6)" is read too.
 */
export function identifierOf(item) {
  const own = item?.identifier || item?.system?.identifier || slug(item?.name);
  if (!item) return own;
  const told = book.sources.size && origins(item).find(id => book.sources.has(id));
  if (told) return book.sources.get(told).identifier;
  if (book.has(own) || !["feat", "spell"].includes(item.type)) return own;
  const short = (item.name ?? "").replace(/\([^)]*\)/g, ""),
    guesses = [short, short.split(":").at(-1)].map(slug);
  return guesses.find(id => id && book.has(id)) ?? own;
}
const origins = item => [item._stats?.compendiumSource, item._stats?.duplicateSource, item.uuid].filter(Boolean);

/** A spell, or the scroll that holds one: both are cast, resisted, countered and dispelled. */
export const isMagic = item =>
  item?.type === "spell" || (item?.type === "consumable" && item.system?.type?.value === "scroll");
/** The level a spell is cast at, or 0. A scroll is no spell: dnd5e writes the level of the spell in it apart. */
export function castLevel(item, above = 0) {
  const own = item?.system?.level;
  if (own) return own + (Number(above) || 0);
  return own === undefined || own === null ? (item?.flags?.dnd5e?.spellLevel?.value ?? 0) : 0;
}
/** On an effect dnd5e writes the spell's own level and, apart, how many levels above it was cast. */
const castAt = ({ spellLevel, scaling }, item) =>
  spellLevel ? spellLevel + (Number(scaling) || 0) : castLevel(item, scaling);
/** How far it goes without Disadvantage, in feet. A spell has no longer range beyond its own. */
function normalRange({ item, range }) {
  const own = item.system.range?.long ? item.system.range : item.type === "spell" ? null : range,
    metres = ["m", "meter"].includes(own?.units);
  return own?.value && metres ? own.value / 0.3 : own?.value;
}
/** Where an effect came from: the item, its caster and the save it carries. */
export function effectSource(effect) {
  const own = effect.flags?.[ID]?.effect;
  if (own) return own;
  const o = effect.system?.origin ?? {},
    conc = effect.flags?.dnd5e?.item;
  const doc = docOf(o.activity) ?? docOf(o.item) ?? docOf(conc?.uuid) ?? docOf(effect.origin);
  const item =
    doc?.item ??
    (doc?.documentName === "Item" ? doc : null) ??
    (effect.parent?.documentName === "Item" ? effect.parent : null);
  const caster = item?.actor ?? docOf(o.actor) ?? null;
  return {
    source: item ? identifierOf(item) : slug(effect.name),
    origin: caster?.uuid ?? null,
    item: item?.uuid ?? null,
    activity: doc?.item ? doc.uuid : null,
    concentration: !!effect.statuses?.has("concentrating"),
    level: castAt(effect.flags?.dnd5e ?? {}, item)
  };
}
export const activeEffects = actor =>
  Array.from(actor?.allApplicableEffects?.() ?? actor?.effects ?? []).filter(e => e.active);

/** How far a weapon in hand reaches, in feet. Zero for bows and the like. */
function meleeReach(item) {
  const { range = {}, type = {}, properties } = item.system;
  if (["simpleR", "martialR"].includes(type.value)) return 0;
  const metres = ["m", "meter"].includes(range.units);
  return (Number(range.reach) || 0) / (metres ? 0.3 : 1) || (properties?.has?.("rch") ? 10 : 5);
}
/** Whoever takes half of what hurts this one: the victims of a cloaker or a rug. */
export const sharersOf = actor =>
  [...(tokenOf(actor)?.parent?.tokens ?? [])]
    .map(t => t.actor)
    .filter(
      a =>
        a &&
        a !== actor &&
        activeEffects(a)
          .map(effectSource)
          .some(x => x.part === "shares" && x.origin === actor.uuid)
    );
/** Whoever bears an effect of this kind that `actor` gave: [{ actor, effects }]. */
export const bearersOf = (actor, source) =>
  [...new Set([...(tokenOf(actor)?.parent?.tokens ?? [])].map(t => t.actor).filter(Boolean))]
    .map(bearer => ({
      actor: bearer,
      effects: activeEffects(bearer).filter(e => {
        const about = effectSource(e);
        return about.source === source && about.origin === actor.uuid;
      })
    }))
    .filter(({ effects }) => effects.length);
/** The name in the book, whatever its token is called: "Troglodyte". */
export const breedOf = actor => actor.token?.baseActor?.name ?? actor.name;
export function creature(actor) {
  if (!actor) return null;
  const s = actor.system ?? {},
    hp = s.attributes?.hp ?? {},
    items = actor.items ?? [];
  const worn = items.filter(i => i.type === "equipment" && i.system.equipped);
  const features = new Set(items.filter(i => i.type !== "spell").map(identifierOf));
  const token = tokenOf(actor);
  return {
    uuid: actor.uuid,
    /** Looked up only by the few rules that ask. */
    get light() {
      return standsIn(token);
    },
    get shares() {
      return sharersOf(actor).length > 0;
    },
    name: token?.name ?? actor.name,
    breed: breedOf(actor),
    statuses: new Set(actor.statuses ?? []),
    features,
    wears: worn
      .filter(i => i.system.attunement !== "required" || i.system.attuned || actor.type === "npc")
      .map(identifierOf),
    effects: activeEffects(actor)
      .map(e => {
        const x = effectSource(e);
        return {
          identifier: x.source,
          name: e.name,
          origin: x.origin,
          part: x.part,
          concentration: !!x.concentration,
          statuses: [...(e.statuses ?? [])]
        };
      })
      .filter(e => !e.concentration),
    concentrating: activeEffects(actor)
      .map(effectSource)
      .filter(x => x.concentration)
      .map(x => x.source),
    type: s.details?.type?.value ?? (actor.type === "character" ? "humanoid" : null),
    /** Every word for what it is: "undead", "elf". */
    kinds: [
      s.details?.type?.value ?? (actor.type === "character" ? "humanoid" : null),
      s.details?.type?.subtype,
      s.details?.type?.custom,
      ...items.filter(i => i.type === "race").map(i => i.name)
    ].filter(Boolean),
    size: Math.max(0, SIZES.indexOf(s.traits?.size ?? "med")),
    shrugs: [...(s.traits?.dr?.value ?? []), ...(s.traits?.di?.value ?? [])],
    side: token?.disposition ?? (actor.hasPlayerOwner ? 1 : -1),
    underwater: !!token && onGround(token, "water"),
    still: isStill(actor),
    swims: Number(s.attributes?.movement?.speeds?.swim ?? s.attributes?.movement?.swim) > 0,
    hp: hp.value ?? 0,
    maxHp: hp.effectiveMax ?? hp.max ?? 0,
    tempHp: hp.temp ?? 0,
    armor: worn.find(i => ["light", "medium", "heavy"].includes(i.system.type?.value))?.system.type.value ?? null,
    weapons: items.filter(i => i.type === "weapon" && i.system.equipped).length,
    reach: Math.max(5, ...items.filter(i => i.type === "weapon" && i.system.equipped).map(meleeReach)),
    shield: worn.some(i => i.system.type?.value === "shield"),
    untrainedArmor: worn.some(
      i => ["light", "medium", "heavy"].includes(i.system.type?.value) && i.system.proficiencyMultiplier === 0
    ),
    classes: Object.fromEntries(Object.entries(actor.classes ?? {}).map(([k, c]) => [k, c.system.levels]))
  };
}

const WAYS = ["walk", "burrow", "climb", "fly", "swim"];
/** Is its Speed 0? A sheet without any Speed says nothing. */
function isStill({ statuses, system }) {
  if (HELD.some(s => statuses?.has(s))) return true;
  const movement = system?.attributes?.movement ?? {},
    speeds = WAYS.map(way => movement.speeds?.[way] ?? movement[way]).filter(v => v !== undefined && v !== null);
  return speeds.length > 0 && speeds.every(v => !(Number(v) > 0));
}
/** Does casting this spend a spell slot? */
/** What a target can be, when it is somebody. */
export const CREATURES = ["creature", "ally", "enemy", "willing", "creatureOrObject"];
/** "One creature within 60 feet", which dnd5e often writes as an area with one creature in it: Dominate Mind, Quick Grapple. */
export const oneWithin = ({ target } = {}) =>
  !!target?.template?.type && Number(target.affects?.count) === 1 && CREATURES.includes(target.affects.type);
const harms = ({ type, target } = {}) =>
  ["save", "damage", "attack"].includes(type) && CREATURES.includes(target?.affects?.type);
/** Feet around its user that a use reaches without an area on the map: the Roar of a sphinx. 0 for any other. */
export const reachesAround = activity => {
  const { template: { type, size, units } = {}, prompt } = activity.target ?? {};
  if (type !== "radius" || prompt !== false || activity.range?.units !== "self" || !harms(activity)) return 0;
  return oneWithin(activity) ? 0 : (Number(size) || 0) / (["m", "meter"].includes(units) ? 0.3 : 1);
};
/** An area that dnd5e does not put on the map, such as where a bulette lands: whoever is in it is chosen. */
export const handPicked = activity =>
  !!activity.target?.template?.type &&
  (oneWithin(activity) || (activity.target.prompt === false && harms(activity) && !reachesAround(activity)));
/** A use without a roll that takes hold of somebody: the Adhesive of a mimic. Its data names nobody, and it is never itself. */
export const takesHold = ({ type, effects }) =>
  type === "utility" && [...(effects ?? [])].some(e => (e.effect ?? e).statuses?.has?.("grappled"));
/** Is there an area to place? */
export const hasArea = activity => !!activity.target?.template?.type && !handPicked(activity);
/** The feature or item this spell is cast from, by its activity, or null: Armor of Shadows for its Mage Armor. */
export const castFrom = activity => activity.item?.system?.linkedActivity ?? null;
/** Spells with an area around the caster whose effect is the caster's all the same. An item that casts them may forget it. */
const SENSES = /^(?:detect-(?:evil-and-good|magic|poison-and-disease)|antilife-shell|speak-with-plants)$/;
/** For its user alone. The feature may say so while the spell says otherwise: One with Shadows and Invisibility. */
export const forItself = activity =>
  SENSES.test(identifierOf(activity.item) ?? "") ||
  [activity, castFrom(activity)].some(a => a?.target?.affects?.type === "self");
/** A use of the spell that takes a charge or a free cast instead says so itself. */
export function usesSlot(activity) {
  const { item, consumption } = activity,
    from = castFrom(activity);
  // What a feature or an item casts costs what the feature says, and that is seldom a slot.
  if (from) return [...(from.consumption?.targets ?? [])].some(t => t.type === "spellSlots");
  return (
    consumption?.spellSlot !== false &&
    item.type === "spell" &&
    item.system.level > 0 &&
    ["spell", "pact"].includes(item.system.method) &&
    !laterOf(activity)
  );
}
/** Is this a part of a spell that is already there? See later.mjs. */
export const laterOf = activity => laterPart(activity, identifierOf(activity.item));

export function activityFacts(activity, { mode, ability } = {}) {
  if (!activity) return null;
  const item = activity.item,
    sys = item.system,
    type = activity.attack?.type ?? {};
  const weapon = item.type === "weapon" || type.classification === "weapon",
    properties = Array.from(sys.properties ?? []);
  const thrown = mode?.startsWith("thrown"),
    ranged = thrown || type.value === "ranged",
    used = ability ?? activity.ability;
  const score = activity.actor?.system.abilities?.[ranged ? "dex" : "str"]?.value ?? 20;
  const damageTypes = new Set([...(activity.damage?.parts ?? [])].flatMap(p => [...(p.types ?? [])]));
  for (const t of sys.damage?.base?.types ?? []) damageTypes.add(t);
  return {
    type: activity.type,
    identifier: identifierOf(item),
    name: item.name,
    activityName: activity.name ?? "",
    enchanted: [...(item.effects ?? [])].filter(e => e.isAppliedEnchantment && !e.disabled).map(e => e.name),
    brings: (activity.effects?.length || activity.applicableEffects?.length || 0) > 0 || !!strayEffect(item, activity),
    halves: activity.type === "save" && activity.damage?.onSave === "half" && damageTypes.size > 0,
    pays: (activity.consumption?.targets?.length ?? 0) > 0,
    addsAbility: [...(activity.damage?.parts ?? [])].some(p =>
      /@(?:mod|abilities)/.test(`${p.bonus ?? ""} ${p.custom?.enabled ? p.custom.formula : ""}`)
    ),
    weaponDie: sys.damage?.base?.denomination ?? 0,
    spell: !!activity.isSpell || isMagic(item),
    level: sys.level ?? item.flags?.dnd5e?.spellLevel?.base ?? 0,
    scaling: Number(item.flags?.dnd5e?.scaling) || 0,
    school: sys.school,
    spellClass: sys.sourceClass ?? sys.sourceItem?.split?.(":").pop(),
    unarmed: type.classification === "unarmed",
    weapon: weapon && type.classification !== "unarmed",
    melee: type.value === "melee" && !thrown,
    ranged,
    thrown: !!thrown,
    properties,
    ability: used,
    damageTypes: [...damageTypes],
    twoHanded: mode === "twoHanded" || properties.includes("two"),
    range: ranged ? normalRange(activity) : null,
    lowScore: weapon && score < 13,
    cost: priceOf(activity),
    slotSpell: usesSlot(activity)
  };
}

/** What dnd5e has as an action although the book lists it under Bonus Actions. */
const BONUS = /^venomous-spew\b/;
/** Drinking a potion, or giving it to somebody, takes a Bonus Action. The data of several of them still says an action. */
const drinks = item =>
  item?.type === "consumable" &&
  item.system.type?.value === "potion" &&
  /(?:^|-)(?:potion|elixir|philter)-of-/.test(identifierOf(item) ?? "");
/** With a Tinderbox, lighting a candle, a lamp or a torch takes a Bonus Action. */
export const kindlesFast = (actor, item) => !!LIGHTS[identifierOf(item)] && !!itemNamed(actor, "tinderbox");
/** "action", "bonus", "reaction" and so on: what a use costs by the rules, or null. */
export function priceOf(activity) {
  const { activation, item, actor } = activity,
    later = item?.type === "spell" ? laterOf(activity) : null;
  if (later && "price" in later) return later.price || null;
  const type = castWith(activity, identifierOf(item)) ?? (activation?.type || null);
  if (type === "action" && (drinks(item) || identifierOf(item) === "boots-of-speed")) return "bonus";
  if (type === "action" && identifierOf(item) === "oil-of-etherealness") return "minute";
  if ((type === "action" || !type) && activity.type === "utility" && kindlesFast(actor, item)) return "bonus";
  // Its data has one attack, "special". The attack it adds as a Bonus Action: economy.mjs.
  if (type === "special" && identifierOf(item) === "scimitar-of-speed") return "action";
  return type === "action" && actor?.type === "npc" && BONUS.test(identifierOf(item) ?? "") ? "bonus" : type;
}

const cells = t => {
  const w = Math.max(1, Math.round(t.width ?? 1)),
    h = Math.max(1, Math.round(t.height ?? 1)),
    s = canvas.grid.size,
    { x, y } = spot(t),
    out = [];
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) out.push({ x: x + (i + 0.5) * s, y: y + (j + 0.5) * s });
  return out;
};
/** Feet between two tokens, edge to edge, elevation included. */
export function distance(a, b) {
  if (!a || !b || !canvas?.grid || a.parent !== b.parent) return null;
  let best = Infinity;
  for (const p of cells(a)) for (const q of cells(b)) best = Math.min(best, canvas.grid.measurePath([p, q]).distance);
  // A big creature reaches up from its shoulders, not from its feet.
  const unit = canvas.scene?.grid?.distance || 5,
    level = t => ({ z: (spot(t).elevation ?? 0) / unit, tall: heightOf(t) });
  return inFeet(Math.max(best, levelsApart(level(a), level(b)) * unit));
}

/** Is the token inside the area, here or at `position`? */
export function inside(token, region, position) {
  try {
    void region.polygonTree;
    return !!(position ? token.testInsideRegion(region, position) : token.testInsideRegion(region));
  } catch (err) {
    console.warn(`${ID} | area "${region?.name}" could not be read`, err);
    return false;
  }
}

/** Does `a` see `b`? Light, walls, senses and hiding all count. */
export function sees(a, b) {
  if (!a || !b || !canvas?.grid) return true;
  return look(a, b, distance(a, b) ?? 0).sees;
}

/** Roll data for a rule's formulas. */
export function rollData(actor, item, extra = {}) {
  const data = actor?.getRollData?.() ?? {},
    me = creature(actor);
  const base = { prof: actor?.system.attributes?.prof ?? 0 };
  const origin = extra.origin ? actorOf(extra.origin) : null;
  const o = origin ? creature(origin) : null;
  return {
    ...data,
    prof: data.prof ?? base.prof,
    sw: classValues(me?.classes),
    slot: 0,
    above: 0,
    spentDice: 0,
    level: data.details?.level || Math.ceil(data.details?.cr ?? 1),
    itemLevel: item?.system?.level ?? 0,
    spellLevel: item?.system?.level ?? item?.flags?.dnd5e?.spellLevel?.value ?? 0,
    ...extra,
    origin: o
      ? {
          ...classValues(o.classes),
          spellMod: origin.system.abilities?.[origin.system.attributes?.spellcasting]?.mod ?? 0,
          wis: origin.system.abilities?.wis?.mod ?? 0,
          dc: spellDC(origin)
        }
      : {}
  };
}
export async function evaluate(formula, data) {
  const roll = new Roll(String(formula), data);
  await roll.evaluate();
  return roll;
}

export function castable(item) {
  if (item.type !== "spell") return true;
  const s = item.system;
  if (s.level === 0) return true;
  if (item.hasLimitedUses && s.uses?.value > 0) return true;
  if ((s.method ?? s.preparation?.mode) === "spell" && !(s.prepared ?? s.preparation?.prepared)) return false;
  return slots(item.actor, s.level).length > 0;
}
/** Slots of at least `level` that are left: [{ key, level, value, pact }]. */
export function slots(actor, level = 1, { pact = false } = {}) {
  return Object.entries(actor?.system.spells ?? {})
    .map(([key, s]) => ({
      key,
      level: s.level ?? Number(key.match(/^spell(\d)$/)?.[1]),
      value: s.value ?? 0,
      pact: key === "pact"
    }))
    .filter(s => s.value > 0 && s.level >= level && (!pact || s.pact))
    .sort((a, b) => a.level - b.level);
}
export const itemNamed = (actor, names) => actor?.items?.find(i => [names].flat().includes(identifierOf(i)));
/** Highest slot level below `level` that has been spent: what a creature could get back. */
export const spentSlot = (actor, level) =>
  Object.entries(actor?.system.spells ?? {})
    .map(([key, s]) => ({
      key,
      level: s.level ?? Number(key.match(/^spell(\d)$/)?.[1]),
      left: (s.max ?? 0) - (s.value ?? 0)
    }))
    .filter(s => s.key !== "pact" && s.left > 0 && s.level < level && s.level <= 5)
    .sort((a, b) => b.level - a.level)[0] ?? null;
export const spellDC = (actor, activity) =>
  activity?.save?.dc?.value ?? actor?.system.attributes?.spell?.dc ?? 8 + (actor?.system.attributes?.prof ?? 2);
export const abilityDC = (actor, abilities) =>
  8 + (actor.system.attributes?.prof ?? 0) + Math.max(...abilities.map(a => actor.system.abilities?.[a]?.mod ?? 0));

const idsOf = activity => [...(activity.effects ?? [])].map(p => p._id);
/**
 * The one effect of an item that none of its activities gives, when it is plain that this one should. dnd5e's Net asks
 * for an effect it does not hold; its Blur and Potion of Heroism hold one that nothing asks for.
 */
export function strayEffect(item, activity) {
  const all = [...(item.system?.activities ?? [])],
    effects = [...(item.effects ?? [])],
    asked = new Set(all.flatMap(idsOf)),
    idOf = e => e.id ?? e._id;
  const [lone, ...others] = effects.filter(
    e => !e.transfer && !e.disabled && e.type !== "enchantment" && !asked.has(idOf(e))
  );
  if (!lone || others.length) return null;
  const wanted = [...(activity.effects ?? [])];
  if (wanted.length) return wanted.some(p => !p.uuid && !effects.some(e => idOf(e) === p._id)) ? lone : null;
  // Drunk or cast, and nothing else to do with it: the lasting effect it holds is what it gives.
  const plain = ["heal", "utility"].includes(activity.type) && ["spell", "consumable"].includes(item.type);
  return plain && all.length === 1 && lone.duration?.value ? lone : null;
}
