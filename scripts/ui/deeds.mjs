/** Actions that are done to someone: choose who on the map, walk up, and do it. For the menu and for action bars. */
import { ID, book } from "../shared.mjs";
import { isEnemy, rangeOf } from "../foundry/aim.mjs";
import { basicAction, readyAt } from "../foundry/basic-actions.mjs";
import { inFight } from "../foundry/walk.mjs";
import { canvasFeet } from "../foundry/units.mjs";
import { mayAct, notYourTurn, once, warn } from "./session.mjs";
import { close } from "./moves.mjs";
import { cancelAim, pickTargets } from "./aiming.mjs";
import { pickSpot } from "./place.mjs";

/** Stands for any action with a reach of 5 feet. */
const TOUCH = { attack: { type: { value: "melee" } }, item: { type: "feat", system: {} }, range: {} };

/** An ally at 0 Hit Points that is still dying. */
export const needsHelp = (me, other) =>
  !!me &&
  !!other?.actor &&
  other !== me &&
  other.disposition === me.disposition &&
  other.actor.system.attributes?.hp?.value === 0 &&
  !["dead", "stable"].some(s => other.actor.statuses?.has(s));

export async function walkUpAnd(id, me, other) {
  if (!mayAct(me)) return notYourTurn();
  return (await close(me, other, TOUCH)) && basicAction(id, me, other);
}
/**
 * An action from a bar. What is done to someone asks for that creature first; while it waits, the state says
 * `aiming.activity.uuid` "arc-core.<id>". Help is for an enemy (the next attack on it has Advantage) and for an
 * ally at 0 Hit Points (Stabilize), as in the rules of 2024.
 */
export async function actOn(id, me) {
  const action = book.actions.get(id);
  if (!action || !me?.actor) return false;
  if (!mayAct(me)) return !!notYourTurn();
  if (action.on === "self") return once(() => basicAction(id, me));
  const helps = id === "help",
    type = helps ? "creature" : action.on === "fallen" ? "ally" : "enemy";
  const picks = await pickTargets({
    ...TOUCH,
    uuid: `${ID}.${id}`,
    name: action.label,
    item: { ...TOUCH.item, name: action.label },
    actor: me.actor,
    target: { affects: { type } }
  });
  if (!picks?.length) return false;
  const [other] = picks,
    does = helps && needsHelp(me, other) ? "stabilize" : id;
  if (does === "help" && !isEnemy(me, other))
    return !!warn(`${other.name}: Help is for an enemy to distract, or an ally at 0 Hit Points.`);
  return !!(await once(() => walkUpAnd(does, me, other)));
}
/** Ready this attack, one of weaponAttacks, for whoever comes to a place that is chosen on the map. */
export async function watchPlace(me, { activity, mode, name }) {
  if (!mayAct(me)) return !!notYourTurn();
  if (!inFight(me)) return !!warn("Ready is only for a fight.");
  if (!canvas.scene.grid.isSquare) return !!warn("Watching a place needs a map with squares.");
  cancelAim();
  const cell = await pickSpot(me, canvasFeet(rangeOf(activity, mode).far), `Ready: ${name ?? activity.item.name}`);
  return !!cell && !!(await once(() => readyAt(me, cell, { activity, mode, name })));
}
