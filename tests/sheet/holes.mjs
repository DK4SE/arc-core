/**
 * Takes one thing at a time out of a sheet and plays its case again. If the case still passes, no situation shows that
 * this thing matters. `node tests/sheet/holes.mjs` lists them.
 */
import { CASES } from "./cases.mjs";
import { ALL, SHEETS } from "./sheets.mjs";
import { Table } from "./table.mjs";

const SKIP = ["text", "from", "rule", "points", "by", "parts", "partOf", "note"];
/** Every path in a sheet that can be taken out. */
function paths(o, at = []) {
  if (o === null || typeof o !== "object") return [];
  return Object.entries(o).flatMap(([k, v]) => (SKIP.includes(k) ? [] : [[...at, k], ...paths(v, [...at, k])]));
}
function without(sheet, path) {
  const copy = structuredClone({ ...sheet, text: undefined }),
    last = path.at(-1),
    holder = path.slice(0, -1).reduce((o, k) => o[k], copy);
  if (Array.isArray(holder)) holder.splice(Number(last), 1);
  else delete holder[last];
  return copy;
}
function passes(situation, sheets) {
  const t = new Table(situation, sheets);
  try {
    for (const [what, ...args] of situation.play) {
      if (what === "see" || what === "holds") {
        const [question, answer] = what === "see" ? args : args.slice(1);
        if (t.see(question) !== answer) return false;
      } else if (what === "refused") {
        if (!t.refusal(args[0], t.path(args[1]), args[2])) return false;
      } else t.play([what, ...args]);
    }
  } catch {
    return false;
  }
  return !t.s.dice.length && !t.s.open.length;
}
export function holes() {
  const out = {};
  for (const [id, { situations }] of Object.entries(CASES))
    for (const name of [id, ...(SHEETS[id].parts ?? [])]) {
      const all = paths(SHEETS[name]),
        left = all.filter(path => {
          const sheets = { ...ALL, [name]: without(SHEETS[name], path) };
          return situations.every(s => passes(s, sheets));
        });
      out[name] = { tried: all.length, left: left.map(p => p.join(".")) };
    }
  return out;
}
if (import.meta.filename === process.argv[1]) {
  const found = Object.entries(holes()),
    tried = found.reduce((n, [, f]) => n + f.tried, 0),
    left = found.reduce((n, [, f]) => n + f.left.length, 0);
  for (const [name, f] of found)
    if (f.left.length) console.log(`${name} (${f.left.length} of ${f.tried})\n  ${f.left.join("\n  ")}`);
  console.log(`${tried - left} of ${tried} are proven to matter`);
}
