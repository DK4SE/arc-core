/**
 * An area while dnd5e asks for its place: white frames on whom it would catch, how many that are, and at what height
 * it bursts. Foundry draws the area itself. dnd5e gives an area no height, so a Fireball on the ground would burn
 * whoever flies 100 feet above it: here it gets one as soon as somebody is above or below it.
 */
import { listen } from "../entrance.mjs";
import { setting } from "../shared.mjs";
import { inside, tokenOf } from "../foundry/facts.mjs";
import { canvasFeet, spot } from "../foundry/units.mjs";
import { heightSpan, aimedHeight } from "../engine/anchor.mjs";
import { wipe, drawFrame, showBadge, hideBadge } from "./overlay.mjs";
import { session, length, under, visible } from "./session.mjs";

/** The use whose area is being placed: { activity, chosen, at, cut }. `chosen`: a height somebody asked for. */
let placed = null,
  shown = null;
export const forgetArea = () => {
  shown = null;
};
const STEP = 5;

export function registerAreas() {
  listen("dnd5e.preCreateMeasuredTemplate", activity => {
    placed = { activity, chosen: null, at: null, cut: false };
  });
  listen("dnd5e.createMeasuredTemplate", (activity, regions) => {
    const mine = placed;
    placed = null;
    if (!setting("enabled") || mine?.activity !== activity || !mine.cut) return;
    for (const region of regions ?? []) {
      const span = spanOf(activity, region.shapes?.[0], mine.at);
      if (span) region.elevation = { ...region.elevation, ...span };
    }
  });
}
/** { bottom, top } of the area at this height, or null for one that has none. */
function spanOf(activity, shape, at) {
  const { type, height, units } = activity.target?.template ?? {},
    grid = canvas.scene.grid,
    size = ((shape?.radius ?? shape?.width ?? 0) / canvas.grid.size) * grid.distance,
    // Written on the sheet in its own units.
    tall = units === grid.units ? Number(height) : canvasFeet((Number(height) || 0) / (units === "m" ? 0.3 : 1));
  return at === null ? null : heightSpan(type, { at, size, height: tall || 0 });
}

export function areaTick() {
  if (!canvas?.ready) return;
  const area = canvas.regions?._placementContext?.preview?.document,
    { last } = session,
    key = area
      ? JSON.stringify([
          area.shapes?.map?.(s => s.toObject?.() ?? s) ?? "",
          last?.clientX,
          last?.clientY,
          placed?.chosen
        ])
      : null;
  if (key === shown) return;
  shown = key;
  wipe();
  if (!area) return hideBadge();
  const caught = whom(area);
  for (const token of caught) drawFrame(token);
  if (last && setting("enabled")) showBadge(last, said(caught));
}
/** Everyone in it, at the height it would have. */
function whom(area) {
  const flat = copyOf(area),
    below = flat ? [...canvas.scene.tokens].filter(t => visible(t) && inside(t, flat)) : [];
  if (!placed) return below;
  const me = tokenOf(placed.activity.actor);
  placed.at =
    placed.chosen ??
    aimedHeight({
      under: session.last ? under(session.last)?.elevation : null,
      inside: below.map(t => spot(t).elevation ?? 0),
      own: (me && spot(me).elevation) ?? 0
    });
  const span = spanOf(placed.activity, area.shapes?.[0], placed.at),
    whole = span && copyOf(area, span);
  if (!whole) {
    placed.at = null;
    return below;
  }
  const caught = below.filter(t => inside(t, whole));
  placed.cut = placed.chosen !== null || caught.length < below.length;
  return caught;
}
function said(caught) {
  const me = placed && tokenOf(placed.activity.actor),
    foes = me ? caught.filter(t => t.disposition !== me.disposition).length : 0,
    friends = caught.length - foes,
    count = (n, one, many) => n > 0 && `${n} ${n === 1 ? one : many}`,
    whom = me
      ? [count(foes, "enemy", "enemies"), count(friends, "ally", "allies")].filter(Boolean).join(", ")
      : count(caught.length, "creature", "creatures");
  const high = placed && placed.at !== null && (placed.cut || placed.at !== (me?.elevation ?? 0));
  return [
    whom || "Nobody inside",
    high && `Aimed height: ${placed.at > 0 ? "+" : ""}${length(placed.at)}`,
    high && "Page Up and Page Down change it"
  ];
}
/** Page Up and Page Down: higher or lower. True when the key was used. */
export function areaKey({ key }) {
  const way = { PageUp: 1, PageDown: -1 }[key];
  if (!way || !Number.isFinite(placed?.at) || !canvas.regions?._placementContext) return false;
  placed.chosen = placed.at + way * canvasFeet(STEP);
  return true;
}
function copyOf(area, span = null) {
  try {
    const { _id, ...data } = area.toObject();
    if (span) data.elevation = { ...data.elevation, ...span };
    return new CONFIG.Region.documentClass({ ...data, name: "preview" }, { parent: canvas.scene });
  } catch {
    return null;
  }
}
