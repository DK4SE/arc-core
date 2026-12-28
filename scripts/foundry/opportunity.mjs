/** Opportunity Attacks, resolved while the mover is still in reach. Works for clicks, drags and rulers alike. */
import { ID, book, setting } from "../shared.mjs";
import { provoked, wayOf } from "../engine/path.mjs";
import { act, canStrikeBack, reactionReady, wasUsed } from "./authority.mjs";
import { ask } from "./prompts.mjs";
import { useAsOwner } from "./perform.mjs";
import { CANNOT_ACT } from "../engine/conditions.mjs";
import { sees, identifierOf, castable, activeEffects, docOf, effectSource } from "./facts.mjs";
import { standing } from "./auras.mjs";
import { rangeOf, isEnemy, judge } from "./aim.mjs";
import { inFight, isTurnOf, footOf, cellAt, stop, unprovoking } from "./walk.mjs";
import { happen, piece } from "./happen.mjs";
import { failed } from "../diagnostics.mjs";
import { apart } from "./planes.mjs";
import { heightOf } from "./sight.mjs";
import { slips } from "../engine/traits.mjs";
import { strip } from "../engine/reader.mjs";
import { htmlOf } from "./traits.mjs";
import { canvasFeet, spot } from "./units.mjs";

const has = (actor, id) => !book.off.has(id) && actor.items.some(i => identifierOf(i) === id);
/** The melee attack a creature would answer with: longest reach first. */
function answer(actor) {
  return (
    [...actor.items]
      .filter(i => i.system.equipped !== false)
      .flatMap(i => [...(i.system.activities ?? [])])
      .filter(a => a.type === "attack" && a.attack?.type?.value === "melee" && !a.isSpell)
      .sort((a, b) => rangeOf(b).near - rangeOf(a).near)[0] ?? null
  );
}
const polearm = item =>
  ["quarterstaff", "spear"].includes(identifierOf(item)) ||
  (item.system.properties?.has?.("hvy") && item.system.properties?.has?.("rch"));

/** Flyby, Agile, and whatever else says that it provokes nothing. */
function slippery({ actor, movementAction }) {
  const flying = movementAction === "fly";
  if (has(actor, "flyby") && flying) return true;
  if (actor.type !== "npc" || !setting("textReader")) return false;
  return [...actor.items].some(i => {
    const when = i.type === "feat" && !i.system.activities?.size ? slips(strip(htmlOf(i))) : null;
    return when === "always" || (when === "fly" && flying);
  });
}
/** Who gets to strike along this path, and where. A cell may have its own `elevation`; without one the token keeps its height. */
export function threats(token, cells) {
  if (!setting("enabled") || !setting("opportunity") || !inFight(token) || !token.actor) return [];
  const unit = canvas.scene.grid.distance || 5,
    foes = [];
  if (slippery(token)) return [];
  for (const t of canvas.scene.tokens) {
    if (!isEnemy(token, t) || t.hidden || !inFight(t) || apart(token.actor, t.actor)) continue;
    if (!canStrikeBack(t.actor) || !sees(t, token)) continue;
    const activity = answer(t.actor);
    if (!activity || standing(t.actor, { other: token.actor }, "opportunity").some(c => c.rule.do.forbid)) continue;
    foes.push({
      id: t.id,
      token: t,
      activity,
      foot: { ...footOf(t), z: (spot(t).elevation ?? 0) / unit, tall: heightOf(t) },
      reach: Math.max(1, Math.floor(canvasFeet(rangeOf(activity).near) / unit + 0.01)),
      always: has(t.actor, "sentinel"),
      onEnter: has(t.actor, "polearm-master") && polearm(activity.item)
    });
  }
  const foot = { ...footOf(token), tall: heightOf(token) },
    steps = cells.map(c => ({ ...foot, ...c, z: (c.elevation ?? spot(token).elevation ?? 0) / unit }));
  const glides = unprovoking(token),
    disengaged = wasUsed(token.actor, "disengage") || (n => glides(n * unit));
  return provoked(steps, foes, { disengaged }).map(p => ({
    ...p,
    ...foes.find(f => f.id === p.id)
  }));
}

