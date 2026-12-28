/**
 * "The beholder randomly shoots one of the following rays (roll 1d10; reroll if it has already used that ray during this
 * turn)". On the sheet each ray is a feature of its own, "Eye Rays: 4: Slowing Ray": the die says which one it is.
 */
import { show } from "./dice.mjs";
import { wasUsed } from "./authority.mjs";

const DRAWN = /\brandomly shoots one of the following\b.*?\b1d(\d+)\b/is;

/** @returns {{ faces: number, rays: Map<number, Item> }|null}  null for any other item */
export function raysOf(item) {
  const faces = Number(DRAWN.exec(item?.system?.description?.value ?? "")?.[1]);
  if (!faces) return null;
  const rays = new Map(),
    start = `${item.name}: `;
  for (const other of item.actor?.items ?? []) {
    const n = other.name.startsWith(start) ? parseInt(other.name.slice(start.length), 10) : NaN;
    if (n >= 1 && n <= faces) rays.set(n, other);
  }
  // With one missing, the die could show something that is not there.
  return rays.size === faces ? { faces, rays } : null;
}
const keyOf = (item, n) => `${item.system.identifier || item.id}-${n}`;

/**
 * Roll until there is a ray that was not used in this turn.
 * @param {Set<number>} drawn  those of this use, for whoever is not in a fight
 * @returns {Promise<{ n: number, ray: Item, key: string }|null>}  null when every ray was used
 */
export async function drawRay(item, { faces, rays }, drawn = new Set()) {
  const free = n => !drawn.has(n) && !wasUsed(item.actor, keyOf(item, n));
  if (![...rays.keys()].some(free)) return null;
  for (;;) {
    const roll = await new Roll(`1d${faces}`).evaluate();
    if (!free(roll.total)) continue;
    await show(roll);
    drawn.add(roll.total);
    return { n: roll.total, ray: rays.get(roll.total), key: keyOf(item, roll.total) };
  }
}
