/**
 * The draft format of a rule sheet, as a checker. It answers two questions and no more:
 *
 *   faults(sheet)     is it well formed? Every word is known, every reference leads somewhere
 *   accounts(sheet)   is all of the text represented, and is nothing in the sheet without a text?
 *
 * Whether the sheet means what the text means is for the cases (cases.mjs) and for a reader with the book to say.
 */
import { STEPS, TESTS } from "./table.mjs";

export const SCHEMA = 1;
export const STATES = ["understood", "story", "table", "unknown"];
export const COSTS = ["action", "attack", "bonus", "reaction", "move", "free"];
export const MOMENTS = [
  ...["attacked", "hit", "hitBy", "casting", "targeted", "forcesSave", "saveFailed", "hurt", "zero", "dropped", "died"],
  ...["turnStart", "turnEnd", "areaEntered", "areaArrives", "incapacitated", "armorDonned"]
];
const KEYS = {
  sheet: ["rule", "from", "partOf", "parts", "points", "lingers", "uses", "rules", "states", "text", "source"],
  use: [
    ...[
      "cost",
      "slot",
      "pay",
      "range",
      "targets",
      "needs",
      "recharge",
      "once",
      "swap",
      "rays",
      "together",
      "targeting"
    ],
    ...["spell", "trigger", "steps", "feet", "by"]
  ],
  rule: ["when", "who", "other", "on", "if", "ask", "pay", "limit", "after", "do"],
  state: ["always", "unique", "lasts", "gives", "area", "offIf", "escape", "rules"],
  lasts: ["turn", "whose", "next", "seconds", "concentration"],
  gives: [
    ...[
      "conditions",
      "ac",
      "ignore",
      "halfSpeed",
      "save",
      "saveAdvantage",
      "checkAdvantage",
      "attackAdvantage",
      "resist"
    ],
    ...["deny", "oneOf", "noHealing", "hardToHit", "tracked", "slips"]
  ]
};
/** What may stand beside the word of a step. */
const BESIDE = ["if", "who", "damage", "onHit", "onFail", "onSuccess", "always", "do", "then", "counts", "rows"];
const NESTED = ["onHit", "onFail", "onSuccess", "always", "do", "then"];
const list = v => (v === undefined ? [] : [v].flat());
export const wordOf = step => Object.keys(step).find(k => k in STEPS);

export function faults(sheet, name, sheets) {
  const out = [];
  const known = (what, o, at) => {
    for (const key of Object.keys(o ?? {}))
      if (!KEYS[what].includes(key)) out.push(`${at}: unknown ${what} key "${key}"`);
  };
  const conditions = (cond, at) => {
    for (const [key, v] of Object.entries(cond ?? {})) {
      if (!(key in TESTS)) out.push(`${at}: unknown condition "${key}"`);
      if (key === "not") conditions(v, at);
      if (key === "any") v.forEach(c => conditions(c, at));
    }
  };
  const state = (ref, at) => {
    if (["this", "concentration"].includes(ref)) return;
    const [from, which] = ref.includes(".") ? ref.split(".") : [name, ref];
    if (!sheets[from]?.states?.[which]) out.push(`${at}: there is no state "${ref}"`);
  };
  const steps = (all, at) => {
    if (!Array.isArray(all)) return void out.push(`${at}: steps are a list`);
    all.forEach((step, i) => {
      const here = `${at}.${i}`,
        word = wordOf(step);
      if (!word) return void out.push(`${here}: no step that is known`);
      for (const key of Object.keys(step))
        if (key !== word && !BESIDE.includes(key)) out.push(`${here}: unknown key "${key}"`);
      conditions(step.if, here);
      if (["give", "end", "extend", "hand"].includes(word)) state(step[word], here);
      if (word === "uses")
        for (const { use } of step.uses) {
          const [from, which = "use"] = use.split(".");
          if (!sheets[from]?.uses?.[which]) out.push(`${here}: there is no use "${use}"`);
        }
      if (word === "table" && step.rows?.length !== step.table.die)
        out.push(`${here}: a d${step.table.die} needs as many rows`);
      for (const key of NESTED) if (Array.isArray(step[key])) steps(step[key], `${here}.${key}`);
      step.rows?.forEach((row, n) => steps(row, `${here}.rows.${n}`));
    });
  };
  const rule = (r, at, trigger = false) => {
    known("rule", r, at);
    for (const when of list(r.when)) if (!MOMENTS.includes(when)) out.push(`${at}: unknown moment "${when}"`);
    if (!r.when) out.push(`${at}: when?`);
    conditions(r.if, at);
    if (!trigger) steps(r.do, `${at}.do`);
  };
  known("sheet", sheet, name);
  if (!Number.isInteger(sheet.rule)) out.push(`${name}: it needs the number of its own version`);
  if (!sheet.from?.[0] || !sheet.from?.[1]) out.push(`${name}: which book, which page?`);
  for (const [id, use] of Object.entries(sheet.uses ?? {})) {
    const at = `uses.${id}`;
    known("use", use, at);
    for (const cost of list(use.cost)) if (!COSTS.includes(cost)) out.push(`${at}: unknown cost "${cost}"`);
    if (!use.cost) out.push(`${at}: what does it cost? "free" is an answer`);
    if (use.cost === "reaction" && !use.trigger?.length) out.push(`${at}: a Reaction answers something`);
    conditions(use.needs, at);
    use.trigger?.forEach((t, i) => rule(t, `${at}.trigger.${i}`, true));
    steps(use.steps, `${at}.steps`);
  }
  sheet.rules?.forEach((r, i) => rule(r, `rules.${i}`));
  for (const [id, def] of Object.entries(sheet.states ?? {})) {
    const at = `states.${id}`;
    known("state", def, at);
    known("lasts", def.lasts, at);
    known("gives", def.gives, at);
    conditions(def.offIf, at);
    def.rules?.forEach((r, i) => rule(r, `${at}.rules.${i}`));
  }
  return out;
}

