/**
 * The mouse, with one token selected. This file only decides who gets a click:
 *   while aiming   left click picks a target; right click or Escape cancels        aiming.mjs
 *   teleporting    right click goes to that square; Escape cancels                 place.mjs
 *   left click     on the ground: walk there. On an enemy within reach: attack     moves.mjs
 *   right click    the menu of a creature, or of the ground                        menu.mjs
 *   moving         the way and the odds                                            preview.mjs
 *   an area        whom it catches, and at what height                             areas.mjs
 * A click is taken from Foundry only when it is going to do something here. Dragging and selecting stay Foundry's.
 */
import { listen } from "../entrance.mjs";
import { ID, setting } from "../shared.mjs";
import { failed } from "../diagnostics.mjs";
import { stop } from "../foundry/walk.mjs";
import { tryDoor } from "../foundry/stunts.mjs";
import { registerAnchors } from "./anchors.mjs";
import { closeMenu, menuOpen, menuHas, moveBadge } from "./overlay.mjs";
import {
  session,
  client,
  acting,
  once,
  changed,
  goalCell,
  onBoard,
  keepTargeted,
  selecting,
  placing,
  under,
  lockedDoor,
  walksOn,
  clean
} from "./session.mjs";
import { pick, cancelAim, aimKey } from "./aiming.mjs";
import { choosePlace, cancelPlace, registerPlaces } from "./place.mjs";
import { attack, clickAttacks, moveTo } from "./moves.mjs";
import { rightClick, hasMenu } from "./menu.mjs";
import { hideWatch } from "./watch.mjs";
import { hover, clear } from "./preview.mjs";
import { areaKey, areaTick, forgetArea, registerAreas } from "./areas.mjs";

const LEFT = 0,
  RIGHT = 2,
  /** A hand is never quite still: this many pixels are not a drag. */
  STILL = 6,
  /** Nor is one that is already on its way to the next place: a quick press may slip this far and be a click. */
  SLIP = 24,
  LONG_PRESS = 400;
const plain = event => !["shiftKey", "ctrlKey", "metaKey", "altKey"].some(key => event[key]);
/** Shift may be down before the click as well: it brings the attacks into the menu of a creature. */
const forMenu = (event, me) =>
  !["ctrlKey", "metaKey", "altKey"].some(key => event[key]) && (!event.shiftKey || hasMenu(me, under(event)));
/** What a button went down on, kept until it comes up. */
const pressOf = event => ({ event, me: acting() });
/** Did the same button come up in the same place? Then it was a click. */
const wayBetween = (a, b) => Math.max(Math.abs(b.clientX - a.clientX), Math.abs(b.clientY - a.clientY));
const isClick = ({ event: before }, after) => before.button === after.button && wayBetween(before, after) <= STILL;
/** A quick left click that slipped, on the ground or on one and the same creature. */
const slipped = (begun, after) =>
  begun.event.button === LEFT &&
  after.button === LEFT &&
  !wasLong(begun, after) &&
  plain(after) &&
  wayBetween(begun.event, after) <= SLIP &&
  under(begun.event) === under(after);
const wasLong = ({ event: before }, after) => after.timeStamp - before.timeStamp > LONG_PRESS;
const take = event => {
  event.stopImmediatePropagation();
  event.preventDefault();
};
const TYPING = "input, textarea, select, [contenteditable=true], prose-mirror, code-mirror";

/** The menu goes, and the way it had drawn goes with it. */
function putMenuAway() {
  closeMenu();
  clean();
}

let press = null,
  frame = null,
  /** The press that only put the menu away is no order to walk. */
  dismissed = false;

function onDown(event) {
  dismissed = menuOpen() && !menuHas(event.target);
  if (dismissed) putMenuAway();
  press = null;
  if (!setting("enabled") || !onBoard(event) || placing() || ![LEFT, RIGHT].includes(event.button)) return;
  // Another module may want this very click: returning false from the hook takes it.
  if (
    !session.aim &&
    !session.place &&
    Hooks.call(`${ID}.claimClick`, event, { token: acting(), target: under(event) }) === false
  )
    return take(event);
  press = pressOf(event);
  if (session.aim || session.place || ours(event, press.me)) take(event);
}
/** Would Foundry do something else with this press? Then it must not see it. */
function ours(event, me) {
  if (event.button === RIGHT) return selecting() && forMenu(event, me) && hasMenu(me, under(event));
  if (!me) return false;
  if (plain(event) && lockedDoor()) return true;
  if (!selecting()) return false;
  return !event.shiftKey && !event.metaKey && clickAttacks(me, under(event));
}

