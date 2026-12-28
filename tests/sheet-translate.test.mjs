/**
 * The prototype of the translator. The first tests use sentences of their own. The last ones need the official texts,
 * and are skipped where those are not at hand.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { play } from "./sheet/play.mjs";
import { readable } from "./sheet/texts.mjs";
import { translate } from "./sheet/translate.mjs";

const read = (text, more = {}, others = []) =>
  translate(
    { monster: "Marsh Newt", page: 1, name: "Test", kind: "action", cost: "action", text, activities: [], ...more },
    others
  );
const states = ({ lines }) => lines.map(l => l.state);

test("a save, its damage, and a condition with its time", () => {
  const found = read(
    "Constitution Saving Throw: DC 12, each creature in a 20-foot Cone. Failure: 9 (2d8) Cold damage, and the target has the Prone condition until the end of the newt's next turn. Success: Half damage."
  );
  assert.deepEqual(states(found), ["understood", "understood", "understood"]);
  const [{ each, do: steps }] = found.sheet.uses.use.steps;
  assert.deepEqual(each, { shape: "cone", feet: 20 });
  assert.deepEqual(steps[0].onSuccess, [{ damage: { dice: "2d8", type: "cold", half: true } }]);
  assert.deepEqual(found.sheet.states.prone.lasts, { turn: "end", whose: "source", next: true });
});
test("a condition that is the reason for an end is not given to the target", () => {
  const { sheet } = read(
    "Strength Saving Throw: DC 15. Failure: The target has the Restrained condition until the start of the newt's next turn or until the newt has the Incapacitated condition."
  );
  const [state] = Object.values(sheet.states);
  assert.deepEqual(state.gives.conditions, ["restrained"]);
  assert.deepEqual(state.rules, [{ when: "incapacitated", who: "source", do: [{ end: "this" }] }]);
});
test("one unknown word is enough: the sentence is not understood, and the words are kept", () => {
  const found = read(
    "Melee Attack Roll: +5, reach 5 ft. Hit: 5 (1d10) Cold damage, and the target has the Prone condition while it hums."
  );
  assert.deepEqual(states(found), ["understood", "partly"]);
  assert.match(found.lines[1].left, /hums/);
});
test("whom it is for goes with the save: a restriction is not lost on the way", () => {
  const { sheet } = read(
    "Melee Attack Roll: +5, reach 5 ft. Hit: 5 (1d10) Cold damage. If the target is a Humanoid, it is subjected to the following effect. Constitution Saving Throw: DC 12. Failure: The target is cursed."
  );
  assert.deepEqual(sheet.uses.use.steps[0].onHit[0].if, { kind: "humanoid" });
});
test("eight monsters: the sheets that the text gives reach the results of the book", { skip: !readable }, async () => {
  const { playTranslated } = await import("./sheet/translated.mjs");
  const failed = playTranslated(play)
    .filter(x => x.error)
    .map(x => `${x.id}: ${x.situation}`);
  // Each of them needs a sentence that the translator says it did not understand.
  assert.deepEqual(failed, [
    "giant-toad: bite-and-swallow",
    "giant-toad: refusals",
    "giant-toad: the-toad-dies",
    "petrifying-gaze: its-own-reflection",
    "werewolf: cursed",
    "werewolf: shakes-it-off",
    "werewolf: no-curse"
  ]);
});
test("every monster: today's readers still understand more", { skip: !readable }, async () => {
  const { compare } = await import("./sheet/compare.mjs");
  const { today, translator, monsters } = compare();
  assert.equal(monsters, 503);
  // The day this fails, the decision of docs/developers/rule-sheet.md has to be made again.
  assert.ok(translator.understood < today.heard + today.rule);
});
