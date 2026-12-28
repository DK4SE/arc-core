/**
 * The prototype of the translator beside the readers of today, over every monster of the 2024 Monster Manual.
 * `node tests/sheet/compare.mjs` prints the numbers; `--silent` also lists what today's readers pass over in silence.
 */
import "../fake-foundry.mjs";
import { namesOf, parts } from "./monsters.mjs";
import { STORY, today } from "./today.mjs";
import { translate } from "./translate.mjs";
const { book } = await import("../../scripts/shared.mjs");
const { registerAll } = await import("../../scripts/content/index.mjs");

const add = (o, key) => (o[key] = (o[key] ?? 0) + 1);
/** "3: Fear Ray." is a heading, no sentence. */
const HEADING = /^\d+: [^.]+\.$/;
export function compare() {
  if (!book.has("rage")) registerAll(book);
  const all = parts(),
    names = namesOf(all),
    out = {
      monsters: names.size,
      parts: all.length,
      story: 0,
      system: 0,
      today: {},
      translator: {},
      both: {},
      silent: [],
      whole: 0
    };
  for (const part of all) {
    const now = today(part, names.get(part.monster), id => book.has(id)),
      { lines } = translate(part, names.get(part.monster));
    if (lines.every(l => ["understood", "story"].includes(l.state))) out.whole++;
    now.forEach(({ text, state }, i) => {
      if (HEADING.test(text)) return;
      if (state === "system") return void out.system++;
      if (STORY.test(text)) return void out.story++;
      add(out.today, state);
      add(out.translator, lines[i].state);
      add(out.both, `${state} / ${lines[i].state}`);
      if (state === "silent") out.silent.push({ where: `${part.monster}: ${part.name}`, text });
    });
  }
  return out;
}
if (import.meta.filename === process.argv[1]) {
  const { silent, ...numbers } = compare();
  console.log(numbers);
  if (process.argv.includes("--silent")) for (const { where, text } of silent) console.log(`${where} | ${text}`);
}
