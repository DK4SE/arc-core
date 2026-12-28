/**
 * Holds every rule of ARC against the page it stands on: do its dice, kinds of damage, conditions, abilities and
 * distances occur there? It finds slips of the pen. What a rule leaves out it cannot see.
 *
 *   node tests/sheet/against-book.mjs <folder with phb.txt, dmg.txt and mm.txt>   (see find-pages.mjs)
 */
import { readFileSync } from "node:fs";
import { TABLES } from "../../scripts/content/index.mjs";
import { PAGES } from "../../scripts/content/pages.mjs";
import { STANDS_AT } from "./page-names.mjs";

const folder = process.argv[2];
if (!folder) throw new Error("Which folder has the texts of the books?");
const AHEAD = { PHB: 1, DMG: -3, MM: -3 };
const letters = text => text.toLowerCase().replace(/[^a-z]/g, "");
const books = Object.fromEntries(
  Object.keys(AHEAD).map(book => {
    const pages = readFileSync(`${folder}/${book.toLowerCase()}.txt`, "utf8").split(/^=== PAGE \d+ ===$/m);
    return [book, pages];
  })
);
/** From its heading on, as far as the next page goes. Without a heading that can be read: both pages. */
function passage(id, book, page) {
  const at = page - AHEAD[book],
    text = `${books[book][at] ?? ""}\n${books[book][at + 1] ?? ""}`,
    lines = text.split(/\r?\n/),
    name = letters(/^(?:PHB|DMG|MM) \d+$/.test(STANDS_AT[id] ?? "") ? id : (STANDS_AT[id] ?? id)),
    from = lines.findIndex(
      line =>
        line.length < 60 &&
        letters(line)
          .replace(/^level/, "")
          .startsWith(name)
    );
  // The scanner writes l and I for 1, and O for 0.
  return (from < 0 ? text : lines.slice(from).join("\n").slice(0, 3500))
    .replace(/-\s*\n/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/(?<=[\dlio\s(])[li](?=[\dlo]*\s?d\s?\d)/g, "1")
    .replace(/(\d)\s*d\s*([lio\d]+)/g, (_, n, die) => `${n}d${die.replace(/[li]/g, "1").replace(/o/g, "0")}`);
}
const KINDS =
  "acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder".split(" ");
const CONDITIONS =
  "blinded charmed deafened frightened grappled incapacitated invisible paralyzed petrified poisoned prone restrained stunned unconscious".split(
    " "
  );
const ABILITIES = {
  str: "strength",
  dex: "dexterity",
  con: "constitution",
  int: "intelligence",
  wis: "wisdom",
  cha: "charisma"
};

/** What a rule does, as words that its page should have. What it asks for in `if` may stand anywhere in the books. */
function factsOf(rule) {
  const said = JSON.stringify(rule.do),
    facts = new Set();
  for (const [dice] of said.matchAll(/\d+d\d+/g)) facts.add(dice);
  for (const kind of KINDS) if (new RegExp(`"${kind}"`).test(said)) facts.add(kind);
  for (const condition of CONDITIONS) if (new RegExp(`"${condition}"`).test(said)) facts.add(condition);
  for (const [, ability] of said.matchAll(/"ability":"(\w{3})"/g)) facts.add(ABILITIES[ability] ?? ability);
  for (const [, feet] of said.matchAll(/"(?:push|pull|teleport|radius|within|around)":"?(\d+)/g)) facts.add(feet);
  return [...facts];
}
const pages = new Map(
  Object.entries(PAGES).flatMap(([book, list]) =>
    list.split(/\s+/).map(entry => [entry.split(":")[0], [book, Number(entry.split(":")[1])]])
  )
);
let asked = 0;
const off = [];
for (const [id, rules] of Object.values(TABLES).flatMap(table => Object.entries(table))) {
  const found = pages.get(id);
  if (!found) continue;
  const text = passage(id, ...found),
    facts = [...new Set([rules].flat().flatMap(factsOf))],
    lost = facts.filter(fact => !text.includes(fact));
  asked += facts.length;
  if (lost.length) off.push(`${id} (${found.join(" ")}): ${lost.join(", ")}`);
}
console.log(`${asked} facts, ${off.length} rules with one that their page does not have`);
console.log(off.join("\n"));
