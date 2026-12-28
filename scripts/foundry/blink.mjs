/** Teleporting: whoever plays the creature picks the place on the map, as far as the feature allows. */

import { nameOf } from "./log.mjs";
import { canvasFeet, spot } from "./units.mjs";

/** How the place is chosen: ui/place.mjs says it. `pick(token, far, title)` resolves to { x, y }, or null. */
export const chooser = { pick: null };
const ICON = "person-walking-dashed-line-arrow-right";

/**
 * @param {number} feet  how far it may go; Infinity for any distance
 * @returns {Promise<boolean>}  did it go anywhere? If not, the card says what is left to do by hand
 */
export async function blink(token, feet, log, { why = "" } = {}) {
  const { object } = token ?? {},
    who = token?.name ?? nameOf(token?.actor),
    by = why ? ` (${why})` : "",
    say = (text, more) => log.note(`${who} ${text}${by}`, ICON, more);
  // Its own player chooses, not whoever happens to carry this out.
  const player = game.users?.find?.(u => u.active && !u.isGM && token.actor?.testUserPermission?.(u, "OWNER"));
  if (!object || !token.isOwner || (player && player.id !== game.user.id)) {
    say(Number.isFinite(feet) ? `can teleport up to ${feet} ft` : "can teleport any distance");
    return false;
  }
  if (game.paused && !game.user.isGM) {
    say("cannot teleport while the game is paused");
    return false;
  }
  const { x, y, elevation = 0 } = spot(token),
    go = canvas.scene?.grid?.isSquare && chooser.pick ? byClick : byDrag,
    gone = await go(token, canvasFeet(feet), why || `${who}: teleport`);
  if (!gone) {
    say(gone === null ? "does not teleport: no place was chosen" : "does not teleport: Foundry stopped the movement");
    return false;
  }
  log.did({ op: "move", token: token.uuid, x, y, elevation, feet });
  say("teleports", { mark: [token.actor, "Teleported"] });
  return true;
}
/** Null when nobody chose a place, false when Foundry, or another module, did not let it go there. */
async function byClick(token, far, title) {
  const place = await chooser.pick(token, far, title);
  if (!place) return null;
  const waypoint = { ...place, action: "blink", snapped: true, explicit: true, checkpoint: true },
    done = await token.move([waypoint], { constrainOptions: { ignoreWalls: true } }),
    now = token._source ?? token;
  return done !== false || (now.x === place.x && now.y === place.y);
}
/** Without squares Foundry's own way is left: the token is dragged there, and it does not say so. */
async function byDrag(token, far) {
  if (!token.object.planMovement) return null;
  ui.notifications.info(`Drag ${token.name} to where it teleports. Escape to cancel.`);
  const plan = await token.object.planMovement({
    allowedActions: ["blink"],
    direct: true,
    maxDistance: far,
    preventDrop: true
  });
  return plan ? (await token.startMovement(plan.id)) !== false : null;
}
