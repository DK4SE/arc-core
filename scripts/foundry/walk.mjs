/** Movement on the map: plans a path around walls and creatures, and walks it within the turn's movement. */
import { ID, setting } from "../shared.mjs";
import { findPath, reachable, corners, cellsApart, gap, wayOf } from "../engine/path.mjs";
import { levelsApart } from "../engine/jumps.mjs";
import { waterCosts } from "../engine/terrain.mjs";
import { wasUsed, markUsed, spentThisTurn } from "./authority.mjs";
import { heightOf, overgrowths } from "./sight.mjs";
import { moveThrough } from "./opportunity.mjs";
import { itemNamed } from "./facts.mjs";
import { filled } from "./traits.mjs";
import { strip } from "../engine/reader.mjs";
import { apart, ethereal, ETHEREAL } from "./planes.mjs";
import { isMetric, canvasFeet, inFeet, readable } from "./units.mjs";

const RADIUS = 60,
  /** Longer than this no token is waited for, in milliseconds. */
  PATIENCE = 10000;
const grid = () => canvas.scene.grid;
export const pathsWork = () => !!grid()?.isSquare;
const at = token => token._source ?? token;
const sizeOf = t => ({ w: Math.max(1, Math.ceil(at(t).width ?? 1)), h: Math.max(1, Math.ceil(at(t).height ?? 1)) });
const cellOf = t => {
  const s = grid().size,
    p = at(t);
  return { i: Math.round(p.y / s), j: Math.round(p.x / s) };
};
export const cellAt = p => {
  const s = grid().size;
  return { i: Math.floor(p.y / s), j: Math.floor(p.x / s) };
};
export const centreOf = (cell, { w = 1, h = 1 } = {}) => {
  const s = grid().size;
  return { x: (cell.j + w / 2) * s, y: (cell.i + h / 2) * s };
};
export const footOf = t => ({ ...cellOf(t), ...sizeOf(t) });
const footprint = (cell, size) => ({ ...cell, ...size });
/** Every square that a token touches: two of them when it stands between squares. */
const covers = t => {
  const s = grid().size,
    p = at(t),
    first = v => Math.floor(v / s + 0.01),
    past = (v, n) => Math.max(first(v) + 1, Math.ceil(v / s + (n ?? 1) - 0.01)),
    [i, j] = [first(p.y), first(p.x)];
  return { i, j, h: past(p.y, p.height) - i, w: past(p.x, p.width) - j };
};
/** The squares a plan leads to, as something that another plan can keep clear of. */
export const endOf = route => footprint(route.cells[route.stop], route.map.size);
/** A way as engine/convoy.mjs wants it, over these places of the token. `since`: when it sets out. */
export function timed(token, places, since) {
  const s = grid().size,
    { width = 1, height = 1 } = at(token);
  return {
    points: places.map(p => ({ x: p.x + (width * s) / 2, y: p.y + (height * s) / 2 })),
    since,
    speed: ((CONFIG.Token?.movement?.defaultSpeed ?? 6) * s) / 1000,
    half: (Math.max(width, height) * s) / 2
  };
}
/** The middle of a token as the screen shows it now. */
export const centreNow = token => timed(token, [token], 0).points[0];
/** The places a plan goes through. */
export const placesOf = route => route.cells.slice(0, route.stop + 1).map(route.map.point);

export const inFight = token => !!game.combat?.started && !!game.combat.combatants.some(c => c.tokenId === token.id);
export const isTurnOf = token => game.combat?.combatant?.tokenId === token.id;

/** Outside a fight a token may stop on an ally's square. In a fight nobody ends a move on someone else. */
export const mayShare = (token, other) =>
  !!other?.actor && other !== token && !inFight(token) && other.disposition === token.disposition;

