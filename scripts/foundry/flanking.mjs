/** The house rule of flanking: an ally on the other side of the enemy, close to it and able to act. */
import { setting } from "../shared.mjs";
import { CANNOT_ACT } from "../engine/conditions.mjs";
import { between } from "../engine/cover.mjs";
import { alliesOf } from "./candidates.mjs";
import { distance, tokenOf } from "./facts.mjs";
import { spot } from "./units.mjs";

const boxOf = t => {
  const s = canvas.grid.size;
  const { x, y } = spot(t);
  return { x, y, w: (t.width ?? 1) * s, h: (t.height ?? 1) * s };
};
const middle = ({ x, y, w, h }) => ({ x: x + w / 2, y: y + h / 2 });
export function flanked(attacker, target) {
  if (setting("flanking") === "never" || !canvas?.grid) return false;
  const [me, foe] = [attacker, target].map(tokenOf);
  if (!me || !foe || !(distance(me, foe) <= 5)) return false;
  return alliesOf(attacker).some(ally => {
    const beside = tokenOf(ally);
    if (!beside || beside === foe || CANNOT_ACT.some(s => ally.statuses?.has(s)) || !(distance(beside, foe) <= 5))
      return false;
    return between(middle(boxOf(me)), middle(boxOf(beside)), boxOf(foe));
  });
}
