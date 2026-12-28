/** What the map shows under the mouse: the way there, and the odds. */
import { setting } from "../shared.mjs";
import { basicAttack, rangeOf } from "../foundry/aim.mjs";
import { tokenOf } from "../foundry/facts.mjs";
import { plan, movementOf, inFight } from "../foundry/walk.mjs";
import { drawLine, drawFrame, menuOpen, showBadge, cursor } from "./overlay.mjs";
import {
  session,
  client,
  allowed,
  acting,
  mayAct,
  length,
  clean,
  onBoard,
  selecting,
  placing,
  under,
  goalCell,
  overControl,
  walksOn
} from "./session.mjs";
import { verdict, isTarget, trace } from "./moves.mjs";
import { walksToTarget } from "./aiming.mjs";
import { hoverPlace } from "./place.mjs";

const PICKED = 0xffd34d,
  TARGET = 0xe0202c;
let badge = [];

export function clear() {
  const { aim } = session;
  if (session.shown !== null) clean(null, aim ? lookOf(aim.activity, aim.mode) : null);
}

export function hover(event) {
  // The menu keeps the way it is about on the map, even with the mouse over the menu itself.
  if (menuOpen()) return;
  if (session.place) return onBoard(event) ? hoverPlace(event) : undefined;
  const { aim, busy } = session,
    me = aim ? tokenOf(aim.activity.actor) : acting();
  const looking = setting("enabled") && onBoard(event) && !busy && !placing() && !event.buttons;
  if (!looking || !me || (!aim && !selecting())) return clear();
  const other = under(event),
    cell = goalCell(me, event),
    key = drawingKey(me, other, cell, aim);
  if (key === session.shown) return;
  clean(key, aim ? lookOf(aim.activity, aim.mode) : null);
  if (aim) {
    for (const token of aim.picks) drawFrame(token, PICKED);
    if (other) showTarget(event, me, other, aim.activity, { mode: aim.mode, walks: walksToTarget(aim) });
    return;
  }
  const activity = isTarget(me, other) ? basicAttack(me.actor, other) : null;
  if (activity) {
    cursor(lookOf(activity));
    showTarget(event, me, other, activity);
  } else if (!other && showsPath(me)) showPath(event, me, cell);
  // Outside a fight nothing is drawn: only the cursor says that a click walks.
  else if (!other && walksOn(me) && mayAct(me)) cursor("move");
}
/** The cursor for a use: a blade, a crosshair or a wand. */
export function lookOf(activity, mode) {
  if (activity.isSpell) return "spell";
  if (activity.type !== "attack" && !activity.attack) return "aim";
  return rangeOf(activity, mode).melee ? "melee" : "shoot";
}
/** The same key means the same drawing: nothing to do again. */
function drawingKey(me, other, cell, aim) {
  const where = other ? `${other.id}:${other.x},${other.y}` : `${cell.i},${cell.j}`;
  return `${me.id}|${me.x},${me.y}|${where}|${aim?.picks.length ?? ""}|${overControl()}`;
}
const showsPath = me =>
  inFight(me) && mayAct(me) && client("pathPreview") && (walksOn(me) || (allowed("groundClick", me) && !overControl()));

function showPath(event, me, cell) {
  const route = plan(me, { cell });
  if (!route || route.cells.length < 2) return cursor(route ? null : "no");
  const { limited, left, mode } = movementOf(me);
  trace(me, route);
  cursor(route.stop ? "move" : "far");
  const how = mode === "walk" ? "" : ` (${mode})`,
    lines = [length(route.feet) + how, limited && `${Math.round(left)} left this turn`].filter(Boolean);
  showBadge(event, lines, route.arrives ? "" : "no");
}

const FAR = ["Out of range", "Too far to reach this turn"];
/** The panel beside the mouse: chance to hit, chance of a critical, Armor Class, and the walk if one is needed. */
function showTarget(event, me, other, activity, { mode, walks = true } = {}) {
  const { way, view, reason } = verdict(me, other, activity, mode, { walks });
  const fights = inFight(me);
  if (fights && way.route && client("pathPreview")) {
    trace(me, way.route);
    drawFrame(other, TARGET);
  } else if (fights && other !== me && client("attackLine")) drawLine(me, other, reason ? "blocked" : view.state);
  else drawFrame(other, TARGET);
  if (reason) cursor(FAR.includes(reason) ? "far" : "no");
  const showOdds = !reason && (client("hitChance") === "all" || game.user.isGM);
  const stroll = way.feet ? `${session.aim ? "Click" : "Right-click"}: walks ${length(way.feet)} first` : null;
  badge = [...(reason ? [reason] : showOdds ? oddsLines(view, activity, other) : [other.name]), stroll].filter(Boolean);
  showBadge(event, badge, reason ? "no" : "");
}
function oddsLines({ chance, crit, ac, adv = [], dis = [], cover = null }, activity, other) {
  const what = activity.type === "save" ? "to fail the save" : "to hit";
  return [
    chance === null ? other.name : `${chance}% ${what}`,
    ac === null ? null : `Critical ${crit ?? "?"}%   AC ${ac}`,
    cover ? `${cover.bonus > 0 ? "+" : ""}${cover.bonus}: ${cover.label}` : null,
    adv.length && !dis.length ? `Advantage: ${adv.join(", ")}` : null,
    dis.length && !adv.length ? `Disadvantage: ${dis.join(", ")}` : null
  ];
}
