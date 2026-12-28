/** What a creature gets back by its own choice: spell slots, up to so many levels in all. */
import { act } from "./authority.mjs";
import { ask } from "./prompts.mjs";
import { nameOf } from "./log.mjs";

/** No feature of the books gives back a slot above this level. */
const HIGHEST = 5;

/** The levels of ordinary slots with one spent: [{ key, level, left }], lowest first. */
export const spentLevels = actor =>
  Object.entries(actor?.system.spells ?? {})
    .map(([key, s]) => ({
      key,
      level: Number(/^spell(\d)$/.exec(key)?.[1] ?? 0),
      left: (s.max ?? 0) - (s.value ?? 0)
    }))
    .filter(s => s.level > 0 && s.level <= HIGHEST && s.left > 0)
    .sort((a, b) => a.level - b.level);

/** Arcane Recovery and the like: one slot after another, until the levels run out or the player has enough. Or just one. */
export async function recoverSlots(actor, levels, name, log, { img, one } = {}) {
  let left = levels;
  const back = [];
  for (;;) {
    const options = spentLevels(actor)
      .filter(s => s.level <= left)
      .map(s => ({ id: s.key, label: `Level ${s.level} slot (${s.left} spent)`, img }));
    if (!options.length) break;
    const text = one
        ? `Choose a slot to recover, of level ${left} or lower.`
        : `Choose a slot to recover. ${left} level${left === 1 ? "" : "s"} left. No answer: enough.`,
      [key] = await ask(actor, { title: name, text, options });
    const chosen = spentLevels(actor).find(s => s.key === key && s.level <= left);
    if (!chosen || !log.did(await act("slot", { actor: actor.uuid, key, delta: 1 }))) break;
    back.push(chosen.level);
    if (one) break;
    left -= chosen.level;
  }
  const said = back.length ? `recovers slots of level ${back.join(", ")}` : "recovers no spell slot";
  log.note(`${nameOf(actor)} ${said} (${name})`, "battery-full");
}
