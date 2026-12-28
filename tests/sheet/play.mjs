import assert from "node:assert/strict";
import { ALL } from "./sheets.mjs";
import { Table } from "./table.mjs";

/** Play a situation. Every die has to be used, and every question of the sheet that needs a ruling has one. */
export function play({ who, play: commands, ...rest }, more, sheets = ALL) {
  const t = new Table({ who, ...rest }, sheets, more),
    proven = new Set();
  commands.forEach((command, i) => {
    const [what, ...args] = command,
      here = `${i + 1}. ${JSON.stringify(command)}`;
    try {
      if (what === "see") assert.deepEqual(t.see(args[0]), args[1]);
      else if (what === "holds") {
        assert.deepEqual(t.see(args[1]), args[2]);
        proven.add(args[0]);
      } else if (what === "refused") {
        const [id, use, opts, never] = args;
        assert.ok(t.refusal(id, t.path(use), opts), "it was allowed");
        if (never) proven.add(never);
      } else t.play(command);
    } catch (error) {
      error.message = `${here}: ${error.message}`;
      throw error;
    }
  });
  assert.deepEqual(t.s.dice, [], "dice that nobody rolled");
  assert.deepEqual(t.s.open, [], "the GM has to rule on this first");
  return { table: t, proven };
}