const typesOf = () => CONFIG.DND5E.movementTypes ?? {};
const speedsOf = token => {
  const m = token.actor?.system.attributes?.movement,
    speeds = m?.speeds ?? m ?? {};
  // Weightless on the Ethereal Plane: it can go up and down at its Speed.
  if (ethereal(token.actor)) return { ...speeds, fly: speeds.fly || speeds.walk };
  const slippers = itemNamed(token.actor, "slippers-of-spider-climbing")?.system;
  return slippers?.equipped && slippers.attuned && !speeds.climb ? { ...speeds, climb: speeds.walk } : speeds;
};
const has = (token, mode) => Number(speedsOf(token)[mode]) > 0;
/** Swimming or climbing without a Speed for it: every foot costs one more. */
const labours = (token, mode) => !!typesOf()[mode]?.walkFallback && !has(token, mode);
/** How the token moves now: walk, fly, swim, climb or burrow. */
export function modeOf(token) {
  const mode = token.movementAction,
    type = typesOf()[mode];
  if (type && !type.hidden && (has(token, mode) || type.walkFallback)) return mode;
  // A ghost only flies.
  return has(token, "walk")
    ? "walk"
    : (Object.keys(typesOf()).find(k => !typesOf()[k].hidden && has(token, k)) ?? "walk");
}
/** Every way of moving on its sheet, the one in use first. */
export function modesOf(token) {
  const now = modeOf(token),
    modes = Object.keys(typesOf()).filter(k => !typesOf()[k].hidden && k !== now && has(token, k));
  return has(token, now) || labours(token, now) || !modes.length ? [now, ...modes] : modes;
}

/**
 * This turn's movement in the scene's units: { mode, speed, spent, left, dashes }.
 * Outside a fight there is no limit.
 */
export function movementOf(token, mode = modeOf(token)) {
  const m = token.actor?.system.attributes?.movement,
    speeds = speedsOf(token);
  const toScene = v => {
    try {
      return dnd5e.utils.convertLength(v, m?.units ?? "ft", {
        to: isMetric() ? "m" : grid().units,
        strict: false,
        legacy: false
      });
    } catch {
      return v;
    }
  };
  const number = v => {
    const x = typeof v === "object" && v ? v.value : v,
      n = toScene(Number(x) || 0);
    return Number(n?.value ?? n) || 0;
  };
  const fighting = inFight(token),
    speed = number(speeds[mode]) || (mode === "walk" || labours(token, mode) ? number(speeds.walk) : 0),
    dashes = fighting ? dashCount(token.actor) : 0;
  const steps = fighting ? (token.movementHistory ?? []) : [],
    stood = fighting && wasUsed(token.actor, "stood") ? gettingUp(token.actor, speed) : 0,
    rebate = fighting ? rebateOf(token.actor) : 0,
    toll = fighting ? tollOf(token.actor) : 0;
  const spent = steps
    .filter(w => !CONFIG.Token?.movement?.actions?.[w.action]?.teleport)
    .reduce((n, w) => n + (Number.isFinite(w.cost) ? w.cost : 0), stood - rebate + toll);
  const limited = !!m && fighting && setting("moveLimit");
  return {
    mode,
    speed,
    dashes,
    spent,
    stood,
    rebate,
    limited,
    left: limited ? Math.max(0, speed * (1 + dashes) - spent) : Infinity
  };
}
/** Marks keep whole feet, whatever the scene measures in: 4.5 m would not fit in their names. */
const sumOf = pattern => actor =>
  canvasFeet(spentThisTurn(actor).reduce((n, key) => n + Number(key.match(pattern)?.[1] ?? 0), 0));
