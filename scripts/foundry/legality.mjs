/** What the rules do not allow, and what a use spends. The reasons themselves are rules: content/basics.mjs. */
import { setting, esc } from "../shared.mjs";
import { applicable } from "../engine/rules.mjs";
import { act, markUsed } from "./authority.mjs";
import { priceOf, usesSlot } from "./facts.mjs";
import { textOf } from "./demands.mjs";
import { clingsTo } from "./grips.mjs";
import { filled } from "./traits.mjs";
import { strip } from "../engine/reader.mjs";
import { candidates } from "./candidates.mjs";
import { costOf, costOfAction, charge } from "./economy.mjs";
import { ammunitionOf } from "./ammunition.mjs";
import { handsAgainst } from "./hands.mjs";
import { isMultiattack } from "./plans.mjs";

/** Why the rules say no. Whoever acts can go on anyway. */
export function refusals(activity) {
  if (!setting("legality")) return [];
  const rules = candidates({ self: activity.actor, activity, usedItem: activity.item });
  const reasons = applicable(rules, "beforeUse").map(c => c.rule.do.forbid);
  return [
    ...reasons,
    costOf(activity)?.refusal,
    // Outside a fight there is time to put something away.
    game.combat?.started ? handsAgainst(activity) : null,
    again(activity),
    astray(activity),
    empty(activity)
  ].filter(Boolean);
}
const empty = activity => (ammunitionOf(activity)?.out ? "No ammunition left for it." : null);
/** "While attached to a target, it can attack only the target." */
function astray({ actor, item, type }) {
  if (type !== "attack" || actor?.type !== "npc" || !/\bcan attack only the target\b/i.test(strip(filled(item))))
    return null;
  const held = clingsTo(actor),
    aimed = [...(game.user?.targets ?? [])].map(t => t.actor);
  if (!held.length || !aimed.length || aimed.every(a => held.includes(a))) return null;
  return `It clings to ${held[0].name}, and can attack nobody else.`;
}

/**
 * "It can't take this action again until the start of its next turn", as many Legendary Actions say.
 * A stamp is the combat and the turn it was used in, as one number that only grows.
 */
const stampOf = ({ id }, round, turn) => ({ id, at: round * 1000 + turn });
function lastStart(actor) {
  const { combat } = game,
    mine = combat?.started ? combat.turns.findIndex(c => c.actor?.uuid === actor.uuid) : -1;
  if (mine < 0) return null;
  return stampOf(combat, combat.turn >= mine ? combat.round : combat.round - 1, mine);
}
const keyOf = item => `again-${item.id}`;
function again({ actor, item }) {
  if (actor?.type !== "npc" || !textOf(item).again) return null;
  const since = lastStart(actor),
    [id, at] = String(actor.flags?.["arc-core"]?.counts?.[keyOf(item)] ?? "").split(":");
  return since && id === since.id && Number(at) >= since.at ? `${item.name}: not again before its next turn.` : null;
}
async function remember({ actor, item }, log) {
  if (actor?.type !== "npc" || !textOf(item).again || !lastStart(actor)) return;
  const { id, at } = stampOf(game.combat, game.combat.round, game.combat.turn);
  log?.paid(await act("count", { actor: actor.uuid, key: keyOf(item), value: `${id}:${at}` }));
}

/**
 * Pay for an action that needs no item. Asks first when there is nothing left to pay with.
 * @returns {Promise<Function|null>}  writes the cost in a log, once the action happens. Null: it was given up
 */
export async function afford(actor, title, kind, how) {
  const pay = costOfAction(actor, kind, how);
  if (pay?.refusal && setting("legality") && !(await confirmAnyway(title, [pay.refusal]))) return null;
  return log => charge(actor, pay, log);
}

/** Goes on when a hand is free, outside a fight, or when the person says so. */
export const handOrAsk = async (title, reason) =>
  !reason || !game.combat?.started || !setting("legality") || confirmAnyway(title, [reason]);
export async function confirmAnyway(title, reasons) {
  const list = reasons.map(reason => `<li>${esc(reason)}</li>`).join("");
  return !!(await foundry.applications.api.DialogV2.confirm({
    window: { title },
    classes: ["arc-core"],
    rejectClose: false,
    content: `<ul>${list}</ul><p>Use it anyway?</p>`
  }));
}

/**
 * What a use spends, remembered for this turn. Written in `log` as a cost, for Undo.
 * `outside`: a Reaction or another feature brings it, so it does not take the action.
 * @returns how the action was paid (engine/economy.mjs), or null
 */
export async function spend(activity, log = null, { outside = false } = {}) {
  const { actor } = activity,
    price = priceOf(activity),
    pay = outside ? null : costOf(activity),
    // A Multiattack brings attacks that pay for themselves: the first one takes the action.
    free = outside || isMultiattack(activity.item),
    keys = ["action", "reaction", "bonus"].filter(key => key === price && !(key === "action" && free));
  if (usesSlot(activity)) keys.push("slot");
  for (const key of keys.filter(key => key !== "action" || !pay)) {
    const entry = await markUsed(actor, key);
    log?.paid(entry);
  }
  await charge(actor, pay, log);
  await remember(activity, log);
  return pay;
}
