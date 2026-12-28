/** Right click: on a creature, what can be done to it; on the ground, how to get there. Alt keeps Foundry's own buttons. */
import { ID, book } from "../shared.mjs";
import { weaponAttacks, unarmedAttack, isEnemy } from "../foundry/aim.mjs";
import { chooseAura, mayChooseAura } from "../foundry/aura-choice.mjs";
import { COVER, conditionsOf, inspire, isInspired, toggleCondition, toggleCover } from "../foundry/by-hand.mjs";
import { follow as followIt, leaderOf, stopFollowing } from "../foundry/follow.mjs";
import {
  canGetUp,
  footOf,
  plan,
  moving,
  modeOf,
  modesOf,
  movementOf,
  heightCost,
  rise,
  pathsWork,
  mayShare,
  inFight
} from "../foundry/walk.mjs";
import { basicAction, makesSense, takeDash, offered } from "../foundry/basic-actions.mjs";
import { examine, hide, search, doorsBeside, useDoor } from "../foundry/stunts.mjs";
import { groundEntries, lightsOf, toggleLight } from "../foundry/environment.mjs";
import { climb, climbsOf, jump, jumpTo } from "../foundry/climbs.mjs";
import { spot } from "../foundry/units.mjs";
import { openMenu } from "./overlay.mjs";
import { allowed, client, mayAct, once, clean, length, under, goalCell, overControl } from "./session.mjs";
import { attack, follow, moveTo, trace, isTarget } from "./moves.mjs";
import { bugReport } from "../diagnostics.mjs";
import { needsHelp, walkUpAnd, watchPlace } from "./deeds.mjs";
import { drawerOpen, keepOrDrop, keptOf, rememberDrawer } from "./kept.mjs";
import { EffectWindow } from "./effect-window.mjs";

const KINDS = { attack: ["Attack", "khanda"], shoot: ["Shoot", "bullseye"], throw: ["Throw", "hand"] };
/** Other modules add entries of their own: Hooks.on("arc-core.menu", (kind, entries, { token, target, cell }) => …). */
function offer(event, title, kind, entries, about) {
  const list = entries.filter(Boolean);
  Hooks.callAll(`${ID}.menu`, kind, list, about);
  openMenu(event, title, list, { calm: calm(kind), red: client("menuRed") });
}
/** Are the attacks kept back until Shift is held? */
const calm = kind => ({ shift: true, others: kind !== "enemy", open: false })[client("menuAttacks")] ?? true;
/** Does a right click here open one of our menus over a creature? Foundry must not see that click. */
export const hasMenu = (me, other) =>
  !!other?.actor && (client("creatureMenu") || isTarget(me, other) || needsHelp(me, other) || ontoAlly(me, other));
export function rightClick(event, me) {
  const other = under(event);
  if (hasMenu(me, other)) {
    take(event);
    return creatureMenu(event, me, other);
  }
  if (me && !other && pathsWork() && !overControl() && allowed("groundClick", me)) groundMenu(event, me);
}
/** Outside a fight a token may go to an ally's square. */
const ontoAlly = (me, other) => !!me && mayShare(me, other) && pathsWork() && allowed("groundClick", me);
const take = event => {
  event.stopImmediatePropagation();
  event.preventDefault();
};

/** Entries for the actions that are done to someone, the ones other modules registered too. */
const actionsOn = (kind, me, other) =>
  [...book.actions]
    .filter(([, action]) => action.on === kind && (!action.offer || makesSense(action, me, other)))
    .map(([id, { label, icon }]) => ({ id, label, icon, run: () => once(() => walkUpAnd(id, me, other)) }));
/** Everything that harms: weapons, bare hands, a grapple. Only Help is there for a friend. */
const harmful = (me, other) =>
  [...attackEntries(me, other), ...actionsOn("enemy", me, other)]
    .filter(Boolean)
    .map(entry => (entry.id === "help" ? entry : { ...entry, hostile: true }));
/** What the creature can do about its own trouble: stand up, break free, put out the fire. */
const actionsOnSelf = me =>
  offered(me).map(([id, { label, icon }]) => ({
    label,
    icon,
    off: !mayAct(me) || (id === "stand-up" && !canGetUp(me)),
    run: () => once(() => basicAction(id, me))
  }));
