/** Actions, attacks and Bonus Actions of a turn: reads the sheet for engine/economy.mjs, and writes down what was paid. */
import { setting } from "../shared.mjs";
import { payment, attacksPerAction, readMultiattack, remaining } from "../engine/economy.mjs";
import { act, markUsed, wasUsed, spentThisTurn, reactionReady } from "./authority.mjs";
import {
  activeEffects,
  creature,
  effectSource,
  featureOf,
  identifierOf,
  isMagic,
  itemNamed,
  priceOf
} from "./facts.mjs";
import { attacksBySpell, isMultiattack, planOf, speaksOf as names } from "./plans.mjs";

/** Features that make one of the game's actions a Bonus Action. */
const QUICKER = {
  "cunning-action": ["dash", "disengage", "hide"],
  "nimble-escape": ["disengage", "hide"],
  "monks-focus": ["dash", "disengage"],
  "step-of-the-wind": ["dash", "disengage"],
  "patient-defense": ["disengage"],
  "fast-hands": ["utilize", "door"],
  observant: ["search"],
  "boon-of-speed": ["disengage"]
};
/** What the extra action of Haste can be, besides one attack. */
const HASTY = ["dash", "disengage", "hide", "utilize", "door"];

export const fights = actor =>
  !!game.combat?.started && [...(game.combat.combatants ?? [])].some(c => c.actor?.uuid === actor?.uuid);
const counts = actor => setting("economy") && fights(actor);
const plain = item => String(item?.system?.description?.value ?? "").replace(/<[^>]+>/g, " ");
const bears = (actor, source) =>
  activeEffects(actor)
    .map(e => [e, effectSource(e)])
    .find(([, src]) => src.source === source && !src.concentration)?.[0] ?? null;

const multiattackOf = actor => {
  const item = actor.type === "npc" ? [...actor.items].find(i => /^multiattack/i.test(i.name)) : null,
    read = item ? readMultiattack(plain(item)) : null;
  return read?.attacks === Infinity ? { ...read, attacks: attacksBySpell(actor, item) ?? Infinity } : read;
};

/** What a creature has and has spent. */
function purse(actor) {
  const many = multiattackOf(actor);
  return {
    many,
    spent: spentThisTurn(actor),
    // A Multiattack of saves and nothing else still is one action.
    attacks: many ? Math.max(1, many.attacks) : attacksPerAction(creature(actor)),
    ownTurn: game.combat?.combatant?.actor?.uuid === actor.uuid,
    hasted: !!bears(actor, "haste"),
    slowed: !!bears(actor, "slow"),
    readied: bears(actor, "ready") ?? bears(actor, "guard"),
    reaction: reactionReady(actor)
  };
}
/** What an activity is to the action: one of its attacks, something in place of one, or the whole of it. */
function useOf(activity, { many, spent = [] }) {
  const { item, actor } = activity,
    isAttack = activity.type === "attack" && !isMagic(item);
  if (many) {
    const listed = [...actor.items].some(i => i.type === "weapon" && names(many.main, i));
    if (many.swaps && names(many.swaps, item)) return { swap: true, spell: activity.isSpell };
    if (many.uses && names(many.uses, featureOf(item))) return { part: many.times };
    // An attack that the Multiattack does not speak of is an action of its own.
    const attack = isAttack && (!listed || names(many.main, item));
    return { attack, spell: activity.isSpell, ...(attack ? { with: partOf(item) } : {}) };
  }
  const light = isAttack && item.type === "weapon" && !!item.system.properties?.has?.("lgt");
  return {
    attack: isAttack,
    swap: replacesAttack(item, actor),
    spell: activity.isSpell,
    light: light ? item.id : null,
    // One more attack with it on each turn, once the action is spent.
    bonus: isAttack && identifierOf(item) === "scimitar-of-speed" && spent.includes("action"),
    nick: light && nicks(actor, item)
  };
}
/** Which of the attacks of its Multiattack this one can be. Nothing when the text does not name it. */
function partOf(item) {
  const { ways = [] } = planOf([...item.actor.items].find(isMultiattack)) ?? {},
    ids = ways.map(steps =>
      steps.filter(s => s.attack).map(({ count, items }) => ({ count, items: items.map(i => i.id) }))
    );
  return ids.flat().some(s => s.items.includes(item.id)) ? { id: item.id, name: item.name, ways: ids } : undefined;
}
/** A flask of oil, a Breath Weapon, the end of a Quivering Palm, and the cantrips of those who mix them with their attacks. */
function replacesAttack(item, actor) {
  if (item.type !== "spell") return /\b(?:replace|forgo) one of (?:your|its|the) attacks\b/i.test(plain(item));
  if (item.system.level > 0) return false;
  return [...actor.items].some(
    i => ["war-magic", "extra-attack"].includes(identifierOf(i)) && /cantrip/i.test(plain(i))
  );
}
/** The mastery Nick on either of the two weapons. */
function nicks(actor, item) {
  if (!setting("masteries")) return false;
  const has = i => !!i?.system.masteryOptions?.some?.(m => m.value === "nick");
  return has(item) || [...actor.items].some(i => i.type === "weapon" && wasUsed(actor, `light-${i.id}`) && has(i));
}
/** Quickened Spell is chosen while casting: until then the spell may look as if there were no action for it. */
const canQuicken = ({ actor, isSpell }, who) =>
  isSpell && who.ownTurn && !!itemNamed(actor, "quickened-spell") && !who.spent.includes("bonus");

