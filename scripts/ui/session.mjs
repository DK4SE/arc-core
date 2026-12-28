/** What the mouse is doing right now, shared by aiming, menu, preview and events. And small questions about a click. */
import { ID, client, trace } from "../shared.mjs";
import { inFight, isTurnOf, cellAt, pathsWork } from "../foundry/walk.mjs";
import { wipe, hideBadge, cursor } from "./overlay.mjs";
import { readable } from "../foundry/units.mjs";

export const session = {
  /** A use waiting for targets: { activity, count, repeat, mode, picks, resolve }. */
  aim: null,
  /** A teleport waiting for its place: { token, far, resolve }. */
  place: null,
  /** The token that is walking or attacking. */
  busy: null,
  /** The last pointer event, to draw again without a move. */
  last: null,
  /** What is drawn now; null draws again on the next move. */
  shown: null,
  /** Which token of a pile Tab chose. */
  pileChoice: 0
};

export { client };
/** For settings that say "always", "in combat" or "never". */
export function allowed(key, me) {
  const mode = client(key);
  return mode === "always" || (mode === "combat" && inFight(me));
}

/** The one selected token this user owns. */
export function acting() {
  const chosen = canvas.tokens?.controlled ?? [];
  return chosen.length === 1 && chosen[0].document.isOwner ? chosen[0].document : null;
}
export const mayAct = me => !inFight(me) || isTurnOf(me) || game.user.isGM;
/** Is a click on the ground here an order to walk? A door and a note keep their own clicks. */
export const walksOn = me => allowed("groundWalk", me) && pathsWork() && !overControl();
/** Whom somebody chose or attacked stays targeted, with Foundry's own arrows around it. */
export function keepTargeted(me, tokens) {
  if (!client("keepTarget")) return;
  const ids = tokens.filter(t => t !== me && t?.parent === canvas.scene && t.object?.visible).map(t => t.id);
  if (ids.length) canvas.tokens?.setTargets?.(ids);
}
export const warn = text => void ui.notifications.warn(text);
export const notYourTurn = () => warn("It is not your turn.");
/** "35 ft", in the scene's units. */
export const length = value => `${readable(value)} ${canvas.scene.grid.units}`;

/** Take away what is drawn. `next` says what replaces it. */
export function clean(next = null, look = null) {
  hideBadge();
  wipe();
  cursor(look);
  session.shown = next;
}
/** One thing at a time: a second click while a token moves does not start another. */
export async function once(job) {
  if (session.busy) return;
  session.busy = acting() ?? true;
  clean();
  try {
    return await job();
  } catch (err) {
    console.error(`${ID} | mouse`, err);
    trace("ERROR while acting", err);
  } finally {
    session.busy = null;
    Hooks.callAll(`${ID}.changed`);
  }
}
export const changed = () => Hooks.callAll(`${ID}.changed`);

/* Where the mouse is */

export const onBoard = event => canvas.ready && event.target === canvas.app?.view;
/** Is the arrow in hand, and not a ruler or a brush? */
export function selecting() {
  const tool = ui.controls?.tool?.name ?? game.activeTool;
  return !!canvas.tokens?.active && (!tool || tool === "select");
}
/** Foundry is placing an area or a token, or planning a drag. */
export const placing = () =>
  [canvas.regions?._placementContext, canvas.tokens?._placementContext, canvas.tokens?._movementPlanningContext].some(
    Boolean
  );
export const point = event => canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
export const visible = token => !!token.actor && token.object?.visible !== false && (!token.hidden || game.user.isGM);

/** Tokens under the mouse, top one first. */
export function pile(event) {
  const p = point(event),
    s = canvas.grid.size;
  const covers = t => p.x >= t.x && p.y >= t.y && p.x < t.x + t.width * s && p.y < t.y + t.height * s;
  return [...(canvas.scene?.tokens ?? [])]
    .filter(t => visible(t) && covers(t))
    .sort((a, b) => (b.elevation ?? 0) - (a.elevation ?? 0) || (b.sort ?? 0) - (a.sort ?? 0));
}
export function under(event) {
  const tokens = pile(event);
  return tokens.length ? tokens[session.pileChoice % tokens.length] : null;
}
/** A big token puts its middle, not its corner, under the mouse. */
export function goalCell(me, event) {
  const cell = cellAt(point(event)),
    half = size => Math.floor((Math.max(1, Math.ceil(size)) - 1) / 2);
  return { i: cell.i - half(me.height), j: cell.j - half(me.width) };
}

/* Doors and notes have their own clicks */

const doorControls = () => canvas.controls?.doors?.children;
export const overControl = () => !!doorControls()?.some?.(d => d.hover) || !!canvas.notes?.hover;
/** A locked door under a player's mouse. GMs open doors Foundry's way. */
export function lockedDoor() {
  const wall = game.user.isGM ? null : doorControls()?.find?.(d => d.hover)?.wall?.document;
  return wall && wall.ds === CONST.WALL_DOOR_STATES.LOCKED ? wall : null;
}
