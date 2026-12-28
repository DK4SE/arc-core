/** Geometry of an area that starts at a creature's edge. Pure: no Foundry. */

/**
 * Where the area starts and which way it points, for the mouse at `to`.
 * @param {{x, y, width, height}} box  the creature's space
 * @param {number} step  the start keeps to points this far apart along the edge; 0: anywhere
 * @returns {{x: number, y: number, rotation: number}}  in degrees
 */
export function turnedTo({ x, y, width, height }, to, step = 0) {
  const middle = { x: x + width / 2, y: y + height / 2 },
    way = { x: to.x - middle.x, y: to.y - middle.y };
  if (!way.x && !way.y) way.x = 1;
  // From the middle towards the mouse, until the first edge.
  const reach = Math.min(
    way.x ? width / 2 / Math.abs(way.x) : Infinity,
    way.y ? height / 2 / Math.abs(way.y) : Infinity
  );
  const keep = (value, from) => (step ? from + Math.round((value - from) / step) * step : value),
    start = { x: keep(middle.x + way.x * reach, x), y: keep(middle.y + way.y * reach, y) },
    // With the mouse on the creature itself, away from its middle.
    inside = to.x > x && to.x < x + width && to.y > y && to.y < y + height,
    aim = inside ? way : { x: to.x - start.x, y: to.y - start.y };
  return { ...start, rotation: ((Math.atan2(aim.y, aim.x) * 180) / Math.PI + 360) % 360 };
}

/**
 * From where to where an area reaches in height, or null for one that has none of its own: a cone or a line follows
 * whoever makes it. A cube and a cylinder stand on the point that is aimed at, a sphere bursts around it.
 */
export function heightSpan(type, { at, size, height = 0 }) {
  if (!(size > 0)) return null;
  if (type === "sphere") return { bottom: at - size, top: at + size };
  if (type === "cube") return { bottom: at, top: at + size };
  return type === "cylinder" ? { bottom: at, top: at + (height || size) } : null;
}
/** The height that is meant: of the creature under the mouse, else of the lowest one inside, else of the caster. */
export const aimedHeight = ({ under = null, inside = [], own = 0 }) =>
  under ?? (inside.length ? Math.min(...inside) : own);
