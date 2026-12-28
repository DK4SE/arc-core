/** The catalogue of pieces: every contract is complete, every "never" is played, every claim about the game has a test. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { census, DAMAGE, LEVELS } from "./sheet/catalogue.mjs";
import { MOMENTS } from "./sheet/format.mjs";

const { used, options, unclaimed } = census();
test("every way the sheets write damage belongs to a piece, and every option is in its contract", () => {
  assert.deepEqual([...unclaimed], []);
  assert.deepEqual(
    [...options].filter(o => !(o in DAMAGE.pieces.damage.takes) && o !== "who"),
    []
  );
});
for (const [name, piece] of Object.entries(DAMAGE.pieces)) {
  test(`${name}: a case needs it, and its contract is complete`, () => {
    assert.ok(used[name].size, "no case uses it");
    const { undo, interrupt, decides } = { ...DAMAGE.common, ...piece };
    for (const field of [piece.does, piece.needs, piece.takes, undo, interrupt, decides]) assert.ok(field);
    assert.match(undo, /^(amount|swapped|made|nothing to undo):?/);
    for (const moment of piece.sets) assert.ok(MOMENTS.includes(moment), moment);
  });
  for (const [never, proof] of Object.entries(piece.never)) test(`${name}, never: ${never}`, proof);
  test(`${name}: what is said about the game leads to a test`, () => {
    assert.ok(["full", "partly", "no"].includes(piece.game.does));
    assert.ok(LEVELS.includes(piece.game.known));
    for (const [file, words] of piece.game.by)
      assert.ok(readFileSync(new URL(`./${file}.test.mjs`, import.meta.url), "utf8").includes(words), words);
  });
}
