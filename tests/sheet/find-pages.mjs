/**
 * Looks up on which page of the books each rule of ARC stands, and writes scripts/content/pages.mjs.
 *
 *   node tests/sheet/find-pages.mjs <folder with phb.txt, dmg.txt and mm.txt>
 *
 * The texts are your own: every page begins with a line "=== PAGE 12 ===". Nothing of them is written, only page numbers.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { TABLES } from "../../scripts/content/index.mjs";
import { BASIC_ACTIONS } from "../../scripts/content/actions.mjs";
import { STANDS_AT } from "./page-names.mjs";

const folder = process.argv[2];
if (!folder) throw new Error("Which folder has the texts of the books?");
/** `ahead`: how much the number printed on a page is ahead of its place in the file. `from`, `end`: where the rules stand. */
const BOOKS = {
  PHB: { ahead: 1, from: 8, end: 376 },
  // The tables of treasure after that only name the items.
  DMG: { ahead: -3, from: 15, end: 324 },
  MM: { ahead: -3, from: 14, end: 376 }
};
const letters = text => text.toLowerCase().replace(/[^a-z]/g, "");

/** Every line that could be a heading, as { page, name, weight }. The lightest one wins. */
function headingsOf(book) {
  const found = [],
    { ahead, from, end } = BOOKS[book];
  let page = 0;
  const lines = readFileSync(`${folder}/${book.toLowerCase()}.txt`, "utf8").split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    const [, number] = /^=== PAGE (\d+)/.exec(line) ?? [];
    if (number) page = Number(number);
    // The index of the book itself: "Tree Stride spell, 335", "Alert feat, 200".
    const [, spelled, at] = /^\s*(.{3,40}?) (?:spell|feat) ?, ?(\d{3})\b/.exec(line) ?? [];
    if (spelled && page > end) found.push({ page: Number(at), name: letters(spelled), weight: -1 });
    // "Rod of Absorption,2gg": the scanner takes a 9 for a g.
    const [, named, near] = /^\s*(.{5,50}?) ?, ?([\dgloO]{3})\s*$/.exec(line) ?? [];
    if (named && book === "DMG" && page > end) {
      const read = Number(near.replaceAll("g", "9").replaceAll("l", "1").replace(/o/gi, "0"));
      if (read > 200 && read < 325) found.push({ page: read, name: letters(named), weight: 1.5 });
    }
    if (number || page < from || page > end || !line.trim()) continue;
    const next = (lines.slice(i + 1).find(l => l.trim()) ?? "").trim(),
      add = (name, weight) => name.length > 2 && found.push({ page: page + ahead, name, weight });
    if (line.length < 60) {
      const whole = letters(line),
        level = /^[l1i]\s*e\s*v\s*e\s*[l1i]\b.*:/i.test(line.trim());
      // A heading stands above its text, a line of a table among other short ones.
      const spell = /^l\s*e\s*v\s*e\s*l\s*\d|\bcantrip\b/i.test(next) && !next.includes(":");
      add(level ? whole.replace(/^.?eve.?/, "") : whole, level || spell ? 0 : next.length > 25 ? 1 : 3);
    }
    // "Parry. When another creature …"
    const [, lead] = /^([A-Z][\w'’ -]{2,40})[.:] ?[A-Z\d]/.exec(line.trim()) ?? [];
    if (lead) add(letters(lead), 2);
  }
  return found;
}
/** One letter that the scanner got wrong. */
function alike(a, b) {
  if (a === b) return 0;
  if (Math.min(a.length, b.length) < 8 || Math.abs(a.length - b.length) > 1) return Infinity;
  let i = 0;
  while (a[i] === b[i] && i < a.length) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) ? 0.5 : Infinity;
}
const headings = Object.fromEntries(Object.keys(BOOKS).map(book => [book, headingsOf(book)]));
const search = (book, name) =>
  headings[book]
    .map(h => ({ ...h, book, weight: h.weight + alike(h.name, letters(name)) }))
    .filter(h => h.weight < 10)
    .sort((a, b) => a.weight - b.weight || a.page - b.page)[0];

function pageOf(id, table) {
  const told = STANDS_AT[id];
  if (told === null) return null;
  const [, only, page] = /^(PHB|DMG|MM) (\d+)$/.exec(told ?? "") ?? [];
  if (only) return { book: only, page: Number(page) };
  const books = { MAGIC: ["DMG", "PHB"], MONSTERS: ["MM"] }[table] ?? ["PHB", "DMG", "MM"];
  for (const book of books) {
    const found = search(book, told ?? id.replaceAll("-", " "));
    if (found) return found;
  }
  return null;
}

const pages = { PHB: [], DMG: [], MM: [] },
  missing = [];
const wanted = Object.entries(TABLES).flatMap(([table, rules]) => Object.keys(rules).map(id => [id, table]));
for (const id of Object.keys(BASIC_ACTIONS)) wanted.push([id, "ACTIONS"]);
for (const [id, table] of new Map(wanted)) {
  const found = pageOf(id, table);
  if (found) pages[found.book].push([id, found.page]);
  else if (STANDS_AT[id] !== null) missing.push(id);
}
const lines = Object.entries(pages).map(([book, list]) => {
  const words = list.sort(([a], [b]) => a.localeCompare(b, "en")).map(([id, page]) => `${id}:${page}`),
    rows = [""];
  for (const word of words)
    if (rows.at(-1).length + word.length > 110) rows.push(word);
    else rows[rows.length - 1] = `${rows.at(-1)} ${word}`.trim();
  return `  ${book}: \`${rows.join("\n    ")}\``;
});
writeFileSync(
  new URL("../../scripts/content/pages.mjs", import.meta.url),
  `/** Where each rule stands in the books of 2024: identifier:page. Written by tests/sheet/find-pages.mjs. */
export const PAGES = {
${lines.join(",\n")}
};
`
);
console.log(
  Object.entries(pages)
    .map(([book, list]) => `${book} ${list.length}`)
    .join(", ")
);
console.log(`without a page: ${missing.join(" ") || "none"}`);
