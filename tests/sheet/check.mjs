/**
 * The checker. It asks of any reader: do you use this fact at all? One fact of a sentence is changed ("Large or smaller"
 * becomes "Medium or smaller") and the text is read again. When the result is the same, the reader is deaf to that fact,
 * whatever its result looks like. Nothing has to be known about the reader, so the same check serves today's and the next.
 *
 * `node tests/sheet/check.mjs` prints the numbers; `--deaf` lists the facts, `--patterns` what to teach first,
 * `--ready` which kinds of actions could be played from sheets.
 */
import "../fake-foundry.mjs";
import { namesOf, parts } from "./monsters.mjs";
import { hear, isSystem, STORY, today } from "./today.mjs";
import { translate } from "./translate.mjs";
const { book } = await import("../../scripts/shared.mjs");
const { registerAll } = await import("../../scripts/content/index.mjs");

const swap = (a, b) => x => (x === a ? b : a);
const more = n => x => String(Number(x) + n);
/** [what, where the fact stands (first group: before it, second: the fact), another value of the same kind] */
export const FACTS = [
  ["size", /(\b)(Tiny|Small|Medium|Large|Huge)(?= or smaller)/g, swap("Medium", "Large")],
  [
    "condition",
    /(\bthe )(Blinded|Charmed|Deafened|Frightened|Grappled|Incapacitated|Invisible|Paralyzed|Petrified|Poisoned|Prone|Restrained|Stunned|Unconscious)(?= condition)/g,
    swap("Blinded", "Deafened")
  ],
  ["time", /(\bfor )(1 minute|1 hour|24 hours)\b/g, swap("1 minute", "1 hour")],
  ["until", /(\buntil the )(start|end)(?= of)/g, swap("start", "end")],
  ["kind", /(\b[Ii]f the target is an? )(Humanoid|Beast|Undead|Construct|Dragon|Fiend)\b/g, swap("Beast", "Dragon")],
  ["escape", /(\bescape DC )(\d+)/g, more(1)],
  ["dc", /(\bDC )(\d+)/g, more(1)],
  ["push", /(\b(?:pushed|pulled) up to )(\d+)(?= feet)/g, more(5)],
  ["charge", /(\bmoved )(\d+)(?=\+ feet)/g, more(5)],
  ["dice", /(\()(\d+)(?=d\d+)/g, more(1)],
  [
    "damage",
    /(\) )(Acid|Cold|Fire|Force|Lightning|Necrotic|Poison|Psychic|Radiant|Thunder)(?= damage)/g,
    swap("Acid", "Cold")
  ]
];
/** "Can't take this action again until the start of its next turn" is one rule, and nobody has to look at its end. */
const FIXED = /\bcan't (?:take this action|use this trait) again until\b/;
export function factsOf(text) {
  if (FIXED.test(text)) return [];
  return FACTS.flatMap(([what, pattern, other]) =>
    [...text.matchAll(pattern)]
      // The escape DC is no save.
      .filter(m => what !== "dc" || !/escape $/.test(text.slice(0, m.index)))
      .map(m => {
        const at = m.index + m[1].length;
        return { what, value: m[2], changed: text.slice(0, at) + other(m[2]) + text.slice(at + m[2].length) };
      })
  );
}
/** The facts of one sentence that `read` does not use. */
export function deafTo(read, whole, sentence) {
  const before = read(whole);
  return factsOf(sentence).filter(f => read(whole.replace(sentence, () => f.changed)) === before);
}

