/** A key written twice in one table: the second silently wipes out the rules of the first. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const HERE = new URL("../scripts/content/", import.meta.url);
/** The keys of the big tables: those two spaces in, and the ids given to `...each([…])`. */
function keysOf(source) {
  const found = [];
  let table = null;
  for (const [i, line] of source.split("\n").entries()) {
    const start = /^(?:export )?const (\w+) = \{$/.exec(line);
    if (start) table = start[1];
    else if (/^\};?/.test(line)) table = null;
    else if (table) {
      const key = /^ {2}"?([\w-]+)"?: /.exec(line);
      if (key) found.push({ table, key: key[1], line: i + 1 });
      if (/^ {2}\.\.\.each\($|^ {2}\.\.\.each\(\[/.test(line)) {
        const list = source.split("\n").slice(i).join("\n");
        const ids = /\[([^\]]*)\]/.exec(list)?.[1] ?? "";
        for (const [, id] of ids.matchAll(/"([\w-]+)"/g)) found.push({ table, key: id, line: i + 1 });
      }
    }
  }
  return found;
}

test("no key twice in a content table", () => {
  const twice = [];
  let seen = 0;
  for (const file of readdirSync(HERE).filter(f => f.endsWith(".mjs"))) {
    const first = new Map();
    for (const { table, key, line } of keysOf(readFileSync(new URL(file, HERE), "utf8").replaceAll("\r", ""))) {
      seen++;
      const id = `${table}.${key}`;
      if (first.has(id)) twice.push(`${file}: "${key}" at ${first.get(id)} and ${line}`);
      else first.set(id, line);
    }
  }
  assert.ok(seen > 300, `only ${seen} keys were read`);
  assert.deepEqual(twice, []);
});
