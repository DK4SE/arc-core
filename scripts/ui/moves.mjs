/** Walking and attacking from the map: get there first, then act. */
import { distance, tokenOf } from "../foundry/facts.mjs";
import { judge, rangeOf, basicAttack, isEnemy, remember } from "../foundry/aim.mjs";
import { plan, walk, inFight, pathsWork, centreOf } from "../foundry/walk.mjs";
import { walled } from "../foundry/sight.mjs";
import { client, allowed, mayAct, notYourTurn, length, keepTargeted } from "./session.mjs";
import { refuse } from "../foundry/tell.mjs";
import { drawPath, wipe } from "./overlay.mjs";
import { pickTargets } from "./aiming.mjs";

/** What it costs to get to a cell of the way, in words. */
const costTo = route => n => length(route.costs[n] * (canvas.scene.grid.distance || 5));
/** Show a way on the map, in place of the one shown before. Outside a fight nobody counts squares: nothing is drawn. */
export function trace(me, route) {
  wipe();
  if (inFight(me)) drawPath(route, centreOf, costTo(route), client("pathLook"));
}
/** Walk with the way still drawn, so everyone at this screen sees where the token is going. */
export async function follow(me, route) {
  trace(me, route);
  try {
    return await walk(me, route);
  } finally {
    wipe();
  }
}

/** Outside combat nobody counts feet: whoever attacks from afar walks up first. */
const isFree = me => !!me && !inFight(me);
/** How a use gets to its target: already there, by walking, or not at all. In combat only melee and touch walk. */
export function approach(me, other, activity, mode) {
  const range = rangeOf(activity, mode),
    free = isFree(me);
  // Nobody strikes through a wall: it walks around the corner. In a fight only for melee and touch.
  const hidden = (free || range.melee) && walled(me, other);
  if (!hidden && ((!range.melee && !free) || distance(me, other) <= range.near)) return { feet: 0 };
  const reach = Math.min(range.near, 300),
    sees = place => !walled(place, other),
    route = pathsWork() && mayAct(me) ? plan(me, { near: other, reach, sees }) : null;
  if (route?.arrives) return { route, feet: route.feet, reach: range.near };
  // No way there, or no squares to walk on: the range does not matter either.
  if (free) return { feet: 0 };
  return { route, feet: 0, reason: route ? "Too far to reach this turn" : "No way to reach it" };
}
/** The verdict on a target, as if the walk were already done. `walks: false` judges it from where the token stands. */
export function verdict(me, other, activity, mode, { walks = true } = {}) {
  const way = walks ? approach(me, other, activity, mode) : { feet: 0 };
  const view = judge(activity, other, { mode, free: isFree(me), ...(way.route?.arrives ? { feet: way.reach } : {}) });
  return { way, view, reason: way.reason ?? view.reason };
}
/** Walk up to the target. False when it could not get there (an Opportunity Attack can stop it). */
export async function close(me, other, activity, mode) {
  const way = approach(me, other, activity, mode);
  if (way.reason) {
    refuse(other, way.reason);
    return false;
  }
  return !way.route || ((await follow(me, way.route)) && distance(me, other) <= way.reach);
}

/** Use an activity on tokens already chosen. `aimed`: more beams of a higher slot are asked for on the map. */
export function strike(activity, tokens, { usage = {}, aimed = false, mode } = {}) {
  remember(activity);
  keepTargeted(tokenOf(activity.actor), tokens);
  const arc = {
    ...usage.arc,
    aimed,
    ...(mode ? { mode } : {}),
    targets: tokens.map(t => t.actor.uuid),
    pickMore: (beams, count) => pickTargets(beams, { count, repeat: true })
  };
  return activity.use({ ...usage, arc });
}
/** `walks: false`: a left click attacks from where the token stands, and never moves it. */
export async function attack(me, target, activity = basicAttack(me.actor, target), mode, { walks = true } = {}) {
  if (!activity) return;
  if (!mayAct(me)) return notYourTurn();
  if (walks && !(await close(me, target, activity, mode))) return;
  const { reason } = judge(activity, target, { mode, free: walks && isFree(me) }),
    hint = !walks && rangeOf(activity, mode).melee ? " Right-click it to walk up and attack." : "";
  if (reason) return refuse(target, reason, hint);
  return strike(activity, [target], { mode });
}

/** Does a left click on this creature attack it? A GM's clicks select tokens, unless the GM asks otherwise. */
export function clickAttacks(me, other) {
  if (!me || !other || !isEnemy(me, other) || !allowed("clickAttack", me)) return false;
  return (!game.user.isGM || client("gmClickAttack")) && !!basicAttack(me.actor, other);
}
/** Does this creature get the attack preview and the right-click menu? For the GM too. */
export const isTarget = (me, other) =>
  !!me && !!other && isEnemy(me, other) && (inFight(me) || client("clickAttack") === "always");

export async function moveTo(me, cell) {
  if (!mayAct(me)) return notYourTurn();
  const route = plan(me, { cell });
  if (!route) return refuse(me, "No way there");
  return route.stop ? follow(me, route) : refuse(me, "No movement left");
}