/** Movement that cost less than it measures: the spell Jump. */
const rebateOf = sumOf(/^rebate(\d+)(?:x\d+)?$/);
/** And movement that costs more than Foundry knows: through creatures and walls, over writhing ground. */
const tollOf = sumOf(/^toll(\d+)(?:x\d+)?$/);
/** The same amount twice in a turn counts twice: each mark has a name of its own. */
const another = (actor, kind, amount) => {
  const n = spentThisTurn(actor).filter(key => key.startsWith(kind)).length;
  return `${kind}${Math.round(inFeet(amount))}${n ? `x${n}` : ""}`;
};
/** Standing up costs half the Speed, or 5 feet for an Athlete. */
const gettingUp = (actor, speed) => (itemNamed(actor, "athlete") ? grid().distance || 5 : speed / 2);
export const canGetUp = token => {
  const { left, speed } = movementOf(token);
  return speed > 0 && left >= gettingUp(token.actor, speed);
};
/** Movement that a feature gives on top: `amount` more, in the scene's units, and `safe` means that they provoke no Opportunity Attacks. */
export async function grant(token, amount, { safe = false, log } = {}) {
  if (!inFight(token) || !(amount > 0)) return null;
  const until = Math.round(inFeet(trod(token) + amount));
  if (safe) {
    const mark = await markUsed(token.actor, `safe${until}`);
    log?.did(mark);
  }
  return markUsed(token.actor, another(token.actor, "rebate", amount));
}
/** What it has really moved this turn, in the scene's units. */
const trod = token => {
  const { spent, rebate } = movementOf(token);
  return spent + rebate;
};
/** Is the step this much further on still part of a movement that provokes nothing? */
export function unprovoking(token) {
  const until = Math.max(0, ...spentThisTurn(token.actor).map(key => Number(key.match(/^safe(\d+)$/)?.[1] ?? 0)));
  if (!until) return () => false;
  const from = trod(token),
    end = canvasFeet(until);
  return more => from + more < end - 0.01;
}
const dashKey = n => `dash${n}`;
const dashCount = actor => [1, 2, 3].filter(n => wasUsed(actor, dashKey(n))).length;
/** Dash: one more Speed of movement this turn. What it costs is somebody else's business: basic-actions.mjs. */
export async function dash(token) {
  if (!inFight(token)) return null;
  return markUsed(token.actor, dashKey(Math.min(3, dashCount(token.actor) + 1)));
}

/** Holds a drag or an arrow key that would go past the Speed. Foundry's "unconstrained movement" lets a GM through. */
export function withinSpeed(token, movement, operation) {
  if (!setting("enabled") || operation?.[ID] || !inFight(token)) return true;
  if (!["dragging", "keyboard"].includes(movement.method) || movement.constrainOptions?.ignoreCost) return true;
  const steps = wayOf(movement),
    actions = CONFIG.Token?.movement?.actions ?? {};
  if (!steps.length || steps.some(p => actions[p.action]?.teleport)) return true;
  const action = steps.at(-1).action,
    { limited, speed, dashes, stood, rebate } = movementOf(token, typesOf()[action] ? action : "walk"),
    all = speed * (1 + dashes) - stood + rebate,
    before = movement.history?.recorded?.cost ?? 0,
    cost = (movement.passed?.cost ?? 0) + (movement.pending?.cost ?? 0);
  if (!limited || !Number.isFinite(cost) || before + cost <= all + 0.1) return true;
  const left = Math.max(0, readable(all - before)),
    hint = game.user.isGM ? " Unconstrained movement, in the token controls, ignores this." : "";
  ui.notifications.warn(
    `${token.name}: that takes ${readable(cost)} ${grid().units}, and ${left} are left this turn.${hint}`
  );
  return false;
}

const levelOf = t => ({ z: (at(t).elevation ?? 0) / (grid().distance || 5), tall: heightOf(at(t)) });
/** Can the token stand on this cell, and is it Difficult Terrain? */
export function lieOf(token, cell) {
  const { canEnd, rough } = mapFor(token, { chosen: true });
  return { free: canEnd(cell), rough: rough(cell) };
}

/** A trait of a monster, by its words. */
const says = (actor, words) => {
  if (actor?.type !== "npc" || !setting("textReader")) return null;
  for (const i of actor.items ?? []) {
    const found = i.type === "feat" && words.exec(strip(filled(i)).trim());
    if (found) return found;
  }
  return null;
};
const DRIFTS = /\bcan move through other creatures and objects as if they were\b/i,
  /** Swarms, and bodies of air and water. */
  SHARES = /\bcan (?:occupy another creature's space|enter an? (?:enemy|creature)'s space and stop there)\b/i,
  WELCOMES = /\bcan occupy another creature's space and vice versa\b/i,
  WRITHES = /^the ground in an? (\d+)-foot emanation [^.]*difficult terrain/i;
/** How far the ground around it is Difficult Terrain, in feet. */
const writhes = actor => {
  const said = says(actor, WRITHES);
  return Number(said?.[1]) || 0;
};

