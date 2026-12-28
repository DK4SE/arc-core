/** Choosing targets on the map for a use that needs them. Nothing is spent until the choice is made. */
import { ID, setting, trace } from "../shared.mjs";
import { failed } from "../diagnostics.mjs";
import { need, mayNeed } from "../foundry/aim.mjs";
import { docOf, tokenOf } from "../foundry/facts.mjs";
import { inFight } from "../foundry/walk.mjs";
import { showBanner, hideBanner, cursor } from "./overlay.mjs";
import { session, client, clean, changed, once, pile } from "./session.mjs";
import { refuse } from "../foundry/tell.mjs";
import { strike, verdict, close } from "./moves.mjs";
import { hover, lookOf } from "./preview.mjs";
import { settle, levelsOf } from "./casting.mjs";
import { cancelPlace } from "./place.mjs";

/** Ask for targets. Resolves to token documents, or null when cancelled. */
export function pickTargets(activity, { count = 1, repeat = false, mode } = {}) {
  cancelAim();
  return new Promise(resolve => {
    session.aim = { activity, count, repeat, mode, picks: [], resolve };
    session.pileChoice = 0;
    cursor(lookOf(activity, mode));
    Hooks.callAll(`${ID}.targeting`, { activity, count, picks: [] });
    refresh();
    fold(activity.actor);
  });
}
/** The sheet of whoever aims, out of the way until the choice is made. */
let folded = [];
function fold(actor) {
  if (!client("sheetAway")) return;
  folded = [...(foundry.applications.instances?.values() ?? [])].filter(
    app => app.rendered && !app.minimized && [actor, actor?.token?.actor].includes(app.document)
  );
  for (const app of folded) app.minimize?.();
}
function unfold() {
  for (const app of folded.splice(0)) if (app.rendered && app.minimized) app.maximize?.();
}
/** Say where the choice stands, and draw what is under the mouse again. */
function refresh() {
  const { activity, picks, count } = session.aim;
  const progress = count > 1 ? `Choose targets: ${picks.length} of ${count}.` : "Choose a target.";
  showBanner(
    activity.item?.name ?? activity.name,
    `${progress}${count > 1 && picks.length ? " Enter to go." : ""} Right-click to cancel.`
  );
  session.shown = null;
  if (session.last) hover(session.last);
  changed();
}
function finishAim(result) {
  const { resolve } = session.aim;
  session.aim = null;
  unfold();
  hideBanner();
  clean();
  resolve(result);
  Hooks.callAll(`${ID}.targeting`, null, result ?? []);
  changed();
}
export function cancelAim() {
  cancelPlace();
  if (session.aim) finishAim(null);
}

/** Outside combat, choosing the one target of a use is also the order to walk up to it. */
export const walksToTarget = ({ activity, count }) => {
  const me = tokenOf(activity.actor);
  return count === 1 && !!me?.object && !inFight(me);
};
export function pick(token, event) {
  if (!token) return trace("clicked while aiming, no token there");
  const { aim } = session,
    { reason } = verdict(tokenOf(aim.activity.actor), token, aim.activity, aim.mode, {
      walks: walksToTarget(aim)
    });
  trace("target clicked", { target: token.name, reason: reason ?? null });
  // Shift is the way out when the map is wrong: a wall that should not be there, a special reach.
  if (reason && !event.shiftKey) return refuse(token, reason, " Hold Shift to choose it anyway.");
  const again = aim.picks.indexOf(token);
  if (again >= 0 && !aim.repeat) aim.picks.splice(again, 1);
  else aim.picks.push(token);
  aim.picks.stay = event.shiftKey;
  if (aim.picks.length >= aim.count) finishAim(aim.picks);
  else refresh();
}

/** Keys while aiming. True when the key was used. */
export function aimKey(event) {
  const { aim, last } = session,
    tokens = last ? pile(last) : [];
  if (event.key === "Escape") cancelAim();
  else if (event.key === "Enter" && aim.picks.length) finishAim(aim.picks);
  else if (event.key === "Tab" && tokens.length > 1) {
    session.pileChoice += event.shiftKey ? tokens.length - 1 : 1;
    session.shown = null;
    hover(last);
  } else return false;
  return true;
}

/** Hold a use that has no target yet, and start it again once it has. True when it was held. */
export function interceptUse(activity, usage) {
  const { targets, reaction, zone, noAim, allowed, quick, granted } = usage.arc ?? {},
    token = tokenOf(activity.actor);
  if (!client("aimMode") || targets || reaction || zone || noAim || !mayNeed(activity)) return false;
  if (!token?.object || token.parent !== canvas.scene) return false;
  trace("waiting for a target");
  // What was decided before stays decided: the slot, and going on although the rules do not allow it.
  const { cause, spell, consume } = usage;
  const again = {
    ...(cause ? { cause } : {}),
    ...(quick ? { ...(spell ? { spell } : {}), ...(consume ? { consume } : {}) } : {}),
    arc: { allowed, quick, granted }
  };
  aimAndUse(docOf(activity.uuid) ?? activity, again).catch(err => failed("while aiming", err));
  return true;
}
/** The last target of a Multiattack, while it is up and can be reached. */
function sameFoe({ keep, foe }, activity, mode) {
  if (!keep || !foe?.actor || foe.actor.statuses?.has("dead") || foe.actor.system.attributes?.hp?.value === 0)
    return null;
  const walks = walksToTarget({ activity, count: 1 }) || inFight(tokenOf(activity.actor));
  return verdict(tokenOf(activity.actor), foe, activity, mode, { walks }).reason ? null : [foe];
}
/** `memory`: { keep, foe } of a Multiattack. Its next attack goes to the same creature without another click. */
export async function aimAndUse(activity, usage = {}, mode, memory = {}) {
  if (!setting("enabled")) return activity.use(usage);
  usage = await settle(activity, usage);
  if (!usage) return null;
  const wanted = await need(activity, levelsOf(activity, usage));
  if (!wanted) return activity.use({ ...usage, arc: { ...usage.arc, noAim: true, ...(mode ? { mode } : {}) } });
  const again = wanted.count === 1 ? sameFoe(memory, activity, mode) : null,
    picks = again ?? (await pickTargets(activity, { ...wanted, mode }));
  if (!picks?.length) return null;
  [memory.foe] = picks;
  const goes = walksToTarget({ activity, count: wanted.count }) && !picks.stay;
  if (goes) {
    const walkUp = () => close(tokenOf(activity.actor), picks[0], activity, mode);
    // `once` keeps the mouse quiet while the token walks.
    if (!(await (session.busy ? walkUp() : once(walkUp)))) return null;
  }
  return strike(activity, picks, { usage, aimed: wanted.repeat, mode });
}
