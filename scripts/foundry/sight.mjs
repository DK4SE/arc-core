/** Light, senses and hiding on the map. Turned off by the "light" setting, or on scenes without token vision. */
import { ID, setting } from "../shared.mjs";
import { apart, away, ethereal, ETHEREAL_SIGHT } from "./planes.mjs";
import { perceive, passiveIn, isFaint, OBSCURING, OVERGROWN, VEILING, DARKENING, LIGHTING } from "../engine/senses.mjs";
import { inFeet, spot } from "./units.mjs";

/** How tall a token is, in squares. Foundry has a depth for it; without one it is as tall as it is wide. */
export const heightOf = t => Math.max(1, t.depth ?? 1, Math.min(Math.round(t.width ?? 1), Math.round(t.height ?? 1)));
/** Does something that blocks sight cross this one line? */
export function sightBlocked(from, to) {
  const backend = CONFIG.Canvas?.polygonBackends?.sight;
  if (!backend) return false;
  try {
    return backend.testCollision(from, to, { type: "sight", mode: "any" });
  } catch {
    return false;
  }
}
const mid = t => {
  const s = canvas.grid.size,
    { x, y, elevation } = spot(t);
  return { x: x + (t.width * s) / 2, y: y + (t.height * s) / 2, elevation: elevation ?? 0 };
};
/** The light at a token for rules that punish it. "sun": bright, on a scene in sunlight. Null when nobody can say. */
export function standsIn(token) {
  if (!token || !setting("light")) return null;
  const sun = !!token.parent?.flags?.[ID]?.sunlight;
  if (!sun && !canvas?.scene?.tokenVision) return null;
  const light = lightAt(token);
  return sun && light === "bright" ? "sun" : light;
}
/** "bright", "dim", "dark" or "magical" at a token. */
export function lightAt(token) {
  const scene = canvas?.scene,
    effects = canvas?.effects;
  if (!setting("light")) return "bright";
  if (insideArea(token, DARKENING) || onGround(token, "darkness")) return "magical";
  if (insideArea(token, LIGHTING) || !scene?.tokenVision || !effects?.lightSources) return "bright";
  const p = mid(token),
    inside = s => {
      try {
        return s.active !== false && s.shape?.contains?.(p.x, p.y);
      } catch {
        return false;
      }
    };
  for (const s of effects.darknessSources ?? []) if (inside(s)) return "magical";
  const global = scene.environment?.globalLight,
    level = scene.environment?.darknessLevel ?? 0;
  if (global?.enabled && level >= (global.darkness?.min ?? 0) && level <= (global.darkness?.max ?? 1))
    return global.bright === false ? "dim" : "bright";
  // No lights and no darkness set: the GM is not using light on this scene.
  const sources = [...effects.lightSources];
  if (!sources.length && level === 0) return "bright";
  let out = "dark";
  for (const s of sources) {
    if (!inside(s)) continue;
    // A torch on the floor does not reach the ceiling.
    const up = (p.elevation - (Number(s.elevation ?? s.data?.elevation) || 0)) / (scene.grid?.distance || 5),
      d = Math.hypot(s.x - p.x, s.y - p.y, up * canvas.grid.size);
    if (d <= (s.data?.bright ?? 0)) return "bright";
    if (d <= (s.data?.dim ?? 0)) out = "dim";
  }
  return out;
}
/** Is this token out of sight of all of these, only because it is on the other plane? */
export const planeHides = (token, viewers) =>
  viewers.length > 0 &&
  viewers.every(v => apart(v.actor, token.actor)) &&
  viewers.every(v => look(v, token, feetBetween(v, token)).why === "on another plane");
const feetBetween = (a, b) => {
  const { size, distance = 5 } = canvas.scene.grid,
    [p, q] = [mid(a), mid(b)];
  return inFeet((Math.hypot(p.x - q.x, p.y - q.y) / size) * distance);
};
/** Is the token inside a spell's area that blocks sight, or a region the GM marked so? */
export const obscured = token => insideArea(token, OBSCURING) || onGround(token, "heavy");
/** The areas of plants that take 4 feet of movement for each foot. */
export const overgrowths = scene => [...(scene?.regions ?? [])].filter(r => belongsTo(r, OVERGROWN));
const veiled = token => insideArea(token, VEILING) || onGround(token, "light");
/** What a GM wrote on the regions a token is in: "water", "light", "heavy", "darkness"… (ui/windows.mjs). */
export const onGround = (token, kind) =>
  setting("environment") &&
  [...(token?.parent?.regions ?? [])].some(r => r.flags?.[ID]?.environment?.kind === kind && within(token, r));
