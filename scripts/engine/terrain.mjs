/** What burns, for how long, and how far a light reaches. Pure: numbers and names in, numbers out. */

/** Lights a creature can carry: how far they shine, in feet. `angle`: a beam instead of a circle.
 * `burns`: how many seconds it lasts. It is used up, so each one that is lit leaves the inventory. */
export const LIGHTS = {
  candle: { bright: 5, dim: 10, burns: 3600 },
  torch: { bright: 20, dim: 40, burns: 3600 },
  lamp: { bright: 15, dim: 45 },
  "lantern-hooded": { bright: 30, dim: 60 },
  "lantern-bullseye": { bright: 60, dim: 120, angle: 53 }
};

/**
 * Things that catch fire.
 *   whole   all of it burns at once; otherwise square by square
 *   lasts   rounds; `turn`: until the end of that turn, not its start
 *   when    the moments at which it hurts whoever is in the flames
 */
export const FUELS = {
  oil: { name: "Burning oil", whole: true, lasts: 2, turn: 1, formula: "5", when: ["enter", "turnEnd"] },
  web: { name: "Burning webs", whole: false, lasts: 1, turn: 0, formula: "2d4", when: ["turnStart"] }
};
/** The first turn at which a fire that starts now is out. Null outside a fight: there are no rounds to count. */
export const burnsUntil = (fuel, now) =>
  now ? { round: now.round + FUELS[fuel].lasts, turn: now.turn + FUELS[fuel].turn } : null;
export const isOut = (until, now) =>
  !!until && (now.round > until.round || (now.round === until.round && now.turn >= until.turn));

export const cellKey = ({ i, j }) => `${i},${j}`;
/** Does a footprint { i, j, h, w } stand on one of these squares? */
export function standsIn(foot, keys) {
  const set = new Set(keys);
  for (let i = 0; i < (foot.h ?? 1); i++)
    for (let j = 0; j < (foot.w ?? 1); j++) if (set.has(cellKey({ i: foot.i + i, j: foot.j + j }))) return true;
  return false;
}

/** What a GM can say about a region. */
export const KINDS = {
  water: "Underwater",
  light: "Lightly obscured (foliage, patchy fog)",
  heavy: "Heavily obscured (thick fog, smoke)",
  darkness: "Magical darkness",
  hazard: "Hazard: damage"
};
/** The hazard of a region at a moment, or null when it does nothing then. */
export function hazardOf(environment, when) {
  if (environment?.kind !== "hazard" || !environment[when] || !String(environment.formula ?? "").trim()) return null;
  const { formula, type, ability, dc, half } = environment;
  return {
    formula: String(formula),
    type: type || "fire",
    save: ability && Number(dc) > 0 ? { ability, dc: Number(dc), half: !!half } : null
  };
}
/** Squares of a path in the water: what each costs on top, for someone who walks and has no Swim Speed. */
export function waterCosts(wet, labours) {
  let sum = 0;
  return wet.map((w, n) => (sum += n && w && labours ? 1 : 0));
}
