/**
 * The pilot: ten monsters, sentence by sentence, in this version and in another one on the same computer.
 * `node tests/sheet/pilot.mjs [folder of another version] [--all]`. Needs the official data, as compare.mjs does.
 */
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import "../fake-foundry.mjs";
import { namesOf, parts } from "./monsters.mjs";
import { STORY } from "./today.mjs";

/** Those that the new blocks were written for. How the others fare: `--all`. */
export const TEN = [
  "Giant Boar",
  "Displacer Beast",
  "Dracolich",
  "Barbed Devil",
  "Bandit Crime Lord",
  "Death Slaad",
  "Shadow Dragon",
  "Giant Axe Beak",
  "Water Elemental",
  "Vampire Familiar"
];
/** @returns {Promise<Array>} for each of the ten: { name, played, said, silent } */
async function judge(root) {
  const at = path => import(pathToFileURL(join(root, path)).href),
    { book } = await at("scripts/shared.mjs"),
    { registerAll } = await at("scripts/content/index.mjs"),
    { today } = await at("tests/sheet/today.mjs");
  if (!book.has("rage")) registerAll(book);
  const all = parts(),
    names = namesOf(all);
  // What nobody hears is said on the seal since the account came: scripts/engine/account.mjs.
  const accounts = await at("scripts/engine/account.mjs").then(
    () => true,
    () => false
  );
  return (process.argv.includes("--all") ? [...names.keys()] : TEN).map(name => {
    const row = { name, played: 0, said: 0, silent: 0 };
    for (const part of all.filter(p => p.monster === name))
      for (const { text, state } of today(part, names.get(name), id => book.has(id))) {
        if (STORY.test(text) || state === "story") continue;
        if (state === "told" || (state === "silent" && accounts)) row.said++;
        else if (state === "silent") row.silent++;
        else row.played++;
      }
    return row;
  });
}
const here = resolve(import.meta.dirname, "../.."),
  other = process.argv[2];
if (import.meta.filename === process.argv[1])
  for (const [title, root] of [...(other ? [["the other version", resolve(other)]] : []), ["this version", here]]) {
    console.log(title);
    const rows = await judge(root),
      sum = key => rows.reduce((n, r) => n + r[key], 0);
    if (rows.length <= TEN.length) console.table(rows);
    console.log({ monsters: rows.length, played: sum("played"), said: sum("said"), silent: sum("silent") });
  }
