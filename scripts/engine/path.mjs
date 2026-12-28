/** Path finding, movement budget and hit chance. Pure: the map is described by functions. */
import { levelsApart } from "./jumps.mjs";

export const cellsApart = (a, b) => Math.max(Math.abs(a.i - b.i), Math.abs(a.j - b.j));

/** Gap in cells between two footprints { i, j, h, w }: 0 = overlapping, 1 = touching. */
export function gap(a, b) {
  const g = (s1, n1, s2, n2) => Math.max(s2 - (s1 + n1 - 1), s1 - (s2 + n2 - 1), 0);
  return Math.max(g(a.i, a.h, b.i, b.h), g(a.j, a.w, b.j, b.w));
}

/** So little that it only decides between equals: a straight step before a diagonal one. */
const SLANT = 0.001;
/** The up to eight squares around one, each with what its direction adds. */
function* around({ i, j }) {
  for (let di = -1; di <= 1; di++)
    for (let dj = -1; dj <= 1; dj++)
      if (di || dj) yield { cell: { i: i + di, j: j + dj }, slant: di && dj ? SLANT : 0 };
}
/** Keeps the list with the most promising place last, where it is cheap to take. Of equals, the newest goes first. */
function enlist(list, place) {
  let low = 0,
    high = list.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (list[middle].promise < place.promise) high = middle;
    else low = middle + 1;
  }
  list.splice(low, 0, place);
}

/**
 * Cheapest way from `start` to a cell that `isGoal` accepts. The place that promises the shortest whole way is always
 * looked at next: what it cost to get there, plus what is left at the very least.
 * @param {object} map  canStep(from, to), cost(from, to) in cells and never below 1, canEnd(cell),
 *   estimate(cell) never above the real cost
 * @returns {{cells: object[], costs: number[]}|null}  costs[n] = total up to cells[n]
 */
export function findPath({
  start,
  isGoal,
  canStep,
  cost = () => 1,
  canEnd = () => true,
  estimate = () => 0,
  limit = 5000
}) {
  const places = new Map(),
    waiting = [];
  const reach = (cell, spent, previous) => {
    const place = { cell, spent, previous, promise: spent + estimate(cell) };
    places.set(`${cell.i},${cell.j}`, place);
    enlist(waiting, place);
  };
  const cheapest = ({ i, j }) => places.get(`${i},${j}`)?.spent ?? Infinity;
  reach(start, 0, null);
  for (let looked = 0; waiting.length;) {
    const here = waiting.pop();
    // A better way to this cell was found while this one waited.
    if (here.spent > cheapest(here.cell)) continue;
    if (isGoal(here.cell) && canEnd(here.cell)) return wayTo(here);
    if (++looked > limit) return null;
    for (const { cell, slant } of around(here.cell)) {
      // Asking the map is slow: only when the step could be worth it.
      if (here.spent + 1 >= cheapest(cell) || !canStep(here.cell, cell)) continue;
      const spent = here.spent + cost(here.cell, cell) + slant;
      if (spent < cheapest(cell)) reach(cell, spent, here);
    }
  }
  return null;
}
/** Back from the last place to the first. */
function wayTo(last) {
  const way = [];
  for (let place = last; place; place = place.previous) way.push(place);
  way.reverse();
  return { cells: way.map(p => p.cell), costs: way.map(p => Math.round(p.spent * 100) / 100) };
}

/** How far along the path `budget` cells reach, stopping only where the token may stand. */
export function reachable({ cells, costs }, budget, canEnd = () => true) {
  let n = 0;
  for (let k = 1; k < cells.length; k++) if (costs[k] <= budget + 0.01 && canEnd(cells[k])) n = k;
  return n;
}
/**
 * Where a move has been, square by square, the start included: Foundry only tells the corners.
 * `jumps(waypoint)`: it appeared there without passing through anything. Those places are marked `jumped`.
 */
