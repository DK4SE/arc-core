/** How far and how high a creature jumps, and how far apart two of them are in height (2024). Pure; feet everywhere. */

/** What the text of a trait such as Standing Leap says, or null. */
export function readLeap(text) {
  const feet = kind => Number(String(text ?? "").match(new RegExp(`${kind} jump is up to (\\d+) feet`, "i"))?.[1]) || 0,
    [long, high] = [feet("long"), feet("high")];
  return long || high ? { long, high } : null;
}

/**
 * @param {object} o
 *   strength, dexterity  scores       ran       feet moved on foot right before the jump
 *   byDexterity          a Thief's or a cat's jump       runUp  feet of run-up it needs (5 for an Athlete)
 *   more                 feet added to both kinds        leap   { long, high } of a trait, with or without a run-up
 *   spell                the spell Jump: 30 feet for 10 feet of movement
 * @returns {{long: number, high: number, running: boolean, spell: boolean}}
 */
export function jumpsOf({
  strength = 10,
  dexterity = 10,
  ran = 0,
  byDexterity = false,
  runUp = 10,
  more = 0,
  leap = null,
  spell = false
}) {
  const score = byDexterity ? dexterity : strength,
    running = ran >= runUp,
    part = running ? 1 : 0.5,
    long = Math.floor(score * part) + more,
    high = Math.floor(Math.max(0, 3 + Math.floor((score - 10) / 2)) * part) + more;
  const best = { long: Math.max(long, leap?.long ?? 0), high: Math.max(high, leap?.high ?? 0) };
  if (!spell) return { ...best, running, spell: false };
  return { long: Math.max(30, best.long), high: Math.max(30, best.high), running, spell: true };
}

/**
 * Can it make this jump? `across` and `up` are in feet.
 * @returns {{cost: number, refusal: string|null}}
 */
export function judgeJump({ across, up }, can) {
  const cost = across + up,
    start = can.running ? "running" : "standing: some movement first doubles it";
  if (can.spell && across <= 30 && up <= 30) return { cost: Math.min(10, cost), refusal: null };
  if (across > can.long) return { cost, refusal: `It can jump ${can.long} ft far (${start}).` };
  if (up > can.high) return { cost, refusal: `It can jump ${can.high} ft high (${start}).` };
  return { cost, refusal: null };
}

/**
 * Squares between two creatures in height: 0 when they are at the same level, 1 when one is right above the other.
 * `z`: the elevation in squares; `tall`: how many squares high it is, 1 when missing.
 */
export const levelsApart = (a, b) => {
  const top = x => (x.z ?? 0) + (x.tall ?? 1) - 1;
  return Math.max(0, (b.z ?? 0) - top(a), (a.z ?? 0) - top(b));
};