/** What the map allows one token to do. Built once per plan; answers are remembered. `chosen`: the user picked the cell. */
function mapFor(token, { chosen = false, headed = new Map() } = {}) {
  const object = token.object,
    size = sizeOf(token),
    start = cellOf(token),
    g = grid(),
    s = g.size,
    k = Math.floor((at(token).elevation ?? 0) / (g.distance || 5)),
    preview = !game.user.isGM;
  const memo = fn => {
    const m = new Map();
    return c => {
      const key = `${c.i},${c.j}`;
      if (!m.has(key)) m.set(key, fn(c));
      return m.get(key);
    };
  };
  const spaces = c => {
    const out = [];
    for (let i = 0; i < size.h; i++) for (let j = 0; j < size.w; j++) out.push({ i: c.i + i, j: c.j + j, k });
    return out;
  };
  const ghost = ethereal(token.actor),
    drifts = !ghost && says(token.actor, DRIFTS),
    seeps = !!says(token.actor, SHARES);
  const blocked = memo(
    c =>
      !ghost &&
      !drifts &&
      !seeps &&
      spaces(c).some(x => canvas.tokens.isOccupiedGridSpaceBlocking?.(x, object, { preview }))
  );
  const scale = canvasFeet(1);
  const others = canvas.scene.tokens.filter(
    t =>
      t !== token &&
      !(t.hidden && preview) &&
      t.actor &&
      levelsApart(levelOf(t), levelOf(token)) < 1 &&
      !t.actor.statuses?.has("dead") &&
      !apart(t.actor, token.actor) &&
      !(chosen && mayShare(token, t)) &&
      !says(t.actor, WELCOMES)
  );
  const occupied = others.map(t => headed.get(t.id) ?? covers(t)),
    taken = memo(c => occupied.some(space => gap(footprint(c, size), space) === 0));
  const rough = [...canvas.scene.regions].filter(r =>
    [...(r.behaviors ?? [])].some(b => !b.disabled && /difficultTerrain$/i.test(b.type))
  );
  // The ground around a gibbering mouther. Foundry does not know that it is difficult.
  const writhing = (at(token).elevation ?? 0) > 0 ? [] : others.filter(t => writhes(t.actor));
  const churned = memo(
    c =>
      !drifts &&
      writhing.some(
        t => gap(footprint(c, size), footprint(cellOf(t), sizeOf(t))) * (g.distance || 5) <= writhes(t.actor) * scale
      )
  );
  const through = (a, b) =>
    drifts &&
    (taken(b) || object.checkCollision(centreOf(b, size), { origin: centreOf(a, size), type: "move", mode: "any" }));
  const holds = (region, c) => {
    try {
      return region.testPoint({ ...centreOf(c, size), elevation: at(token).elevation ?? 0 });
    } catch {
      return false;
    }
  };
  const slow = memo(
    c =>
      spaces(c).some(x => canvas.tokens.isOccupiedGridSpaceDifficult?.(x, object, { preview })) ||
      rough.some(r => holds(r, c))
  );
  const plants = (at(token).elevation ?? 0) > 0 || drifts ? [] : overgrowths(canvas.scene),
    thick = memo(c => plants.some(r => holds(r, c)));
  const water = setting("environment")
    ? [...canvas.scene.regions].filter(r => r.flags?.[ID]?.environment?.kind === "water")
    : [];
  const wet = memo(c => water.some(r => holds(r, c)));
  const diagonal = [1, Math.SQRT2, 1.5, 2, 1.5, 1.5, Infinity][g.diagonals ?? 0] ?? 1,
    /** What a step costs that Foundry will not count: difficult once, whatever the reasons. */
    hidden = (a, b) => (thick(b) ? 3 - slow(b) : !slow(b) && (churned(b) || through(a, b)) ? 1 : 0),
    crawl = token.actor?.statuses?.has("prone") ? 1 : 0,
    bounds = canvas.dimensions.sceneRect;
  return {
    start,
    size,
    canEnd: c => seeps || !taken(c),
    rough: slow,
    wet,
    canStep: (a, b) => {
      const p = centreOf(b, size);
      if (!bounds.contains(p.x, p.y) || cellsApart(start, b) > RADIUS || blocked(b)) return false;
      if (diagonal === Infinity && a.i !== b.i && a.j !== b.j) return false;
      if (ghost || drifts) return true;
      return !object.checkCollision(p, { origin: centreOf(a, size), type: "move", mode: "any" });
    },
    cost: (a, b) => (a.i !== b.i && a.j !== b.j ? diagonal : 1) + (slow(b) ? 1 : 0) + hidden(a, b) + crawl,
    hidden,
    drifts,
    point: c => ({ x: c.j * s, y: c.i * s })
  };
}