const attackEntries = (me, other) => {
  const unarmed = unarmedAttack(me.actor);
  return [
    ...weaponAttacks(me.actor).map(({ kind, name, activity, mode }) => ({
      label: `${KINDS[kind][0]}: ${name}`,
      icon: KINDS[kind][1],
      run: () => once(() => attack(me, other, activity, mode))
    })),
    unarmed && { label: "Unarmed Strike", icon: "hand-fist", run: () => once(() => attack(me, other, unarmed)) }
  ];
};
/** Everyone who is selected can follow at once. */
function followEntries(other) {
  const band = canvas.tokens.controlled.map(t => t.document).filter(t => t !== other && t.isOwner && !inFight(t)),
    leader = leaderOf(other),
    led = band.filter(t => leaderOf(t) === other);
  if (inFight(other) || !pathsWork()) return [];
  return [
    band.length > led.length && {
      label: `Follow ${other.name}`,
      icon: "person-walking-arrow-right",
      run: () => followIt(band, other)
    },
    led.length > 0 && {
      label: `Stop following ${other.name}`,
      icon: "ban",
      run: () => led.forEach(stopFollowing)
    },
    other.isOwner &&
      band.length === 1 &&
      leader !== band[0] && { label: `${other.name}: follow me`, icon: "paw", run: () => followIt([other], band[0]) },
    other.isOwner && leader && { label: `${other.name}: stay here`, icon: "hand", run: () => stopFollowing(other) }
  ];
}
/** What its owner or the GM changes on it by hand. */
function handEntries(event, other) {
  const { actor, object } = other;
  if (!other.isOwner) return [];
  const all = conditionsOf(actor),
    stars = keptOf("conditions"),
    rows = list => list.map(s => ({ ...s, label: s.name })),
    chosen = canvas.tokens.controlled.map(t => t.document).filter(t => t.actor);
  const more = () =>
    openMenu(event, `${other.name}: conditions`, [
      {
        label: "Conditions",
        icons: rows(all.filter(s => !COVER.includes(s.id))).map(s => ({
          ...s,
          kept: stars.includes(s.id),
          keep: () => keepOrDrop("conditions", s.id),
          run: () => toggleCondition(actor, s.id)
        }))
      },
      { label: "Right-click one: always among the quick conditions", icon: "star", off: true }
    ]);
  return [
    { line: true },
    { label: "Conditions…", icon: "heart-crack", run: more },
    game.user.isGM && {
      label: "Apply an effect…",
      icon: "wand-magic-sparkles",
      // On everyone who is selected, when this one is among them.
      run: () => EffectWindow.open(chosen.includes(other) ? chosen : [other])
    },
    game.user.isGM &&
      actor.type === "character" && {
        label: isInspired(actor) ? "Take Heroic Inspiration back" : "Give Heroic Inspiration",
        icon: "star",
        run: () => inspire(actor)
      },
    { label: "Foundry's buttons", icon: "gear", run: () => canvas.hud.token.bind(object) },
    { label: "Report a bug…", icon: "bug", run: bugReport },
    {
      label: "Quick conditions",
      fold: true,
      open: drawerOpen(),
      onFold: rememberDrawer,
      icons: [
        ...rows(all.filter(s => COVER.includes(s.id))).map(s => ({ ...s, run: () => toggleCover(actor, s.id) })),
        ...rows(all.filter(s => stars.includes(s.id))).map(s => ({ ...s, run: () => toggleCondition(actor, s.id) }))
      ]
    }
  ];
}
/** A creature, one's own too: what can be done to it, with it, and about it. */
function creatureMenu(event, me, other) {
  clean("menu");
  const self = me === other,
    foe = isTarget(me, other) || isEnemyOf(me, other),
    fallen = needsHelp(me, other),
    kind = foe ? "enemy" : fallen ? "fallen" : self ? "self" : "creature";
  const entries = [
    ...(me && !self && !fallen ? harmful(me, other).filter(e => foe || e.hostile) : []),
    ...(fallen ? actionsOn("fallen", me, other) : []),
    ...(self ? [...actionsOnSelf(me), ...heightEntries(me)] : []),
    self && { label: "Actions…", icon: "bolt", off: !mayAct(me), run: () => moreActions(event, me) },
    { line: true },
    ontoAlly(me, other) && {
      label: "Move to its square",
      icon: "person-walking",
      run: () => once(() => moveTo(me, footOf(other)))
    },
    ...followEntries(other),
    { line: true },
    { label: "Examine", icon: "eye", run: () => examine(other) },
    other.isOwner &&
      mayChooseAura(other.actor) && {
        label: "Choose an Aura of Protection…",
        icon: "sun",
        run: () => chooseAura(other.actor, { again: true })
      },
    ...handEntries(event, other)
  ];
  offer(event, other.name, kind, entries, { token: me, target: other });
}
const isEnemyOf = (me, other) => !!me && isEnemy(me, other);
const MODES = {
  walk: ["Walk", "person-walking"],
  fly: ["Fly", "feather"],
  swim: ["Swim", "person-swimming"],
  climb: ["Climb", "mountain"],
  burrow: ["Burrow", "person-digging"]
};
const modeName = mode => MODES[mode] ?? [CONFIG.DND5E.movementTypes[mode]?.label ?? mode, "shoe-prints"];
/** Farther than the Speed allows, it says how far the token gets. */
const moveLabel = ({ mode, feet, arrives, costs, stop }) =>
  arrives
    ? `${modeName(mode)[0]} here (${length(feet)})`
    : `${modeName(mode)[0]} ${length(costs[stop] * (canvas.scene.grid.distance || 5))} of ${length(feet)}`;
