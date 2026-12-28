/** Where the enemies can look, for somebody who wants to hide. Drawn apart from the ways and the frames, and only here. */
import { watchersOf, isHiding } from "../foundry/stunts.mjs";
import { spot } from "../foundry/units.mjs";

const SEEN = 0xe0473c,
  UNSEEN = 0xf0b429;
let layer = null;

export function hideWatch() {
  if (layer?.destroyed === false) layer.destroy({ children: true });
  layer = null;
}
/** What a creature could see from its place, walls counted. Null when Foundry cannot say. */
function viewOf(token) {
  const s = canvas.grid.size,
    { x, y, elevation } = spot(token),
    from = {
      x: x + (token.width * s) / 2,
      y: y + (token.height * s) / 2,
      elevation: elevation ?? 0
    };
  try {
    return CONFIG.Canvas.polygonBackends.sight.create(from, { type: "sight", level: canvas.level });
  } catch {
    return null;
  }
}
/**
 * Red: the view of an enemy that sees the token where it stands. Yellow: of one that does not.
 * Without `always` it is only drawn while the token is hiding. Returns how many of each.
 */
export function showWatch(token, { always = false } = {}) {
  hideWatch();
  if (!token || !canvas.ready || !(always || isHiding(token))) return { seen: 0, unseen: 0 };
  const list = watchersOf(token);
  layer = new PIXI.Container();
  layer.eventMode = "none";
  // The ones that matter on top.
  for (const { token: foe, sees } of [...list].sort((a, b) => a.sees - b.sees)) {
    const view = viewOf(foe);
    if (!view?.points?.length) continue;
    const color = sees ? SEEN : UNSEEN;
    layer.addChild(
      new PIXI.Graphics()
        .lineStyle({ width: 2, color, alpha: 0.55 })
        .beginFill(color, sees ? 0.16 : 0.09)
        .drawPolygon([...view.points])
        .endFill()
    );
  }
  canvas.controls.addChild(layer);
  const seen = list.filter(w => w.sees).length;
  return { seen, unseen: list.length - seen };
}