/** A sentence without what differs from monster to monster: what is left is the pattern a reader has to learn. */
export function patternOf(sentence, { monster, name }) {
  const own = monster
    .split(/[ ,-]+/)
    .filter(w => w.length > 2)
    .map(w => w.replace(/[^\w']/g, ""))
    .join("|");
  return sentence
    .replaceAll(name.replace(/ \(.*/, ""), "‹this›")
    .replace(new RegExp(`\\b[Tt]he (?:${own})\\b`, "gi"), "‹self›")
    .replace(/\d+ \(\d+d\d+(?: [+-] \d+)?\)|\d+d\d+|\b\d+\b/g, "#")
    .replace(
      /\b(?:Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder)\b/g,
      "‹type›"
    )
    .replace(/\b(?:Tiny|Small|Medium|Large|Huge|Gargantuan)\b/g, "‹size›")
    .replace(/\bto cast .*?(?=\.$|\.\s)/, "to cast ‹spell›");
}
const KIND = part => {
  if (part.kind === "trait") return "trait";
  if (part.kind === "reaction") return "reaction";
  if (part.kind === "legendary") return "legendary action";
  if (/^Multiattack/.test(part.name)) return "Multiattack";
  if (/Attack Roll:/.test(part.text)) return isPlain(part.text) ? "attack, damage only" : "attack that does more";
  if (/Saving Throw:/.test(part.text))
    return /\beach (?:creature|enemy)\b/.test(part.text) ? "save, an area" : "save, one target";
  return "other action";
};
const isPlain = text => /Hit: [^.]*damage(?: (?:plus|or) [^.]*damage)*\.$/.test(text) && !/condition|target/.test(text);

/** Everything, once: 503 monsters, both readers. */
export function check() {
  if (!book.has("rage")) registerAll(book);
  const all = parts(),
    names = namesOf(all),
    readers = { today: { asked: 0, deaf: [] }, sheets: { asked: 0, deaf: [] } },
    ready = {},
    unread = new Map();
  for (const part of all) {
    const own = names.get(part.monster),
      now = today(part, own, id => book.has(id)),
      { lines } = translate(part, own),
      where = `${part.monster}: ${part.name}`,
      reads = {
        today: text => hear(text, part, own).heard,
        sheets: text => JSON.stringify({ ...translate({ ...part, text }, own).sheet, text: null })
      };
    let deaf = 0;
    now.forEach(({ text, state }, i) => {
      if (STORY.test(text)) return;
      const ask = (who, list = deafTo(reads[who], part.text, text)) => {
        readers[who].asked += factsOf(text).length;
        readers[who].deaf.push(
          ...list.map(({ what, value }) => ({ where, what, value, text, pattern: patternOf(text, part) }))
        );
        return list.length;
      };
      if (state === "heard" && !isSystem(text)) ask("today");
      if (lines[i].state === "understood") deaf += ask("sheets");
      if (state !== "silent" && state !== "told") return;
      const pattern = patternOf(text, part);
      if (!unread.has(pattern)) unread.set(pattern, { monsters: new Set(), example: `${where} | ${text}` });
      unread.get(pattern).monsters.add(part.monster);
    });
    const row = (ready[KIND(part)] ??= { all: 0, complete: 0, today: 0 });
    row.all++;
    if (!deaf && lines.every(l => ["understood", "story"].includes(l.state))) row.complete++;
    if (now.every(l => !["silent", "told"].includes(l.state) || STORY.test(l.text))) row.today++;
  }
  return { readers, ready, unread };
}
if (import.meta.filename === process.argv[1]) {
  const { readers, ready, unread } = check(),
    says = word => process.argv.includes(word);
  for (const [who, { asked, deaf }] of Object.entries(readers)) {
    const by = {};
    for (const { what } of deaf) by[what] = (by[what] ?? 0) + 1;
    console.log(`${who}: ${asked} facts asked for, deaf to ${deaf.length}`, by);
    if (says("--deaf")) for (const d of deaf) console.log(`   ${d.what} ${d.value} | ${d.where} | ${d.text}`);
  }
  const patterns = [...unread].sort(([, a], [, b]) => b.monsters.size - a.monsters.size);
  console.log(`${patterns.length} patterns of sentences that today's readers do not hear`);
  if (says("--patterns"))
    for (const [p, { monsters, example }] of patterns) console.log(`${monsters.size} | ${p} | ${example}`);
  if (says("--ready")) console.table(ready);
}
