/**
 * Choosing a place on the map: where a teleport goes, with a right click, as every way of moving does. Or a place to
 * watch, with a left click, as for a target.
 */
import { chooser } from "../foundry/blink.mjs";
import { cellAt, footOf, lieOf } from "../foundry/walk.mjs";
import { showBanner, hideBanner, showBadge, drawLeap, cursor } from "./overlay.mjs";
import { session, point, clean, changed, length, warn } from "./session.mjs";

/** Resolves to { x, y } for the token, or null when given up. `far`: in the scene's units. */
function pickPlace(token, far, title) {
  cancelPlace();
  return new Promise(resolve => {
    session.place = { token, far, resolve };
    const reach = Number.isFinite(far) ? ` within ${length(far)}` : "";
    showBanner(title, `Right-click a free square${reach} to go there. Escape to cancel.`);
    cursor("move");
    session.shown = null;
    if (session.last) hoverPlace(session.last);
    changed();
  });
}
/** Resolves to the cell { i, j } to watch, or null. The squares around it are shown, for they count too. */
export function pickSpot(token, far, title) {
  cancelPlace();
  return new Promise(resolve => {
    session.place = { token, far, resolve, spot: true };
    showBanner(
      title,
      "Click the place to watch, such as a doorway. The squares around it count too. Right-click to cancel."
    );
    cursor("aim");
    session.shown = null;
    if (session.last) hoverPlace(session.last);
    changed();
  });
}
function finish(result) {
  const { resolve } = session.place;
  session.place = null;
  hideBanner();
  clean();
  resolve(result);
  changed();
}
export function cancelPlace() {
  if (session.place) finish(null);
}

/** The square to watch under the mouse. */
function watchedAt(event) {
  const { token, far } = session.place,
    cell = cellAt(point(event)),
    size = canvas.grid.size,
    foot = footOf(token),
    from = { x: foot.j * size, y: foot.i * size },
    feet = canvas.grid.measurePath([from, { x: cell.j * size, y: cell.i * size }]).distance;
  return {
    place: { x: (cell.j - 1) * size, y: (cell.i - 1) * size, width: 3, height: 3 },
    cell,
    feet,
    reason: feet > far + 0.01 ? "Too far" : null
  };
}
/** The square under the mouse, for the middle of a big token, and what speaks against it. */
function spotAt(event) {
  const { token, far } = session.place,
    foot = footOf(token),
    size = canvas.grid.size,
    under = cellAt(point(event)),
    half = n => Math.floor((n - 1) / 2),
    cell = { i: under.i - half(foot.h), j: under.j - half(foot.w) },
    place = { x: cell.j * size, y: cell.i * size },
    from = { x: foot.j * size, y: foot.i * size },
    feet = canvas.grid.measurePath([from, place]).distance;
  const reason =
    place.x === from.x && place.y === from.y
      ? "It is there already"
      : feet > far + 0.01
        ? "Too far"
        : lieOf(token, cell).free
          ? null
          : "Somebody is there";
  return { place, feet, reason };
}
export function hoverPlace(event) {
  const { token, spot } = session.place,
    { place, feet, reason } = (spot ? watchedAt : spotAt)(event),
    key = `place|${place.x},${place.y}`;
  if (key === session.shown) return;
  clean(key, reason ? "no" : spot ? "aim" : "move");
  drawLeap(token, { width: token.width, height: token.height, ...place }, !reason);
  showBadge(event, [length(feet), reason], reason ? "no" : "");
}
/** Shift is the way out when the map is wrong, as it is for targets. */
export function choosePlace(event) {
  if (session.place.spot) {
    const { cell, reason } = watchedAt(event);
    return reason ? warn(`${reason}.`) : finish(cell);
  }
  const { place, reason } = spotAt(event);
  if (reason && !event.shiftKey) return warn(`${reason}. Hold Shift to go there anyway.`);
  finish(place);
}

export const registerPlaces = () => {
  chooser.pick = pickPlace;
};