/**
 * Plan a move to a cell, or next to a creature. `reach` is in feet. `sees(place)`: it also has to be seen from there.
 * `headed`: token id → the squares it is on its way to, which count instead of those it stands on.
 * @returns {{cells, costs, stop, dash, arrives, feet, map, mode}|null}  `stop`: the last cell this turn's movement reaches,
 *   `dash`: the last one with a Dash
 */
export function plan(token, { cell, near, reach = 5, mode = modeOf(token), sees, headed }) {
  if (!token.object || !pathsWork()) return null;
  const map = mapFor(token, { chosen: !!cell, headed }),
    goal = near ? footprint(cellOf(near), sizeOf(near)) : cell,
    unit = grid().distance || 5,
    cellsReach = Math.max(1, Math.floor(canvasFeet(reach) / unit + 0.01));
  const away = c => (near ? Math.max(0, gap(footprint(c, map.size), goal) - cellsReach) : cellsApart(c, goal));
  // Never search for a cell nobody can stand on.
  if (cell && !map.canEnd(cell)) return null;
  const isGoal = near
    ? c =>
        away(c) === 0 &&
        gap(footprint(c, map.size), covers(near)) > 0 &&
        (!sees || (map.canEnd(c) && sees(placed(token, map.point(c)))))
    : c => c.i === cell.i && c.j === cell.j;
  const path = findPath({
    start: map.start,
    isGoal,
    canStep: map.canStep,
    cost: dry(token, map, mode),
    canEnd: map.canEnd,
    estimate: away
  });
  if (!path) return null;
  const inWater = waterCosts(path.cells.map(map.wet), mode === "walk" && labours(token, "swim"));
  return moving(token, { ...path, map, base: path.costs.map((cost, n) => cost - inWater[n]) }, mode);
}
/** What a step costs. Around the water, when that is quicker. */
const dry = (token, map, mode) => (a, b) =>
  map.cost(a, b) + (mode === "walk" && map.wet(b) && labours(token, "swim") ? 1 : 0);
/**
 * The way after a leader: straight towards it, and to a halt on the last free square before it. So a band stands in a
 * row where there is no room beside the leader, and never on the other side of a wall.
 */
export function planBehind(token, leader, headed) {
  if (!token.object || !pathsWork()) return null;
  const map = mapFor(token, { headed }),
    goal = covers(leader),
    mode = modeOf(token),
    away = c => gap(footprint(c, map.size), goal),
    path = findPath({
      start: map.start,
      isGoal: c => away(c) === 0,
      canStep: map.canStep,
      cost: dry(token, map, mode),
      estimate: away
    });
  if (path) {
    const stop = path.cells.findLastIndex(map.canEnd);
    if (stop >= 0) return { ...path, map, mode, stop };
  }
  // It stands on somebody, or may not step on the leader's square.
  const middle = p => ({ x: p.x + ((p.width ?? 1) * grid().size) / 2, y: p.y + ((p.height ?? 1) * grid().size) / 2 }),
    sees = place =>
      !token.object.checkCollision(middle(at(leader)), { origin: middle(place), type: "move", mode: "any" });
  return plan(token, { near: leader, sees, headed });
}
/** The token as it would stand somewhere else. */
const placed = (token, { x, y }) => {
  const { width, height, parent, elevation, actor } = token;
  return { width, height, parent, actor, elevation, x, y };
};
/** The same way, moving in another mode: how far it gets this turn. */
export function moving(token, route, mode) {
  const unit = grid().distance || 5,
    extra = labours(token, mode) ? 1 : 0,
    swum = waterCosts(route.cells.map(route.map.wet), mode === "walk" && labours(token, "swim")),
    costs = route.base.map((cost, n) => cost + n * extra + swum[n]),
    { left, speed } = movementOf(token, mode),
    last = route.cells.length - 1,
    within = feet => (Number.isFinite(feet) ? reachable({ ...route, costs }, feet / unit, route.map.canEnd) : last),
    stop = within(left);
  return { ...route, mode, costs, stop, dash: within(left + speed), arrives: stop === last, feet: costs.at(-1) * unit };
}
/** What it costs to go up or down this far: climbing without a Speed for it takes twice the movement. */
export const heightCost = (token, feet, mode) => Math.abs(feet) * (labours(token, mode) ? 2 : 1);
/** Up or down, by `feet`, one cell of height at a time: whoever it leaves behind may strike. `mode`: "fly" or "climb". */
export async function rise(token, feet, mode = "fly") {
  if (heightCost(token, feet, mode) > movementOf(token, mode).left) {
    ui.notifications.warn("Not enough movement left.");
    return false;
  }
  const action = ethereal(token.actor) ? ETHEREAL : mode;
  await useMode(token, action);
  const unit = grid().distance || 5,
    cell = cellOf(token),
    start = at(token).elevation ?? 0,
    steps = Math.ceil(Math.abs(feet) / unit),
    cells = Array.from({ length: steps + 1 }, (_, n) => ({
      ...cell,
      elevation: n === steps ? start + feet : start + Math.sign(feet) * n * unit
    }));
  return moveThrough(token, cells, async (from, to) => {
    const { elevation } = cells[to];
    await token.move([{ elevation, action }], { showRuler: false, [ID]: { checked: true } });
    await arrived(token);
    return at(token).elevation === elevation;
  });
}
/**
 * Is nothing being drawn? So it is while the page is in the background, and then no token ever arrives on the screen.
 * Not every browser says that a page is hidden, but the last picture tells.
 */
