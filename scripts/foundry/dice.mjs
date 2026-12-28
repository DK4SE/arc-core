/** Dice of these rolls that came up below their average, the worst first. */
export function lowDice(rolls) {
  const all = rolls.flatMap(roll =>
    (roll.dice ?? []).flatMap(die =>
      (die.results ?? [])
        .filter(result => result.active !== false && !result.discarded)
        .map(result => ({ roll, result, faces: die.faces, lost: (die.faces + 1) / 2 - result.result }))
    )
  );
  return all.filter(d => d.lost > 0).sort((a, b) => b.lost - a.lost);
}
/** Roll the worst dice again, and keep what comes: Empowered Spell, Piercer. Returns ["1 → 6", …]. */
export async function rerollLow(rolls, count) {
  const changed = [];
  for (const { roll, result, faces } of lowDice(rolls).slice(0, count)) {
    const again = await new Roll(`1d${faces}`).evaluate();
    await show(again);
    changed.push(`${result.result} → ${again.total}`);
    result.result = again.total;
    roll._total = roll._evaluateTotal();
  }
  return changed;
}
/** Show a roll with Dice So Nice, if it is there. Dice are only for show: an error here never stops a turn. */
export async function show(roll) {
  try {
    await game.dice3d?.showForRoll?.(roll, game.user, true);
  } catch (err) {
    console.warn("arc-core | 3D dice", err);
  }
}
