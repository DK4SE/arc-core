/** What stands behind each rule: its page in the books, and a test that names it. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { TABLES, registerAll } from "../scripts/content/index.mjs";
import { BASIC_ACTIONS } from "../scripts/content/actions.mjs";
import { PAGES } from "../scripts/content/pages.mjs";
import { RuleBook } from "../scripts/engine/rules.mjs";
import { STANDS_AT } from "./sheet/page-names.mjs";

const here = new URL("./", import.meta.url),
  book = new RuleBook();
registerAll(book);
const ids = [...new Set([...Object.values(TABLES), BASIC_ACTIONS].flatMap(table => Object.keys(table)))];

test("every rule says where it stands in the books, or that it is not in them", () => {
  assert.deepEqual(
    ids.filter(id => !book.pageOf(id) && STANDS_AT[id] !== null),
    []
  );
  const listed = Object.values(PAGES).flatMap(list => list.split(/\s+/).map(entry => entry.split(":")[0]));
  assert.deepEqual(
    listed.filter(id => !ids.includes(id)),
    [],
    "a page of a rule that is gone"
  );
});
test("a page is a page of that book", () => {
  const last = { PHB: 384, DMG: 384, MM: 384 };
  for (const [name, list] of Object.entries(PAGES))
    for (const [id, page] of list.split(/\s+/).map(entry => entry.split(":")))
      assert.ok(Number(page) > 7 && Number(page) <= last[name], `${id}: ${name} ${page}`);
  assert.equal(book.cite("Shield", "shield"), "Shield (PHB 2024, p. 316)");
  assert.equal(book.cite("Our own", "house-rule"), "Our own");
});
/** Rules that no test names yet. It may only get shorter. */
const UNNAMED = 433;
test("the list of rules without a test of their own does not grow", () => {
  const said = readdirSync(here)
    .filter(file => file.endsWith(".test.mjs"))
    .map(file => readFileSync(new URL(file, here), "utf8"))
    .join("\n")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z]+/g, "-");
  const alone = ids.filter(id => !said.includes(`-${id}-`));
  assert.ok(alone.length <= UNNAMED, `${alone.length} of ${ids.length}, among them ${alone.slice(-8).join(", ")}`);
});
