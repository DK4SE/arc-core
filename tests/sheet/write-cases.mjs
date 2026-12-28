/** docs/developers/cases.md, written from the cases themselves: `node tests/sheet/write-cases.mjs`. */
import fs from "node:fs";
import { head } from "../heads.mjs";
import { AUDIT } from "./audit.mjs";
import { CASES } from "./cases.mjs";

const BOOKS = { PHB: "Player's Handbook", MM: "Monster Manual", DMG: "Dungeon Master's Guide" };
const BY = { book: "The book, elsewhere", table: "ARC" };
export const FILE = new URL("../../docs/developers/cases.md", import.meta.url);
export function page() {
  const out = [
    head("docs/developers/", "cases.md").trim(),
    "",
    "# The 21 cases",
    "",
    "Hard rules of the 2024 books, and what has to come out of them. The results were written down from the book before any rule sheet was. Each situation is a test with fixed dice. What must **not** happen counts as much as what must. Where the text leaves something open, the page says how ARC reads it, and whether that comes from the book or is a ruling.",
    "",
    "This page is made from `tests/sheet/cases.mjs`. How the cases are used: [The rule sheet](rule-sheet.md).",
    ""
  ];
  Object.entries(CASES).forEach(([id, c], i) => {
    out.push(`## ${i + 1}. ${c.title}`, "", `_${BOOKS[c.rule.book]}, page ${c.rule.page}._`, "");
    for (const s of c.situations) out.push(`- **${s.given}** ${s.happens}`);
    out.push("", "Must not happen:", "", ...Object.values(c.never).map(x => `- ${x}`), "");
    if (c.doubts?.length) {
      const settled = c.doubts.filter(d => d.decided),
        open = c.doubts.filter(d => !d.decided);
      if (settled.length) out.push("Where the text leaves room:", "");
      for (const d of settled) out.push(`- ${d.says.replace(/\.$/, "")}. **${BY[d.by]}:** ${d.decided}.`);
      if (settled.length) out.push("");
      if (open.length) out.push("For the GM to decide in the scene:", "", ...open.map(d => `- ${d.says}`), "");
    }
    const gaps = Object.entries(AUDIT.gaps).filter(([key]) => key.startsWith(`${id}.`));
    if (gaps.length) out.push("ARC today differs:", "", ...gaps.map(([, g]) => `- ${g.what}`), "");
  });
  return `${out.join("\n").trimEnd()}\n`;
}
if (import.meta.filename === process.argv[1]) fs.writeFileSync(FILE, page());
