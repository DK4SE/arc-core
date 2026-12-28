/**
 * Walking together without walking on each other. Tokens move at an even speed, so where everybody will be is known
 * beforehand, and with it the best moment to set out. Pure: a walk is { points, since, speed, half }: the middle of the
 * token at every corner, when it begins (ms), pixels in a millisecond, and half the token's size.
 */
/** So often it is looked at, in milliseconds. */
const TICK = 50,
  /** Nearer than this is too near. 1 = side by side. */
  ROOM = 0.8,
  /** What a moment of waiting costs, against a moment of being on top of somebody. */
  PRICE = 0.05;
const lengthOf = points =>
  points.slice(1).reduce((sum, p, n) => sum + Math.hypot(p.x - points[n].x, p.y - points[n].y), 0);
/** When it arrives. */
export const overAt = ({ points, since, speed }) => since + lengthOf(points) / speed;
/** Where it is at a moment. */
export function placeAt({ points, since, speed }, time) {
  let left = Math.max(0, time - since) * speed;
  for (let n = 1; n < points.length; n++) {
    const [a, b] = [points[n - 1], points[n]],
      long = Math.hypot(b.x - a.x, b.y - a.y);
    if (left < long) return { x: a.x + ((b.x - a.x) * left) / long, y: a.y + ((b.y - a.y) * left) / long };
    left -= long;
  }
  return points.at(-1);
}
/** The same walk, as late or as early as the token really is: at `time` it was seen at `spot`. */
export function seenAt(walk, spot, time) {
  const { points, since, speed } = walk;
  if (time <= since) return walk;
  const due = (time - since) * speed;
  let gone = 0,
    best = null;
  for (let n = 1; n < points.length; n++) {
    const [a, b] = [points[n - 1], points[n]],
      [dx, dy] = [b.x - a.x, b.y - a.y],
      long = Math.hypot(dx, dy) || 1,
      part = Math.min(long, Math.max(0, ((spot.x - a.x) * dx + (spot.y - a.y) * dy) / long)),
      off = Math.hypot(a.x + (dx * part) / long - spot.x, a.y + (dy * part) / long - spot.y),
      // Where the way crosses itself, the likelier of the two.
      doubt = off + Math.abs(gone + part - due) / 100;
    if (off < walk.half && (!best || doubt < best.doubt)) best = { doubt, far: gone + part };
    gone += long;
  }
  return best ? { ...walk, since: time - best.far / speed } : walk;
}
/**
 * How long to wait before setting out, in milliseconds, so that it comes as little as possible over the others.
 * `leader`: the walk of whoever it follows. It never arrives before that one, not even when it stood in front.
 */
export function bestWait(mine, others, leader) {
  const from = mine.since,
    busy = others.filter(walk => overAt(walk) > from);
  if (!busy.length) return 0;
  const ticks = until => Math.ceil(Math.max(0, until - from) / TICK),
    last = ticks(Math.max(...busy.map(overAt))),
    long = ticks(overAt(mine)),
    first = leader ? Math.min(last, ticks(from + overAt(leader) - overAt(mine))) : 0,
    spots = (walk, count) => Array.from({ length: count + 1 }, (_, n) => placeAt(walk, from + n * TICK)),
    own = spots(mine, long),
    theirs = busy.map(walk => ({ reach: walk.half + mine.half, at: spots(walk, last + long) }));
  const tooNear = (p, n) =>
    theirs.reduce((sum, { reach, at }) => {
      const apart = Math.hypot(p.x - at[n].x, p.y - at[n].y) / reach;
      return sum + Math.max(0, ROOM - apart);
    }, 0);
  let best = { wait: first, cost: Infinity };
  for (let wait = first; wait <= last; wait++) {
    let cost = wait * PRICE;
    for (let n = 0; n <= last + long && cost < best.cost; n++)
      cost += tooNear(own[Math.min(long, Math.max(0, n - wait))], n);
    if (cost < best.cost) best = { wait, cost };
  }
  return best.wait * TICK;
}