/**
 * Readied attacks that wait for somebody at a place on this path (readyAt in basic-actions.mjs): [{ at, token, effect,
 * activity, mode }]. Apart from `threats`: the preview shows those, and nobody is told that an archer watches a door.
 */
export function guards(token, cells) {
  if (!setting("enabled") || !inFight(token) || !token.actor) return [];
  const { w, h } = footOf(token),
    found = [];
  for (const t of canvas.scene.tokens) {
    if (!t.actor || !isEnemy(t, token) || !inFight(t) || !reactionReady(t.actor)) continue;
    for (const effect of activeEffects(t.actor)) {
      const { guard } = effectSource(effect);
      if (!guard || guard.scene !== (canvas.scene.id ?? null)) continue;
      const near = c => c.i + h > guard.i - 1 && c.i <= guard.i + 1 && c.j + w > guard.j - 1 && c.j <= guard.j + 1;
      // Whoever stands there already has not come.
      cells.forEach((cell, at) => at && near(cell) && found.push({ at, token: t, effect, ...guard }));
    }
  }
  return found.sort((a, b) => a.at - b.at);
}
/** Can it still go on after that? */
const standsYet = ({ actor }) =>
  (actor.system.attributes?.hp?.value ?? 1) > 0 &&
  !["grappled", "restrained", ...CANNOT_ACT].some(s => actor.statuses?.has(s));
/** Offer the readied attack. Null: it cannot be made from here. False: the mover can go no further. */
async function shoot(token, { token: foe, effect, activity: uuid, mode }, log) {
  const activity = docOf(uuid);
  if (!activity || !reactionReady(foe.actor) || judge(activity, token, { mode: mode ?? undefined }).reason) return null;
  const { name, img } = activity.item,
    yes = await ask(foe.actor, {
      title: `${foe.name}: Readied attack`,
      text: `${token.name} comes to the place that ${foe.name} watches.`,
      options: [{ id: "now", label: name, img, hint: "Reaction" }]
    });
  if (!yes.length) return true;
  log.did(await act("removeEffect", { uuid: effect.uuid }));
  await useAsOwner(foe.actor, {
    activity: uuid,
    targets: [token.actor.uuid],
    readied: true,
    ...(mode ? { mode } : {})
  });
  return standsYet(token);
}

/** War Caster: a spell with a casting time of an action, at one creature, in place of the attack. */
const spellsOf = actor =>
  has(actor, "war-caster")
    ? [...actor.items]
        .filter(i => i.type === "spell" && castable(i))
        .flatMap(i => [...(i.system.activities ?? [])])
        .filter(
          a => ["attack", "save"].includes(a.type) && a.activation?.type === "action" && !a.target?.template?.type
        )
        .slice(0, 12)
    : [];

/** Offer the attack. Returns false when the mover can go no further. */
async function resolve(token, threat) {
  const { token: foe, activity, always } = threat;
  if (!canStrikeBack(foe.actor)) return true;
  const yes = await ask(foe.actor, {
    title: `${foe.name}: Opportunity Attack`,
    text: `${token.name} is ${threat.enter ? "entering" : "leaving"} ${foe.name}'s reach.`,
    options: [activity, ...spellsOf(foe.actor)].map((a, i) => ({
      id: String(i),
      label: a.item.name,
      img: a.item.img,
      hint: i ? "Reaction, War Caster" : "Reaction"
    }))
  });
  const answering = [activity, ...spellsOf(foe.actor)][Number(yes[0])] ?? activity;
  if (!yes.length) return true;
  const before = token.actor.system.attributes?.hp,
    was = (before?.value ?? 0) + (before?.temp ?? 0);
  const request = { activity: answering.uuid, targets: [token.actor.uuid], opportunity: true };
  await useAsOwner(foe.actor, request);
  const now = token.actor.system.attributes?.hp,
    hurt = (now?.value ?? 0) + (now?.temp ?? 0) < was;
  if (always && hurt) {
    ui.notifications.info(`${foe.name}'s Sentinel stops ${token.name}.`);
    return false;
  }
  return standsYet(token);
}

