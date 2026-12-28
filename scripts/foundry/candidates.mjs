/**
 * Which rules could matter to a creature at a moment, each with the facts its `if` looks at.
 * A candidate: { identifier, name, img, rule, item, effect, src, actor, ctx }
 */
import { ID, book, setting } from "../shared.mjs";
import { CANNOT_ACT } from "../engine/conditions.mjs";
import { readRules } from "../engine/reader.mjs";
import { spentThisTurn, spentLastTurn } from "./authority.mjs";
import {
  activeEffects,
  activityFacts,
  actorOf,
  castable,
  creature,
  distance,
  docOf,
  effectSource,
  identifierOf,
  sees,
  tokenOf
} from "./facts.mjs";
import { apart } from "./planes.mjs";
import { pierces, walled } from "./sight.mjs";
import { onSaveOf, traitsOf, filled } from "./traits.mjs";
import { magicNamed } from "../content/magic-items.mjs";

/* The facts */

/** What conditions.mjs reads. `feet` replaces the real distance: "as if already there". */
export function context({ self, other = null, activity = null, roll = null, mode, ability, feet = null }) {
  const mine = tokenOf(self),
    theirs = tokenOf(other),
    used = activityFacts(activity, { mode, ability });
  // The text knows better than the form.
  if (used && activity.type === "save") used.halves = onSaveOf(activity) === "half" && used.damageTypes.length > 0;
  return {
    self: creature(self),
    other: creature(other),
    roll,
    activity: used,
    distance: feet ?? distance(mine, theirs),
    ...neighbours(mine, theirs),
    spent: spentThisTurn(self),
    spentBefore: spentLastTurn(self),
    sees: sees(mine, theirs),
    seenByOther: sees(theirs, mine),
    pierced: pierces(theirs, feet ?? distance(mine, theirs) ?? 0),
    combat: combatFacts(self, other)
  };
}
function neighbours(mine, theirs) {
  const others = [...(mine?.parent?.tokens ?? [])].filter(
    t => t.actor && t !== mine && !t.hidden && !apart(t.actor, mine.actor)
  );
  const down = t => CANNOT_ACT.some(s => t.actor.statuses?.has(s)),
    ally = t => t.disposition === mine.disposition;
  return {
    allies: others.filter(ally).map(t => ({
      uuid: t.actor.uuid,
      incapacitated: down(t),
      toSelf: distance(mine, t),
      toOther: theirs ? distance(t, theirs) : Infinity
    })),
    enemyInMelee: others.some(t => !ally(t) && !down(t) && distance(mine, t) <= 5 && sees(t, mine)),
    enemyGrappled: others.some(t => !ally(t) && t.actor.statuses?.has("grappled") && distance(mine, t) <= 5)
  };
}
function combatFacts(self, other) {
  const combat = game.combat,
    fighter = actor => actor && combat?.combatants?.find(c => c.actor?.uuid === actor.uuid);
  const active = !!combat?.started && !!fighter(self),
    theirs = fighter(other);
  return {
    active,
    round: combat?.round ?? 0,
    ownTurn: active && combat.combatant?.actor?.uuid === self.uuid,
    otherActed: theirs ? combat.round > 1 || combat.turns.indexOf(theirs) <= combat.turn : undefined
  };
}

/* The rules of one item */

