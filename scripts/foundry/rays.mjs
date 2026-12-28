/**
 * Prismatic Spray: a die for each creature says which ray strikes it, and the ray says what its save was worth.
 * Prismatic Wall: whoever goes through it meets all seven, one after the other, each with a save of its own.
 */
import { nameOf } from "./log.mjs";
import { dealDamage } from "./perform.mjs";
import { show } from "./dice.mjs";
import { ask } from "./prompts.mjs";

const drawn = async () => {
  const roll = await new Roll("1d8").evaluate();
  await show(roll);
  return roll.total;
};
/** One ray, or two different throws of the die when the first says 8: "rerolling any 8". */
export async function draw(roll = drawn) {
  const first = await roll();
  if (first < 8) return [first];
  const out = [];
  // An end, for dice that only show 8.
  for (let tries = 0; out.length < 2 && tries < 50; tries++) {
    const n = await roll();
    if (n < 8) out.push(n);
  }
  return out;
}
/** The layers of a wall that are still there: those that were destroyed stay away for good. */
async function standing(flow, list) {
  const gone = await ask(flow.actor, {
    title: flow.item.name,
    text: "Which layers are already destroyed? Choose none when the wall is whole.",
    options: list.map((ray, i) => ({ id: String(i + 1), label: ray.name }))
  });
  return list.map((ray, i) => i + 1).filter(n => !gone.includes(String(n)));
}
/**
 * @param {object[]} results  who saved and how: { target, success, multiplier }
 * @param {Function} again  (target) → the same for one more save, or null
 */
export async function castRays(flow, { formula, list, every = false }, results, again) {
  const { log, actor } = flow,
    effects = (await flow.profiles()).map(p => p.effect),
    layers = every ? await standing(flow, list) : null;
  for (const first of results)
    for (const [i, n] of (layers ?? (await draw())).entries()) {
      const ray = list[n - 1],
        { target } = first,
        { success, multiplier } = (every && i ? await again(target) : null) ?? first;
      log.note(`${nameOf(target)}: ${ray.name} ${every ? "layer" : "ray"}`, "rainbow");
      if (ray.type) await dealDamage(target, formula, ray.type, log, { from: actor, multiplier, label: ray.name });
      if (!ray.effect || success) continue;
      const effect = effects.find(e => e.name.toLowerCase().includes(ray.effect));
      if (effect) await flow.applyEffect(target, effect, {});
      if (ray.note) log.note(ray.note, "triangle-exclamation");
    }
  return results;
}
