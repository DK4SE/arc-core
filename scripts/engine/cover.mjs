/**
 * How much stands between an attacker and its target. Pure: places in, a degree of cover out.
 * The table's way with a grid: from the attacker's best corner, a line to each corner of the target.
 */
export const DEGREES = ["none", "half", "threeQuarters", "total"];
export const BONUS = { none: 0, half: 2, threeQuarters: 5, total: Infinity };
/** Only the best cover counts: two kinds of Half Cover still are Half Cover. */
export const bestOf = (...degrees) =>
  degrees.reduce((a, b) => (DEGREES.indexOf(b) > DEGREES.indexOf(a) ? b : a), "none");

/** Corners of a box, a little inside it: a wall along the edge of a square belongs to no one. */
export function cornersOf({ x, y, w, h }, inset = 0.1) {
  const [a, b] = [w * inset, h * inset];
  return [
    { x: x + a, y: y + a },
    { x: x + w - a, y: y + a },
    { x: x + a, y: y + h - b },
    { x: x + w - a, y: y + h - b }
  ];
}

/**
 * Cover from walls. `blocked(from, to)` says whether something is in the way of one line.
 * One or two lines blocked: Half. Three or four: Three-Quarters. Every line from everywhere: Total.
 * @param {object[]} origins  places it may look from; the one with the best view counts
 */
export function coverFromWalls(origins, corners, blocked) {
  let least = Infinity;
  for (const from of origins) {
    const n = corners.filter(to => blocked(from, to)).length;
    if (n < least) least = n;
    if (!least) return "none";
  }
  return least >= corners.length ? "total" : least >= 3 ? "threeQuarters" : "half";
}

/** Where the segment a→b runs inside a box, as two fractions of its length; null when it misses the box. */
export function through(a, b, { x, y, w, h }) {
  let [t0, t1] = [0, 1];
  for (const [p, d, low, high] of [
    [a.x, b.x - a.x, x, x + w],
    [a.y, b.y - a.y, y, y + h]
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (p <= low || p >= high) return null;
      continue;
    }
    const [t, u] = [(low - p) / d, (high - p) / d].sort((m, n) => m - n);
    t0 = Math.max(t0, t);
    t1 = Math.min(t1, u);
  }
  return t1 - t0 > 1e-6 ? [t0, t1] : null;
}
/** Do the segments a→b and c→d cross? */
export function crosses(a, b, c, d) {
  const side = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
}

/**
 * Do two attackers have it between them? The line from one to the other has to go in at one side of it (or a corner)
 * and out at the opposite one.
 */
export function between(a, b, { x, y, w, h }) {
  const across = (from, to, low, high, other, side, length) =>
    [low, high].every(edge => {
      const t = (edge - from) / (to - from),
        at = other[0] + (other[1] - other[0]) * t;
      return t >= 0 && t <= 1 && at >= side - 1e-6 && at <= side + length + 1e-6;
    });
  return across(a.x, b.x, x, x + w, [a.y, b.y], y, h) || across(a.y, b.y, y, y + h, [a.x, b.x], x, w);
}

/**
 * Does a creature stand in the way? Every line from middle to middle has to pass through its body, at its height.
 * @param {object} from, to  { x, y, z }: middles, `z` in feet
 * @param {object[]} bodies  [{ x, y, w, h, bottom, top, size }]
 * @param {number} size      size of the target: something much smaller hides nothing of it
 */
export const creatureBetween = (from, to, bodies, size) =>
  bodies.find(body => {
    if (body.size < size - 1) return false;
    const shrink = { x: body.x + body.w * 0.1, y: body.y + body.h * 0.1, w: body.w * 0.8, h: body.h * 0.8 },
      part = through(from, to, shrink);
    if (!part) return false;
    const z = from.z + ((to.z - from.z) * (part[0] + part[1])) / 2;
    return z >= body.bottom && z <= body.top;
  }) ?? null;

/**
 * What the map adds to an Armor Class or a Dexterity save.
 * @param {string} degree  from the map
 * @param {number} worn    the cover bonus the sheet counts already, from a status or a spell
 * @param {boolean} ignored  the attack takes no notice of Half and Three-Quarters Cover
 */
export function coverBonus(degree, worn = 0, ignored = false) {
  if (degree === "total") return Infinity;
  return ignored ? 0 - worn : Math.max(0, BONUS[degree] - worn);
}
export const COVER_NAMES = { half: "Half Cover", threeQuarters: "Three-Quarters Cover", total: "Total Cover" };