export function unseen() {
  const last = canvas.app?.ticker?.lastTime;
  return globalThis.document?.hidden === true || (last > 0 && performance.now() - last > 500);
}
/** Until the token stops on the screen, or, where nothing is drawn, as long as so many squares take. */
async function arrived(token, squares = 1) {
  const begun = performance.now(),
    due = (squares * Math.SQRT2 * 1000) / (CONFIG.Token?.movement?.defaultSpeed ?? 6);
  let there = false;
  const shown = Promise.resolve(token.object?.movementAnimationPromise).finally(() => (there = true)),
    enough = async () => {
      for (let gone = 0; !there && gone < PATIENCE; gone = performance.now() - begun) {
        if (gone > due && unseen()) return;
        await new Promise(done => setTimeout(done, 100));
      }
    };
  await Promise.race([shown, enough()]);
}
const useMode = async (token, mode) => {
  if (token.movementAction !== mode) await token.update({ movementAction: mode });
};

/** Walk a plan as far as this turn allows. Resolves when the token has arrived. */
export async function walk(token, route) {
  const cells = route.cells.slice(0, route.stop + 1);
  if (cells.length < 2) return false;
  if (game.paused && !game.user.isGM) {
    ui.notifications.warn("The game is paused.");
    return false;
  }
  const mode = ethereal(token.actor) ? ETHEREAL : (route.mode ?? modeOf(token));
  await useMode(token, mode);
  const usual = mode === "walk" && token.actor?.statuses?.has("prone") ? "crawl" : mode,
    // Whoever walks into the water swims there.
    swims = c => mode === "walk" && route.map.wet(c),
    turns = part => {
      const kept = new Set(corners(part));
      return part.filter((c, n) => kept.has(c) || swims(c) !== swims(part[n + 1]));
    };
  const go = async (from, to) => {
    const part = cells.slice(from, to + 1),
      end = part.at(-1);
    await token.move(
      turns(part)
        .filter(c => c !== part[0])
        .map((c, n, all) => ({
          ...route.map.point(c),
          snapped: true,
          explicit: n === all.length - 1,
          // Foundry stops for a moment at every one of these. It adds its own where a region has something to say.
          checkpoint: n === all.length - 1 || setting("smoothWalk") === false,
          action: swims(c) ? "swim" : usual
        })),
      {
        showRuler: false,
        ...(route.map.drifts ? { constrainOptions: { ignoreWalls: true, ignoreTokens: true } } : {}),
        [ID]: { checked: true }
      }
    );
    await arrived(token, part.length - 1);
    const now = cellOf(token),
      more = part.slice(1).reduce((n, c, k) => n + (route.map.hidden?.(part[k], c) ?? 0), 0);
    if (more && inFight(token))
      await markUsed(token.actor, another(token.actor, "toll", more * (grid().distance || 5)));
    return now.i === end.i && now.j === end.j;
  };
  return moveThrough(token, cells, go);
}
export function stop(token) {
  try {
    token.stopMovement?.();
  } catch (err) {
    console.warn(`${ID} | stop`, err);
  }
}
