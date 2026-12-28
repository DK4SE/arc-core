/** A spell on many creatures: one row for each on the card. */
import test from "node:test";
import assert from "node:assert/strict";
import { gathered } from "../scripts/ui/crowd.mjs";

const fire = [{ value: 31, type: "fire" }];
const about = (name, more) => ({ of: `Actor.${name}`, name, ...more });
const save = (name, total, dc = 14) => ({
  icon: "check",
  text: `${name}: DEX save ${total}`,
  about: about(name, { save: { ability: "dex", dc, total, success: total >= dc } })
});
const hurt = (name, lost, damage = fire) => ({
  icon: "burst",
  text: `${name} takes ${lost} damage`,
  damage,
  steps: lost === 31 ? undefined : [{ label: "Rolled", value: 31 }],
  about: about(name, { lost })
});
const note = text => ({ icon: "circle-info", text });
const three = ["Troll", "Tiger", "Ghoul"];

test("three saves, their damage and a death become one table, in the place of the first", () => {
  const dead = { icon: "skull", text: "Tiger drops", about: about("Tiger", { fate: "dead" }) },
    lines = [
      note("before"),
      save("Troll", 14),
      save("Tiger", 7),
      save("Ghoul", 20),
      hurt("Troll", 15),
      hurt("Tiger", 31),
      dead,
      hurt("Ghoul", 15),
      note("after")
    ],
    [first, table, last, ...none] = gathered(lines);
  assert.deepEqual([first.text, last.text, none.length], ["before", "after", 0]);
  assert.deepEqual(
    table.rows.map(r => [r.name, r.save.total, r.lost, r.fate, !!r.steps]),
    [
      ["Troll", 14, 15, undefined, true],
      ["Tiger", 7, 31, "dead", false],
      ["Ghoul", 20, 15, undefined, true]
    ]
  );
  assert.equal(table.damage, fire);
});
test("one or two creatures, and cards of older versions, stay as they were", () => {
  const two = [save("Troll", 14), save("Tiger", 7), hurt("Troll", 15), hurt("Tiger", 31)],
    old = three.map(name => ({ icon: "check", text: `${name}: DEX save` }));
  assert.equal(gathered(two), two);
  assert.equal(gathered(old), old);
});
test("nothing is lost: what does not fit the table stays a line", () => {
  const cold = [{ value: 9, type: "cold" }],
    lines = [
      ...three.map(n => save(n, 10)),
      save("Troll", 18),
      save("Tiger", 9, 11),
      ...three.map(n => hurt(n, 15)),
      hurt("Ghoul", 9, cold),
      hurt("Bystander", 15)
    ],
    [table, ...rest] = gathered(lines);
  assert.equal(table.rows.length, 3);
  assert.deepEqual(rest, [lines[3], lines[4], lines[8], lines[9]]);
});
test("no damage at all counts as 0, and damage without a save has a table too", () => {
  const spared = { icon: "shield", text: "Ghoul takes no damage", about: about("Ghoul", { lost: 0 }) },
    [table, ...rest] = gathered([
      ...three.map(n => save(n, 10)),
      spared,
      hurt("Troll", 31),
      hurt("Tiger", 31),
      hurt("Other", 31)
    ]);
  assert.equal(table.rows.length, 3);
  assert.deepEqual(
    rest.map(l => l.about.name),
    ["Ghoul", "Troll", "Tiger", "Other"],
    "two wounds are too few for a column"
  );
  const [bare] = gathered(three.map(n => hurt(n, 31)));
  assert.deepEqual([bare.save, bare.rows.length], [null, 3]);
});