const reach = (sheets, name, path) => {
  const [from, rest] = path.includes(":") ? path.split(":") : [name, path];
  return rest.split(".").reduce((o, k) => o?.[k], sheets[from]);
};
/** Every part of a sheet that does something: small enough that forgetting one is seen. */
export function parts(sheet, prefix = "") {
  const out = [],
    add = path => out.push(prefix + path);
  const steps = (all, at) =>
    all?.forEach((step, i) => {
      add(`${at}.${i}`);
      for (const key of NESTED) if (Array.isArray(step[key])) steps(step[key], `${at}.${i}.${key}`);
      step.rows?.forEach((row, n) => steps(row, `${at}.${i}.rows.${n}`));
    });
  for (const [id, use] of Object.entries(sheet.uses ?? {})) {
    // What it costs and which slot it takes stand in the heading of a stat block or a spell, not in its text.
    for (const key of ["pay", "range", "targets", "needs", "recharge", "once", "swap"])
      if (key in use) add(`uses.${id}.${key}`);
    steps(use.steps, `uses.${id}.steps`);
    use.trigger?.forEach((_, i) => add(`uses.${id}.trigger.${i}`));
  }
  sheet.rules?.forEach((r, i) => (add(`rules.${i}`), steps(r.do, `rules.${i}.do`)));
  for (const [id, def] of Object.entries(sheet.states ?? {})) {
    for (const key of ["unique", "lasts", "gives", "area", "offIf", "escape"])
      if (key in def) add(`states.${id}.${key}`);
    def.rules?.forEach((r, i) => (add(`states.${id}.rules.${i}`), steps(r.do, `states.${id}.rules.${i}.do`)));
  }
  for (const key of ["lingers", "points"]) if (key in sheet) add(key);
  return out;
}
/**
 * @returns {{total, count: object, complete: boolean, dangling: string[], unsaid: string[]}}
 *   dangling  a line of the text that leads to nothing in the sheet
 *   unsaid    a part of the sheet that no line of the text speaks of: somebody made it up, or forgot to say why
 */
export function accounts(sheets, name) {
  const sheet = sheets[name],
    lines = (sheet.text ?? []).flat(),
    count = Object.fromEntries(STATES.map(s => [s, lines.filter(l => l.state === s).length]));
  const cited = lines.flatMap(l => l.at ?? []),
    dangling = cited.filter(path => reach(sheets, name, path) === undefined);
  const everything = [...parts(sheet), ...(sheet.parts ?? []).flatMap(p => parts(sheets[p], `${p}:`))],
    // A line that names a part speaks of all that is inside of it, and a detail speaks for the part it is in.
    said = part => cited.some(c => part === c || part.startsWith(`${c}.`) || c.startsWith(`${part}.`)),
    unsaid = everything.filter(part => !said(part));
  const empty = (sheet.text ?? []).some(piece => !piece.length),
    bare = lines.some(l => l.state === "understood" && !l.at?.length);
  const complete = !!sheet.text && !empty && !bare && !count.unknown && !dangling.length && !unsaid.length;
  return { total: lines.length, pieces: sheet.text?.length ?? 0, count, complete, dangling, unsaid };
}