/** How this activity would be paid for now. Null when nothing is counted. */
export function costOf(activity) {
  const { actor } = activity;
  // Each attack of a Multiattack pays for itself: the first one takes the action.
  if (priceOf(activity) !== "action" || !counts(actor) || isMultiattack(activity.item)) return null;
  const who = purse(actor),
    pay = payment(useOf(activity, who), who);
  if (pay.refusal && canQuicken(activity, who)) delete pay.refusal;
  return { ...pay, readied: who.readied };
}
/** The same for an action without an item: "dash", "hide", "grapple"… `attack`: it takes the place of an attack. `bonus`: only a Bonus Action. */
export function costOfAction(actor, kind, { attack = false, bonus: only = false } = {}) {
  if (!counts(actor)) return null;
  const who = purse(actor);
  if (only && who.ownTurn && who.spent.includes("bonus"))
    return { how: null, marks: [], clear: [], refusal: "Its Bonus Action is already spent." };
  const bonus = only || Object.entries(QUICKER).some(([id, kinds]) => kinds.includes(kind) && itemNamed(actor, id));
  return { ...payment({ attack, bonus, haste: HASTY.includes(kind) }, who), readied: who.readied };
}

const SAID = {
  bonus: "as a Bonus Action",
  offhand: "extra attack with a Light weapon, as a Bonus Action",
  nick: "extra attack with a Light weapon, part of the action (Nick)",
  surge: "with the action of Action Surge",
  haste: "with the action of Haste",
  readied: "its readied action, as a Reaction"
};
/** Write down what was paid, as a cost: Undo gives it back. */
export async function charge(actor, pay, log = null) {
  if (!pay) return;
  // Paid first, written down after: without a log it is spent all the same.
  const paid = [];
  for (const key of pay.marks) paid.push(await markUsed(actor, key));
  for (const key of pay.clear) paid.push(await act("mark", { actor: actor.uuid, key, stamp: null }));
  for (const entry of paid) log?.paid(entry);
  if (pay.how === "readied" && pay.readied) {
    const over = await act("removeEffect", { uuid: pay.readied.uuid });
    log?.did(over);
  }
  if (SAID[pay.how]) log?.because(SAID[pay.how]);
}
/** Quickened Spell: a Bonus Action was paid instead, so the action comes back. */
export async function takeBackCharge(actor, pay, log) {
  for (const key of pay?.marks ?? []) log.did(await act("mark", { actor: actor.uuid, key, stamp: null }));
  for (const key of pay?.clear ?? []) log.did(await markUsed(actor, key));
}
/** Action Surge: one more action this turn. */
export const oneMoreAction = actor => markUsed(actor, "surge");

/** For action bars: is there an action left, and how many attacks of it. */
export function actionsLeft(actor) {
  if (!counts(actor)) return { action: !wasUsed(actor, "action"), attacks: 0, of: 1 };
  return remaining(purse(actor));
}
