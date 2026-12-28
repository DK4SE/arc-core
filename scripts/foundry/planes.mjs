/** The Ethereal Plane: who is on it, who can look into it, and how a creature moves there and comes back. */
import { listen } from "../entrance.mjs";
import { setting } from "../shared.mjs";
import { gap } from "../engine/path.mjs";

/** On the Ethereal Plane, in a world where that matters. */
export const ethereal = actor => !!setting("ethereal") && !!actor?.statuses?.has("ethereal");
/** Banished: in a demiplane of its own, where nobody is with it. Its token only keeps the place it comes back to. */
export const away = actor => [...(actor?.effects ?? [])].some(e => e.active && e.name === "Banished");
/** Nothing that happens here reaches it. */
export const elsewhere = actor => ethereal(actor) || away(actor);
/** On different planes: they cannot touch each other, for good or ill. */
export const apart = (a, b) => ethereal(a) !== ethereal(b) || (a !== b && (away(a) || away(b)));
/** From the Ethereal Plane, this much of the Material Plane can be seen. */
export const ETHEREAL_SIGHT = 60;

/** A way of moving that walls do not stop. Has to exist before the game is ready. */
export function registerEtherealMovement() {
  const { actions } = CONFIG.Token.movement;
  actions[ETHEREAL] ??= {
    label: "Ethereal",
    icon: "fa-solid fa-ghost",
    img: "systems/dnd5e/icons/svg/statuses/ethereal.svg",
    order: 10,
    walls: null,
    terrainAction: null,
    canSelect: token => ethereal(token?.actor)
  };
}
export const ETHEREAL = "ethereal";

/**
 * The nearest cell where nobody stands, and how many cells away it is.
 * @param {{i, j, w, h}} foot  where it is now
 * @param {(cell) => boolean} free
 */
export function nearestFree(foot, free, limit = 30) {
  if (free(foot)) return { cell: foot, steps: 0 };
  for (let r = 1; r <= limit; r++) {
    const ring = [];
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++)
        if (Math.max(Math.abs(i), Math.abs(j)) === r)
          ring.push({ ...foot, i: foot.i + i, j: foot.j + j, far: i * i + j * j });
    const cell = ring.sort((a, b) => a.far - b.far).find(free);
    if (cell) return { cell, steps: r };
  }
  return null;
}
/** Is this footprint clear of all the others? */
export const clearOf = (foot, others) => others.every(o => gap(foot, o) > 0);

/** Players do not see what is on the other plane, unless one of their tokens has a way to. */
export function registerPlaneSight(planeHides) {
  const hide = token => {
    if (game.user.isGM || !token.visible || !token.document?.actor || !setting("ethereal")) return;
    if (token.document.isOwner || !planeHides(token.document, viewers())) return;
    token.visible = false;
    if (token.mesh) token.mesh.visible = false;
  };
  listen("refreshToken", (token, flags) => {
    if (flags?.refreshVisibility || flags?.refreshState) hide(token);
  });
  for (const event of ["createActiveEffect", "deleteActiveEffect", "updateActiveEffect"])
    listen(event, effect => {
      if (effect.statuses?.has("ethereal") && canvas?.ready) canvas.perception.update({ refreshVision: true });
    });
}
/** The tokens this user looks through: the selected ones, or else all of its own. */
function viewers() {
  const chosen = canvas.tokens.controlled.map(t => t.document),
    own = [...canvas.scene.tokens].filter(t => t.isOwner && t.actor);
  return chosen.length ? chosen : own;
}
export const isPlaneEffect = effect => effect?.parent?.documentName === "Actor" && !!effect.statuses?.has("ethereal");