/** Is the token where the plan says? An attack may have pushed it. */
function standsOn(token, { i, j, elevation }) {
  const foot = footOf(token),
    height = token._source.elevation ?? 0;
  return foot.i === i && foot.j === j && (elevation === undefined || height === elevation);
}
/**
 * Moves in pieces, stopping at each place that provokes. `go(from, to)` walks between two indexes of `cells`.
 * Who may strike is looked up again after every piece: by then someone may be dead, out of Reactions or somewhere else.
 * @returns {Promise<boolean>}  did it get to the end?
 */
export async function moveThrough(token, cells, go) {
  let arrived = false;
  await happen("move", { actor: token.actor, token, title: "Movement" }, async (log, action) => {
    action.stopped.then(() => stop(token));
    const last = cells.length - 1,
      walk = (from, to) => log.step("move", { token, cells, from, to }, () => go(from, to)),
      asked = new Set(),
      keyOf = threat => `${threat.id}:${threat.enter}`;
    let from = 0;
    for (;;) {
      const threat = threats(token, cells.slice(from)).find(t => !asked.has(keyOf(t))),
        guard = guards(token, cells).find(
          g => g.at >= from && !asked.has(g.effect.uuid) && !asked.has(`${g.effect.uuid}:${g.at}`)
        );
      if (guard && (!threat || guard.at < from + threat.at)) {
        asked.add(`${guard.effect.uuid}:${guard.at}`);
        if (guard.at > from && !(await walk(from, guard.at))) return;
        from = guard.at;
        const goes = await piece(log, `${guard.token.name}: Readied attack`, () => shoot(token, guard, log));
        // Not from here: perhaps from the next square.
        if (goes !== null) asked.add(guard.effect.uuid);
        if (goes === false || !standsOn(token, cells[from])) return;
        continue;
      }
      if (!threat) break;
      asked.add(keyOf(threat));
      const at = from + threat.at;
      if (at > from && !(await walk(from, at))) return;
      from = at;
      const { token: foe, activity, enter } = threat,
        data = { token, foe, activity, enter };
      const goes = await piece(log, `${foe.name}: Opportunity Attack`, () =>
        log.step("leave", data, () => resolve(token, threat))
      );
      if (goes === false || !standsOn(token, cells[from])) return;
    }
    arrived = from >= last || !!(await walk(from, last));
  });
  return arrived;
}

/** Every cell of a move, with the height there. Foundry counts height in whole cells: the two ends keep their exact one. */
export function cellsAlong(points, half) {
  const unit = canvas.scene.grid.distance || 5,
    height = p => p.elevation ?? 0,
    path = canvas.grid.getDirectPath(points.map(p => ({ x: p.x + half, y: p.y + half, elevation: height(p) }))),
    first = path[0],
    last = path.at(-1);
  return path.map((c, n) => ({
    i: c.i,
    j: c.j,
    elevation: n && c.k === last.k ? height(points.at(-1)) : c.k === first.k ? height(points[0]) : c.k * unit
  }));
}

/** Drags and other moves: hold them, resolve the attacks, then let them go on. Runs on the mover's client. */
export function onPreMove(token, movement, operation) {
  if (
    operation?.[ID] ||
    !inFight(token) ||
    !isTurnOf(token) ||
    !canvas.scene?.grid?.isSquare ||
    token.parent !== canvas.scene
  )
    return;
  const points = [movement.origin, ...wayOf(movement)],
    actions = CONFIG.Token?.movement?.actions ?? {};
  if (points.length < 2 || points.some(p => actions[p.action]?.teleport || p.action === "displace")) return;
  const half = canvas.grid.size / 2,
    cells = cellsAlong(points, half);
  if (!threats(token, cells).length && !guards(token, cells).length) return;
  const s = canvas.grid.size,
    rest = { action: points.at(-1).action };
  // Walk the same cells again, now in pieces.
  moveThrough(token, cells, async (from, to) => {
    await token.move(
      cells.slice(from + 1, to + 1).map(c => ({ x: c.j * s, y: c.i * s, elevation: c.elevation, ...rest })),
      { [ID]: { checked: true } }
    );
    const c = cellAt({ x: token._source.x + half, y: token._source.y + half });
    return c.i === cells[to].i && c.j === cells[to].j && token._source.elevation === cells[to].elevation;
  }).catch(err => failed("while moving", err));
  return false;
}