/** One entry for each way of moving on the sheet. The mouse over it shows how far that one gets. */
const moveEntry = (me, route) => ({
  label: moveLabel(route),
  icon: modeName(route.mode)[1],
  off: !route.stop,
  show: () => trace(me, route),
  run: () => once(() => follow(me, route))
});
function heightEntries(me) {
  if (!mayAct(me)) return [];
  const step = 2 * (canvas.scene.grid.distance || 5),
    height = spot(me).elevation ?? 0,
    down = Math.min(step, height),
    left = mode => movementOf(me, mode).left,
    flies = modesOf(me).includes("fly"),
    // Beside a wall or a ledge.
    { up: climbs, hold } = climbsOf(me);
  return [
    flies && {
      label: `Fly up ${length(step)}`,
      icon: "arrow-up",
      off: left("fly") < step,
      run: () => once(() => rise(me, step))
    },
    flies &&
      down > 0 && {
        label: down === height ? `Land (${length(down)})` : `Fly down ${length(down)}`,
        icon: "arrow-down",
        off: left("fly") < down,
        run: () => once(() => rise(me, -down))
      },
    climbs > 0 && {
      label: `Climb up ${length(step)}${hold ? "" : " (nothing to climb on the map)"}`,
      icon: "mountain",
      off: left("climb") < heightCost(me, step, "climb"),
      run: () => once(() => climb(me, step))
    },
    climbs > 0 &&
      down > 0 && {
        label: `Climb down ${length(down)}`,
        icon: "arrow-down-long",
        off: left("climb") < heightCost(me, down, "climb"),
        run: () => once(() => climb(me, -down))
      }
  ];
}
/** The actions of the game that need no target, one click further away. */
function moreActions(event, me) {
  const act = id => () => once(() => basicAction(id, me)),
    fights = inFight(me),
    all = [
      fights && { label: "Dash", icon: "person-running", run: () => once(() => takeDash(me)) },
      fights && { label: "Disengage", icon: "person-walking-arrow-right", run: act("disengage") },
      fights && { label: "Dodge", icon: "shield", run: act("dodge") },
      { label: "Hide", icon: "mask", run: () => once(() => hide(me)) },
      { label: "Search", icon: "magnifying-glass", run: () => once(() => search(me)) },
      fights && { label: "Ready", icon: "hourglass-half", run: act("ready") },
      ...(fights ? weaponAttacks(me.actor).filter(a => a.kind !== "attack") : []).map(way => ({
        label: `Ready: watch a place (${way.name})`,
        icon: "crosshairs",
        run: () => watchPlace(me, way)
      })),
      ...lightsOf(me).map(({ item, lit, left }) => ({
        label: `${lit ? "Put out" : "Light"}: ${item.name}${!lit && left !== null ? ` (${left} left)` : ""}`,
        icon: lit ? "moon" : "fire",
        run: () => once(() => toggleLight(me, item))
      }))
    ];
  clean("menu");
  offer(event, "Actions", "actions", all, { token: me });
}
function jumpEntry(me, cell) {
  const { can, why } = jumpTo(me, cell);
  return {
    label: why
      ? `Jump here: ${why[0].toLowerCase()}${why.slice(1)}`
      : `Jump here (up to ${can.long} ft far, ${can.high} ft high)`,
    icon: "person-running",
    off: !!why || !mayAct(me),
    run: () => once(() => jump(me, cell))
  };
}
const doorEntries = me =>
  doorsBeside(me).map(wall => {
    const open = wall.ds === CONST.WALL_DOOR_STATES.OPEN;
    return {
      label: open ? "Close the door" : "Open the door",
      icon: open ? "door-closed" : "door-open",
      run: () => once(() => useDoor(me, wall))
    };
  });
function groundMenu(event, me) {
  const cell = goalCell(me, event),
    route = mayAct(me) ? plan(me, { cell }) : null,
    ways = route ? modesOf(me).map(mode => moving(me, route, mode)) : [],
    // Go anyway: in the mode in use, the whole way.
    chosen = ways.find(way => way.mode === modeOf(me)) ?? ways[0],
    whole = chosen && { ...chosen, stop: chosen.cells.length - 1, arrives: true };
  clean("menu");
  if (chosen) trace(me, chosen);
  offer(
    event,
    "Ground",
    "ground",
    [
      ...actionsOnSelf(me),
      ...(ways.length
        ? ways.map(way => moveEntry(me, way))
        : [{ label: mayAct(me) ? "No way there" : "Not your turn", icon: "ban", off: true }]),
      chosen &&
        !chosen.arrives && {
          label: "Go all the way, past its Speed",
          icon: "person-walking-arrow-right",
          show: () => trace(me, whole),
          run: () => once(() => follow(me, whole))
        },
      ...heightEntries(me),
      jumpEntry(me, cell),
      ...(mayAct(me)
        ? [...doorEntries(me), ...groundEntries(me, cell).map(e => ({ ...e, run: () => once(e.run) }))]
        : []),
      { label: "Actions…", icon: "bolt", off: !mayAct(me), run: () => moreActions(event, me) }
    ],
    { token: me, cell }
  );
}