function within(token, region) {
  try {
    void region.polygonTree;
    return token.testInsideRegion(region);
  } catch {
    return false;
  }
}
/** Is it inside the area of one of these spells? */
function insideArea(token, spells) {
  return [...(token.parent?.regions ?? [])].some(r => belongsTo(r, spells) && within(token, r));
}
function belongsTo(region, spells) {
  const uuid = region.flags?.dnd5e?.item,
    item = uuid && fromUuidSync(uuid, { strict: false });
  return !!item && spells.includes(item.identifier ?? item.system?.identifier);
}
/** A wall between two tokens: no straight line from one to the middle or a corner of the other is free. */
export function walled(a, b) {
  const s = canvas?.grid?.size;
  if (!a || !b || !s || a.parent !== canvas.scene) return false;
  const from = mid(a),
    to = mid(b),
    q = s * 0.4;
  return [
    [0, 0],
    [q, q],
    [-q, q],
    [q, -q],
    [-q, -q]
  ].every(([x, y]) => sightBlocked(from, { ...to, x: to.x + x, y: to.y + y }));
}
const carries = (actor, id) => !!actor.items?.some?.(i => (i.identifier ?? i.system?.identifier) === id);
const senses = actor => {
  const s = actor.system.attributes?.senses ?? {},
    r = s.ranges ?? s,
    k = ["m", "meter"].includes(s.units) ? 1 / 0.3 : 1;
  return {
    darkvision: (r.darkvision ?? 0) * k,
    blindsight: (r.blindsight ?? 0) * k,
    tremorsense: (r.tremorsense ?? 0) * k,
    truesight: (r.truesight ?? 0) * k,
    devilsSight: carries(actor, "devils-sight") ? 120 : 0,
    invisible: [...(actor.effects ?? [])].some(e => e.active && /see invisib/i.test(e.name))
  };
};
export const hiddenEffect = actor =>
  [...(actor?.effects ?? [])].find(e => e.active && e.flags?.[ID]?.effect?.source === "hide");
/** Does `a` perceive this far with a sense that no illusion fools? */
export const pierces = (a, distance) => {
  const { blindsight = 0, truesight = 0 } = a?.actor ? senses(a.actor) : {};
  return Math.max(blindsight, truesight) >= Math.max(distance, 1);
};
const seesInTheDark = (senses, distance) => senses.darkvision > 0 && senses.darkvision >= distance;
/** Is `b` hard to notice for `a`, as in Dim Light? A Perception check that relies on sight has Disadvantage. */
export const faint = (a, b, distance) =>
  setting("light") &&
  isFaint({ light: lightAt(b), darkvision: seesInTheDark(senses(a.actor), distance), veiled: veiled(b) });
/** Invisible for another reason than hiding. */
const trulyInvisible = (actor, hide) =>
  !!actor.statuses?.has("invisible") &&
  (!hide || [...(actor.effects ?? [])].some(e => e !== hide && e.active && e.statuses?.has("invisible")));
/** The verdict on whether `a` sees `b`, with the reason. `plainly`: as if it were not hiding. */
export function look(a, b, distance, { plainly = false } = {}) {
  if (!a?.actor || !b?.actor) return { sees: true, why: null };
  const mine = a.actor,
    theirs = b.actor,
    light = lightAt(b),
    s = senses(mine),
    hide = hiddenEffect(theirs),
    dark = seesInTheDark(s, distance);
  return perceive({
    distance,
    light,
    senses: s,
    blinded: !!mine.statuses?.has("blinded"),
    invisible: plainly ? trulyInvisible(theirs, hide) : !!theirs.statuses?.has("invisible"),
    obscured: obscured(b) || obscured(a),
    wall: walled(a, b),
    // Whoever is on the Ethereal Plane still sees a little of this one.
    planes: apart(mine, theirs) && !(ethereal(mine) && !away(theirs) && distance <= ETHEREAL_SIGHT),
    umbral: carries(theirs, "umbral-sight"),
    hiddenDC: hide && !plainly ? hide.flags[ID].effect.dc : null,
    passive: passiveIn(mine.system.skills?.prc?.passive ?? 10, light, dark, veiled(b))
  });
}