function onUp(event) {
  const begun = press;
  press = null;
  if (!begun || !onBoard(event) || placing()) return;
  const slip = !isClick(begun, event);
  if (slip && !slipped(begun, event)) return;
  if (session.place) {
    take(event);
    // A place to go to takes the right button, one to watch the left.
    const { spot } = session.place;
    if ((event.button === RIGHT) !== !!spot) choosePlace(event);
    else if (spot) cancelPlace();
    return;
  }
  if (session.aim) {
    take(event);
    return event.button === RIGHT ? cancelAim() : pick(under(event), event);
  }
  if (!selecting()) return;
  // Foundry may release the token on this very click, so use the one selected when it began.
  const me = acting() ?? begun.me;
  // Its frame for selecting, which opens after 10 pixels, caught somebody else.
  if (slip && canvas.tokens.controlled.length && acting() !== begun.me) return;
  if (event.button === LEFT && !wasLong(begun, event)) {
    if (me) return leftClick(event, me);
    return aimAt(event, me, under(event));
  }
  if (event.button === RIGHT && forMenu(event, me) && !session.busy) return rightClick(event, me);
}
/** Whoever is sent somewhere stays selected: Foundry lets go of it on a click on the ground, or with an empty frame. */
function keepSelected(me) {
  if (!canvas.tokens.controlled.length) me.object?.control?.();
}
function leftClick(event, me) {
  if (session.busy) {
    keepSelected(me);
    return stop(session.busy);
  }
  const other = under(event),
    door = !other && plain(event) && lockedDoor();
  if (door) {
    take(event);
    return once(() => tryDoor(me, door));
  }
  if (!event.shiftKey && !event.metaKey && clickAttacks(me, other))
    return once(() => attack(me, other, undefined, undefined, { walks: false }));
  if (!other && !dismissed && plain(event) && walksOn(me)) {
    keepSelected(me);
    return once(() => moveTo(me, goalCell(me, event)));
  }
  aimAt(event, me, other);
}
/** A click on somebody who cannot be selected targets it. Alt, Shift and the like keep what Foundry does with them. */
function aimAt(event, me, other) {
  if (other && !other.isOwner && plain(event)) keepTargeted(me, [other]);
}

function onMove(event) {
  session.last = event;
  moveBadge(event);
  frame ??= requestAnimationFrame(() => {
    frame = null;
    try {
      hover(session.last);
    } catch (err) {
      failed("on hover", err);
    }
  });
}

function onKey(event) {
  if (event.target?.closest?.(TYPING)) return;
  const escape = event.key === "Escape";
  if (escape && menuOpen()) putMenuAway();
  else if (escape && session.place) cancelPlace();
  else if (session.aim) {
    if (!aimKey(event)) return;
  } else if (escape && session.busy) stop(session.busy);
  else if (!areaKey(event)) return;
  take(event);
}

/** Put everything away. */
export function dismiss() {
  cancelAim();
  closeMenu();
  clear();
}

/** The turn of one of this person's creatures is over: whom it aimed at is no longer marked. */
function letGo(fighter) {
  if (!client("releaseTargets") || !fighter?.isOwner || (game.user.isGM && fighter.hasPlayerOwner)) return;
  if (game.user.targets.size) canvas.tokens?.setTargets?.([]);
}
export function registerPointer() {
  registerPlaces();
  registerAnchors();
  registerAreas();
  listen("combatTurnChange", (combat, prior) => letGo(combat.combatants.get(prior.combatantId)));
  const safe = handler => event => {
    try {
      return handler(event);
    } catch (err) {
      failed("on click", err);
    }
  };
  // Listening on the document, in the capture phase, sees a click before the map does.
  document.addEventListener("pointerdown", safe(onDown), true);
  document.addEventListener("pointerup", safe(onUp), true);
  document.addEventListener("pointermove", onMove, { capture: true, passive: true });
  document.addEventListener(
    "contextmenu",
    event => {
      if ((session.aim || session.place) && onBoard(event)) event.preventDefault();
    },
    true
  );
  document.addEventListener("keydown", safe(onKey), true);

  const watchAreas = () => {
    canvas.app.ticker.remove(areaTick);
    canvas.app.ticker.add(areaTick);
  };
  listen("canvasReady", watchAreas);
  if (canvas?.ready) watchAreas();
  listen("canvasTearDown", () => {
    dismiss();
    hideWatch();
    forgetArea();
  });
  for (const hook of ["controlToken", "updateCombat", "updateToken", "updateActor", "deleteCombat"])
    listen(hook, () => {
      if (!session.busy) session.shown = null;
      changed();
    });
}
