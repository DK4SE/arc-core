/**
 * What the engine learns from its own work: rules that fail, that never act, or whose result people keep taking back.
 * It only points at them. The rules of the game stay what they are until somebody changes one. No Foundry here.
 */
import { REASONS } from "./trace.mjs";

/** The oldest are forgotten beyond this many. */
const MOST = 300;
/** Reasons that say something about the rule itself, or about the world it runs in. */
const TELLING = ["ERROR", "UNSUPPORTED", "REFUSED", "NO_TOKEN"];
/** From how many times on it is no longer chance. */
const OFTEN = 3,
  CHANCES = 50;

export class Lessons {
  uses = {};
  rules = {};
  /** `version`: what was learned from other rules does not count for these. */
  constructor(version, kept = null) {
    this.version = version;
    if (kept?.version === version) Object.assign(this, { uses: kept.uses ?? {}, rules: kept.rules ?? {} });
  }
  /** Look at an action that is over. */
  learn({ kind, title, status, entries }) {
    if (kind === "use" && title) {
      const use = this.#of("uses", title, { times: 0, failed: 0, undone: 0 });
      use.times++;
      if (status === "failed") use.failed++;
    }
    for (const { rule: id, name, status: became, reason } of entries) {
      if (!id) continue;
      const rule = this.#of("rules", id, { name, acted: 0, chances: 0, trouble: {} });
      if (["eligible", "applied"].includes(became)) rule.acted++;
      else if (became === "discarded" && reason === "CONDITION") rule.chances++;
      if (TELLING.includes(reason)) rule.trouble[reason] = (rule.trouble[reason] ?? 0) + 1;
    }
    for (const table of [this.uses, this.rules]) forgetOldest(table);
  }
  /** Somebody took back what this use did. */
  undone(title) {
    if (this.uses[title]) this.uses[title].undone++;
  }
  /** The last one looked at is the last one forgotten. */
  #of(table, key, fresh) {
    const found = this[table][key] ?? fresh;
    delete this[table][key];
    return (this[table][key] = found);
  }
  /** What is worth a look, as { about, text }, the most certain first. */
  report() {
    const failed = Object.entries(this.uses)
        .filter(([, u]) => u.failed)
        .map(([about, u]) => ({ about, text: `failed ${u.failed} of ${u.times} times` })),
      trouble = Object.values(this.rules).flatMap(({ name, trouble }) =>
        Object.entries(trouble)
          .filter(([reason, times]) => reason === "ERROR" || times >= OFTEN)
          .map(([reason, times]) => ({ about: name, text: `${REASONS[reason]} (${times} times)` }))
      ),
      undone = Object.entries(this.uses)
        .filter(([, u]) => u.undone >= OFTEN && u.undone * 2 >= u.times)
        .map(([about, u]) => ({ about, text: `undone ${u.undone} of ${u.times} times: its rule may be wrong` })),
      idle = Object.values(this.rules)
        .filter(r => !r.acted && r.chances >= CHANCES)
        .map(r => ({ about: r.name, text: `never acted in ${r.chances} chances: its conditions may be wrong` }));
    return [...failed, ...trouble, ...undone, ...idle];
  }
  toJSON() {
    const { version, uses, rules } = this;
    return { version, uses, rules };
  }
}
function forgetOldest(table) {
  for (const key of Object.keys(table).slice(0, -MOST)) delete table[key];
}