const readerCache = new WeakMap();
function readDescription(item) {
  const html = item.system?.description?.value ?? "",
    cached = readerCache.get(item);
  if (cached?.html === html) return cached.found;
  // "the [[lookup @target.affects.special]] from the dragon": part of the sentence is in the data.
  const rules = readRules(html.includes("[[lookup") ? filled(item, html) : html),
    traits = traitsOf(item),
    found = { rules: [...rules, ...traits], from: rules.length || traits.length ? "description" : null };
  readerCache.set(item, { html, found });
  return found;
}
/** Our tables about what characters have. Those of other modules may be about anything. */
const FOR_CHARACTERS = new Set(["damage", "defence", "effects", "phb", "classes", "feats", "spells", "more", "magic"]),
  STAT_BLOCK = /\b(?:trigger|response|failure|hit) ?:|\bsaving throw ?:|\[\[\/attack/i,
  // A vampire that turns to mist, and a Warlock that vanishes.
  NAMESAKES = new Set(["misty-escape"]);
/** The Shield on an arm is not the spell. The Web of a giant spider is not the spell, nor the Riposte of a pirate the maneuver: their own words count. */
function isNamesake(item, identifier) {
  if (item.type === "equipment") return book.get(identifier).some(rule => rule.spend?.spell);
  if (item.type !== "feat" || item.actor?.type !== "npc" || identifier === "parry") return false;
  if (NAMESAKES.has(identifier)) return true;
  const text = (item.system?.description?.value ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  return STAT_BLOCK.test(text) && book.get(identifier).every(rule => FOR_CHARACTERS.has(rule.source));
}
/** Written on the item, then the rule book, then the text reader. The first that has something wins. */
export function rulesFor(item, identifier = identifierOf(item)) {
  // An effect such as "Vexed" keeps its own rules, whatever weapon caused it.
  const same = !!item && identifierOf(item) === identifier,
    { rules: own, behavesLike } = (same && item.flags?.[ID]) || {};
  if (Array.isArray(own)) return { rules: own.filter(Boolean), from: "item" };
  if (behavesLike && book.has(behavesLike))
    return { rules: book.get(behavesLike), from: `behaves like ${behavesLike}` };
  if (book.has(identifier) && !(same && isNamesake(item, identifier)))
    return {
      rules: book.get(identifier),
      from: book.off.has(identifier) ? "the rule book, switched off" : "rule book"
    };
  const magic = same ? magicNamed(item) : null;
  if (magic && book.has(magic)) return { rules: book.get(magic), from: "rule book" };
  return same && setting("textReader") ? readDescription(item) : { rules: [], from: null };
}

/* The candidates */

/**
 * @param {object} args  { self, other, activity, roll, usedItem, mode, ability, feet }
 * `unready` hears of the rules of things that are not worn, held, attuned or prepared.
 */
export function candidates({ usedItem = null, unready = null, ...args }) {
  const { self, other } = args;
  if (!self) return [];
  const base = context(args);
  /** The rules of `item` that `holder` carries. */
  const held = (holder, item, identifier, extra = {}) =>
    // An effect read from a text brings its rules itself.
    (extra.src?.rules ?? rulesFor(item, identifier).rules)
      .filter(rule => (rule.holder ?? "item") === holder)
      .map(rule => ({
        identifier,
        name: rule.label ?? item?.name ?? extra.name ?? identifier,
        img: item?.img,
        rule,
        item,
        actor: self,
        effect: extra.effect,
        src: extra.src,
        ctx: {
          ...base,
          carriesEffect: carriesEffect(item),
          usesSpent: Number(item?.system?.uses?.spent) > 0,
          chosen: chosenWith(item),
          ...extra.ctx
        }
      }));
  const fromEffect = (holder, effect, src) => {
    const origin = creature(actorOf(src.origin)),
      facts = {
        origin: src.origin,
        originSide: origin?.side,
        originFeatures: origin?.features,
        // Asked by few rules, and walls take time to measure.
        outOfSight: () => walled(tokenOf(self), tokenOf(actorOf(src.origin)))
      };
    return held(holder, docOf(src.item), src.source, {
      name: effect.name,
      effect,
      src,
      ctx: { ...facts, effectName: effect.name, bareEffect: !changesOf(effect).length }
    });
  };

  const carried = [...(self.items ?? [])];
  if (unready)
    for (const item of carried.filter(i => !ready(i)))
      for (const rule of rulesFor(item).rules)
        if ((rule.holder ?? "item") === "item" && (item.type !== "spell" || rule.ask))
          unready({ identifier: identifierOf(item), name: rule.label ?? item.name, rule });
  const onSheet = carried
    .filter(ready)
    .flatMap(item => held("item", item, identifierOf(item)))
    // A spell on the sheet only offers what it lets you do yourself; its lasting rules need the effect.
    .filter(c => c.item.type !== "spell" || c.rule.ask);
  // Heroic Inspiration is a rule of the game, not an item.
  const inspired = self.system.attributes?.inspiration
    ? held("item", null, "heroic-inspiration", { name: "Heroic Inspiration" })
    : [];
  const effects = sources(self).flatMap(([effect, src]) =>
    fromEffect(src.concentration ? "concentration" : "effect", effect, src)
  );
  const marks = sources(other)
    .filter(([, src]) => src.origin === self.uuid && !src.concentration)
    .flatMap(([effect, src]) => fromEffect("mark", effect, src));
  const used = usedItem && attuned(usedItem) ? held("use", usedItem, identifierOf(usedItem)) : [];
  const everyone = book.everyone.map(rule => ({
    identifier: "everyone",
    name: rule.label,
    rule,
    item: null,
    actor: self,
    ctx: base
  }));
  return withoutCopies([...onSheet, ...inspired, ...effects, ...marks, ...used, ...everyone]);
}
export const sources = actor => activeEffects(actor).map(effect => [effect, effectSource(effect)]);
/** Monsters attune to nothing: what they carry works. */
const attuned = ({ system, actor }) => system?.attunement !== "required" || !!system.attuned || actor?.type === "npc";
/** Is the item in use: worn, held, attuned, prepared? */
export function ready(item) {
  if (item.type === "spell") return castable(item);
  if (!["weapon", "equipment"].includes(item.type)) return true;
  return !!item.system.equipped && attuned(item);
}
const changesOf = effect => effect.system?.changes ?? effect.changes ?? [];
/** Does the item bring its own passive effect? Then dnd5e already does the arithmetic. */
export const carriesEffect = item =>
  [...(item?.effects ?? [])].some(e => e.transfer && !e.disabled && changesOf(e).length > 0);
/** What was picked when the item was gained ("dr:fire"), and the words of its name: "Elemental Adept (Fire)". */
function chosenWith(item) {
  const steps = [...(item?.system?.advancement?.values?.() ?? [])],
    picks = steps.flatMap(({ value }) => (value?.chosen?.[Symbol.iterator] ? [...value.chosen] : []));
  return [...picks.map(key => String(key).split(":").at(-1)), ...(item?.name?.toLowerCase().match(/[a-z]+/g) ?? [])];
}
/** The same effect twice (concentration plus the applied effect, or two copies) counts once. */
function withoutCopies(list) {
  const seen = new Set();
  return list.filter(c => {
    if (!c.effect) return true;
    const key = `${c.identifier}|${c.src.origin}|${JSON.stringify(c.rule)}`,
      fresh = !seen.has(key);
    seen.add(key);
    return fresh;
  });
}

/** The other creatures on its scene that are on its side. */
export function alliesOf(actor) {
  const mine = tokenOf(actor);
  return othersOf(actor)
    .filter(t => t.disposition === mine.disposition)
    .map(t => t.actor);
}
/** Tokens of every other creature on its scene. */
export function othersOf(actor) {
  const mine = tokenOf(actor);
  return [...(mine?.parent?.tokens ?? [])].filter(
    t => t.actor && t !== mine && !t.hidden && !apart(t.actor, mine.actor)
  );
}
/** Is `ally` as near to the creature it would help as the rule asks? Another ally nearby does not count. */
export const guards = (ally, target, c) =>
  !c.rule.if?.allyNearSelf || distance(tokenOf(ally), tokenOf(target)) <= c.rule.if.allyNearSelf;
