/** The 21 rule sheets: well formed, complete, and played with fixed dice until the result of the book is there. */
import test from "node:test";
import assert from "node:assert/strict";
import { CASES } from "./sheet/cases.mjs";
import { ALL, SHEETS } from "./sheet/sheets.mjs";
import { accounts, faults } from "./sheet/format.mjs";
import { missing } from "./sheet/facts.mjs";
import { MARKS } from "./sheet/marks.mjs";
import { play } from "./sheet/play.mjs";
import { markOf, pieces, readable } from "./sheet/texts.mjs";

test("a sheet for each of the 21 cases, and every one is well formed", () => {
  assert.equal(Object.keys(CASES).length, 21);
  for (const id of Object.keys(CASES)) assert.ok(SHEETS[id], id);
  for (const [id, sheet] of Object.entries(SHEETS)) assert.deepEqual(faults(sheet, id, ALL), [], id);
});
test("the text is accounted for in full, and nothing in a sheet is without a text", () => {
  for (const id of Object.keys(CASES)) {
    const { complete, dangling, unsaid } = accounts(ALL, id);
    assert.deepEqual({ dangling, unsaid, complete }, { dangling: [], unsaid: [], complete: true }, id);
  }
});
for (const [id, { title, situations, never }] of Object.entries(CASES)) {
  test(`${title}: the sheet reaches the result of the book`, () => {
    const proven = new Set();
    for (const situation of situations) {
      const found = play(situation);
      found.proven.forEach(x => proven.add(x));
    }
    assert.deepEqual(
      Object.keys(never).filter(x => !proven.has(x)),
      [],
      `${id}: no situation shows that this does not happen`
    );
  });
}
test("one entry for each piece of the official text", () => {
  for (const id of Object.keys(CASES)) assert.equal(SHEETS[id].text.length, MARKS[id].length, id);
});
test("the official text has not changed since", { skip: !readable && "the texts are not on this computer" }, () => {
  for (const id of Object.keys(CASES)) assert.deepEqual(pieces(id).map(markOf), MARKS[id], id);
});
test(
  "dice, DCs, abilities, conditions and distances of the official text are in the sheet",
  { skip: !readable },
  () => {
    // Both speak of the Restrained condition only to say that something else comes in its place.
    const spoken = {
      "petrifying-gaze": ["piece 3: condition restrained"],
      beholder: ["piece 28: condition restrained"]
    };
    for (const id of Object.keys(CASES)) assert.deepEqual(missing(ALL, id), spoken[id] ?? [], id);
  }
);
test("stopped after any step, written down and read again, everything goes on as before", () => {
  for (const { situations } of Object.values(CASES))
    for (const situation of situations) {
      const [once, stopped] = [false, true].map(freeze => play(situation, { freeze }).table.s);
      assert.deepEqual(JSON.parse(JSON.stringify(stopped)), JSON.parse(JSON.stringify(once)));
    }
});
test("docs/developers/cases.md says what the cases say", async () => {
  const { readFileSync } = await import("node:fs");
  const { FILE, page } = await import("./sheet/write-cases.mjs");
  assert.equal(readFileSync(FILE, "utf8").replaceAll("\r\n", "\n"), page());
});