export function trailOf(origin, waypoints, size, jumps = () => false) {
  const trail = [{ x: origin.x, y: origin.y, elevation: origin.elevation ?? 0 }];
  for (const point of waypoints) {
    const from = trail.at(-1),
      to = { x: point.x, y: point.y, elevation: point.elevation ?? from.elevation };
    if (jumps(point)) {
      trail.push({ ...to, jumped: true });
      continue;
    }
    const steps = Math.max(1, Math.round(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) / size)),
      between = (a, b, n) => a + ((b - a) * n) / steps;
    for (let n = 1; n <= steps; n++)
      trail.push({
        x: between(from.x, to.x, n),
        y: between(from.y, to.y, n),
        elevation: between(from.elevation, to.elevation, n)
      });
  }
  return trail;
}
/** Does it go in anywhere along the trail, also when it goes on and out again? */
export const entersAlong = (trail, inside) => {
  const where = trail.map(inside);
  return where.some((now, n) => n > 0 && now && !where[n - 1]);
};
/** Steps taken inside, without the jumps. */
export const stepsInside = (trail, inside) => trail.slice(1).filter(p => !p.jumped && inside(p)).length;

/** Only the cells where the way begins, turns and ends: what Foundry needs as waypoints. */
export function corners(cells) {
  const heading = cells.slice(1).map((c, n) => `${c.i - cells[n].i} ${c.j - cells[n].j}`);
  // The first and the last have no heading on one side, so they differ and stay.
  return cells.filter((_, n) => cells.length === 1 || heading[n - 1] !== heading[n]);
}
/** Every point that Foundry says a movement goes through, done and still to do. */
export const wayOf = ({ passed, pending }) => [passed, pending].flatMap(leg => leg?.waypoints ?? []);

/** Chance to hit, 0 to 100. Natural 20 always hits, natural 1 never. */
export function hitChance({ bonus, ac, advantage = false, disadvantage = false, critical = 20 }) {
  const wins =
    Array.from({ length: 20 }, (_, n) => n + 1).filter(d => d >= critical || (d > 1 && d + bonus >= ac)).length / 20;
  const p = advantage === disadvantage ? wins : advantage ? 1 - (1 - wins) ** 2 : wins ** 2;
  return Math.round(p * 100);
}
/** Chance of a critical hit, 0 to 100. `always`: every hit is one (a paralyzed target within 5 ft). */
export function critChance({ critical = 20, advantage = false, disadvantage = false, always = false, hit = 0 }) {
  if (always) return hit;
  const p = Math.min(1, (21 - critical) / 20),
    q = advantage === disadvantage ? p : advantage ? 1 - (1 - p) ** 2 : p ** 2;
  return Math.round(q * 1000) / 10;
}
/** Average of a simple formula such as "7 + 1d4 - 1". Null when it is anything else. */
export function average(formula) {
  const text = String(formula ?? "")
    .replace(/\s+/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/^\+/, "");
  if (text === "") return 0;
  let sum = 0;
  if (!/^-?(?:\d+d\d+|\d+)(?:[+-]+(?:\d+d\d+|\d+))*$/.test(text)) return null;
  for (const [, signs, n, d] of text.matchAll(/([+-]*)(\d+)(?:d(\d+))?/g))
    sum += (signs.split("-").length % 2 ? 1 : -1) * (d ? (Number(n) * (Number(d) + 1)) / 2 : Number(n));
  return Math.floor(sum);
}

/** The same, height included: `z` is the elevation in cells, `tall` how many cells high it is. */
const gap3 = (a, b) => Math.max(gap(a, b), levelsApart(a, b));

/**
 * Where a move provokes. `steps` are the mover's footprints in order; each foe has { id, foot, reach (cells), always, onEnter }.
 * A footprint may have `z`, its elevation in cells: going up or down leaves reach too.
 * @returns {{at: number, id: string, enter: boolean}[]}  `at` = the step the mover stands on when it happens
 */
export function provoked(steps, foes, { disengaged = false } = {}) {
  // For the whole move, or only for its first steps.
  const free = typeof disengaged === "function" ? disengaged : () => disengaged,
    out = [],
    done = new Set();
  for (let n = 0; n < steps.length - 1; n++)
    for (const f of foes) {
      if (done.has(f.id)) continue;
      const near = gap3(steps[n], f.foot) <= f.reach,
        next = gap3(steps[n + 1], f.foot) <= f.reach;
      if (near && !next && (!free(n) || f.always)) {
        out.push({ at: n, id: f.id, enter: false });
        done.add(f.id);
      } else if (!near && next && f.onEnter) {
        out.push({ at: n + 1, id: f.id, enter: true });
        done.add(f.id);
      }
    }
  return out;
}
