/** Cover on the map: walls, creatures in between, and the low walls a GM marked. The sums are in engine/cover.mjs. */
import { ID, setting } from "../shared.mjs";
import { SIZES } from "../engine/conditions.mjs";
import {
  cornersOf,
  coverFromWalls,
  creatureBetween,
  crosses,
  bestOf,
  coverBonus,
  COVER_NAMES
} from "../engine/cover.mjs";
import { apart } from "./planes.mjs";
import { heightOf, sightBlocked } from "./sight.mjs";
import { spot } from "./units.mjs";

const NOTHING = { degree: "none", why: null };
const unitOf = scene => scene.grid.distance || 5;
const boxOf = t => {
  const s = canvas.grid.size;
  const { x, y } = spot(t);
  return { x, y, w: (t.width ?? 1) * s, h: (t.height ?? 1) * s };
};
const middle = ({ x, y, w, h }) => ({ x: x + w / 2, y: y + h / 2 });
/** Bottom and top of a creature, in the scene's units. Whoever lies down hides nobody behind it. */
const spanOf = t => {
  const bottom = spot(t).elevation ?? 0,
    tall = heightOf(t) * unitOf(t.parent);
  return { bottom, top: bottom + (t.actor?.statuses?.has("prone") ? tall * 0.4 : tall) };
};
const chest = t => {
  const { bottom, top } = spanOf(t);
  return (bottom + top) / 2;
};
const sizeOf = t => Math.max(0, SIZES.indexOf(t.actor?.system.traits?.size ?? "med"));

const lowWalls = scene => [...(scene.walls ?? [])].filter(w => w.flags?.[ID]?.cover && !(w.door && w.ds === 1));

/**
 * The cover a token has from a place.
 * @param {object} from     { points: where it may look from, centre: {x, y, z}, skip: the token it comes from }
 * @returns {{degree: string, why: string|null}}
 */
function coverFrom({ points, centre, skip = null }, target) {
  const scene = target.parent;
  if (!setting("cover") || !canvas?.grid || scene !== canvas.scene) return NOTHING;
  const box = boxOf(target),
    corners = cornersOf(box),
    z = chest(target);
  let found = NOTHING;
  const add = (degree, why) => {
    if (bestOf(found.degree, degree) !== found.degree) found = { degree, why };
  };
  add(
    coverFromWalls(points, corners, (a, b) => sightBlocked({ ...a, elevation: centre.z }, { ...b, elevation: z })),
    "a wall"
  );
  for (const wall of lowWalls(scene)) {
    const [x1, y1, x2, y2] = wall.c,
      hidden = corners.filter(c => crosses(centre, c, { x: x1, y: y1 }, { x: x2, y: y2 })).length;
    if (hidden >= 2) add(wall.flags[ID].cover, "a low wall");
  }
  if (found.degree === "none" && setting("coverCreatures")) {
    const others = [...scene.tokens].filter(
      t =>
        t !== target &&
        t !== skip &&
        t.actor &&
        !t.hidden &&
        !t.actor.statuses?.has("dead") &&
        !apart(t.actor, target.actor)
    );
    const bodies = others.map(t => ({ ...boxOf(t), ...spanOf(t), size: sizeOf(t), name: t.name })),
      between = creatureBetween(centre, { ...middle(box), z }, bodies, sizeOf(target));
    if (between) add("half", between.name);
  }
  return found;
}
/** Cover of `target` against something that comes from `me`. */
export function coverBetween(me, target) {
  if (!me || !target || me === target || me.parent !== target.parent) return NOTHING;
  const box = boxOf(me);
  return coverFrom({ points: cornersOf(box), centre: { ...middle(box), z: chest(me) }, skip: me }, target);
}
/** Is there a creature between the two that is at least one size larger than the second one? */
export function screened(from, token) {
  const a = boxOf(from),
    b = boxOf(token),
    ends = [
      { ...middle(a), z: chest(from) },
      { ...middle(b), z: chest(token) }
    ];
  const bodies = [...token.parent.tokens]
    .filter(t => t !== from && t !== token && t.actor && !t.actor.statuses?.has("dead"))
    .map(t => ({ ...boxOf(t), ...spanOf(t), size: sizeOf(t) }));
  return !!creatureBetween(...ends, bodies, sizeOf(token) + 2);
}
/** The point an area spreads from. A cube has its own rules, so it gives none. */
function originOf(region) {
  const [shape] = region.shapes ?? [],
    { attachment, elevation } = region;
  if (attachment?.token) return attachment.token;
  if (!["circle", "cone", "line", "ellipse"].includes(shape?.type)) return null;
  const bottom = Number.isFinite(elevation?.bottom) ? elevation.bottom : 0;
  return { x: shape.x, y: shape.y, z: bottom + unitOf(region.parent) / 2 };
}
/** Cover against an area, measured from where it starts. */
export function coverFromArea(region, target) {
  const origin = target && region ? originOf(region) : null;
  if (!origin) return NOTHING;
  if (origin.documentName === "Token") return coverBetween(origin, target);
  return coverFrom({ points: [origin], centre: origin }, target);
}

/** "no benefit from Half Cover or Three-Quarters Cover": Sacred Flame says so itself. */
export const ignoresCover = item =>
  /(?:no benefit from|ignores?) (?:\S+ ){0,2}half[\s-]cover/i.test(
    String(item?.system?.description?.value ?? "")
      .replace(/<[^>]+>|&amp;|Reference\[|\]/gi, "")
      .replace(/halfcover/gi, "half cover")
  );
/**
 * What cover does to one Armor Class or Dexterity save, with its name.
 * Total Cover stops the choice of a target before this. Whoever aims anyway knows better than the map.
 * @returns {{bonus: number, name: string, by: string|null, label: string}|null}  label: name and by in one
 */
export function coverEffect({ degree, why }, actor, ignored = false) {
  if (degree === "total") return null;
  const bonus = coverBonus(degree, Number(actor.system.attributes?.ac?.cover) || 0, ignored);
  if (!bonus) return null;
  const name = ignored ? "cover ignored" : COVER_NAMES[degree];
  return { bonus, name, by: ignored ? null : why, label: ignored ? name : `${name}, ${why}` };
}
