/**
 * What ends a hold besides breaking free: whoever holds on is Incapacitated, or the two are no longer within its range.
 * "Until the beholder has the Incapacitated condition" is such a hold too, without hands.
 * And what a dead monster has swallowed is held by nobody.
 */
import { ID } from "../shared.mjs";
import { CANNOT_ACT } from "../engine/conditions.mjs";
import { act } from "./authority.mjs";
import { activeEffects, creature, distance, docOf, tokenOf } from "./facts.mjs";
import { happen } from "./happen.mjs";
import { nameOf } from "./log.mjs";
import { isMetric } from "./units.mjs";

const memory = effect => effect.flags?.[ID]?.effect ?? {},
  grips = effect => effect.statuses?.has("grappled"),
  swallowed = effect =>
    memory(effect).part === "attached" || (effect.statuses?.has("restrained") && effect.statuses.has("coverTotal"));
/** The holds of a creature on others, as { effect, target }. A spell that holds goes on without its caster. */
export const holdsOf = holder =>
  linksOf(holder, effect => (grips(effect) || swallowed(effect)) && docOf(memory(effect).item)?.type !== "spell");
function linksOf(holder, holds) {
  const found = [];
  for (const { actor } of [...(tokenOf(holder)?.parent?.tokens ?? [])]) {
    if (!actor || actor === holder) continue;
    for (const effect of activeEffects(actor))
      if (memory(effect).origin === holder.uuid && holds(effect))
        found.push({ effect, target: actor, token: tokenOf(actor) });
  }
  return found;
}
/** Does either of the two hold the other? */
export const inGrip = (one, other) =>
  [
    [one, other],
    [other, one]
  ].some(([holder, target]) => holdsOf(holder).some(h => h.target === target));
/** How many others than `target` it already holds with this item. */
export const heldWith = (holder, item, target) =>
  holdsOf(holder).filter(h => h.target !== target && grips(h.effect) && memory(h.effect).item === item.uuid).length;
/** Whom it clings to, as a darkmantle does. */
export const clingsTo = holder =>
  holdsOf(holder)
    .filter(h => memory(h.effect).part === "attached")
    .map(h => h.target);
/** Feet at which this hold still holds. */
function rangeOf(holder, effect) {
  const { item, activity } = memory(effect),
    source = docOf(item),
    ranges = [source?.system.range, docOf(activity)?.range].filter(Boolean),
    feet = ranges.map(r => (Number(r.reach ?? r.value) || 0) / (r.units === "m" || (!r.units && isMetric()) ? 0.3 : 1));
  return Math.max(5, creature(holder).reach, ...feet);
}
const release = (holder, over, why) =>
  happen("effectEnd", { actor: holder, title: "Hold" }, log =>
    log.step("moment", { when: "ended", actor: holder }, async () => {
      for (const { effect, target } of over)
        if (log.did(await act("removeEffect", { uuid: effect.uuid })))
          log.note(`${nameOf(target)} is free: ${why}`, "person-running", { mark: [target, "Free", true] });
    })
  );
/** "And drops that creature": the end of a Roc's Swoop. */
export async function dropHeld(holder, log) {
  for (const { effect, target } of holdsOf(holder).filter(h => grips(h.effect)))
    if (log.did(await act("removeEffect", { uuid: effect.uuid })))
      log.note(`${nameOf(holder)} drops ${nameOf(target)}`, "arrow-down");
}
/** `effect` has just come to `holder`: can it still hold on? */
export async function losesGrip(holder, effect) {
  if (!CANNOT_ACT.some(s => effect.statuses?.has(s))) return;
  const dead = [holder, effect].some(d => d.statuses?.has("dead")),
    byWill = linksOf(holder, effect => memory(effect).whileAble),
    over = [...holdsOf(holder).filter(h => grips(h.effect) || dead), ...byWill];
  if (over.length) await release(holder, over, `${nameOf(holder)} ${dead ? "is dead" : "can no longer hold on"}`);
}
/** Pushed or teleported away. Whoever simply walks may drag what it holds: that is for the table to move. */
export async function tornAway(token) {
  const { actor } = token,
    far = (holder, h) => distance(tokenOf(holder), h.token) > rangeOf(holder, h.effect),
    mine = holdsOf(actor).filter(h => grips(h.effect) && far(actor, h));
  if (mine.length) await release(actor, mine, "too far away");
  for (const effect of activeEffects(actor).filter(grips)) {
    const { origin, item } = memory(effect),
      holder = docOf(origin);
    if (!holder || holder === actor || !tokenOf(holder) || docOf(item)?.type === "spell") continue;
    const hold = { effect, target: actor, token };
    if (far(holder, hold)) await release(holder, [hold], "too far away");
  }
}
