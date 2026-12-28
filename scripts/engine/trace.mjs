/**
 * What became of every rule during one action, and why. Plain data: names and codes, never a document.
 * It stays in the memory of the screen that carried the action out, and never goes to the chat by itself.
 */

/** Why something did not happen. The code is for programs, the text for people. */
export const REASONS = {
  CONDITION: "its conditions are not met",
  LIMIT_USED: "already used this turn",
  NOT_OWN_TURN: "only on its own turn",
  ITEM_NOT_READY: "the item is not equipped, attuned or prepared",
  CONFLICT: "does not go together with another rule",
  MISSING_REQUIREMENT: "needs another rule that did not act",
  CHOICES_OFF: "nobody is asked, by the settings",
  NOT_ASKED: "there is no time to choose here",
  CANNOT_PAY: "its price cannot be paid",
  DECLINED: "not chosen, or no answer in time",
  NO_LONGER_VALID: "something changed before it could act",
  AUTO_MOVEMENT_DISABLED: "forced movement is off in the settings: move it by hand",
  NO_TOKEN: "there is no token on the scene",
  NO_TARGET: "there is nobody it could be about",
  NO_ROOM: "a wall or the lack of space keeps it there",
  IMMUNE: "the target is immune",
  PROTECTED: "another rule protects the target",
  ALREADY: "the target has it already",
  REFUSED: "Foundry or another module did not accept the change",
  CHAIN: "it has already answered in this chain of events",
  STALE: "it was decided on something that is no longer so",
  NO_CHANGE: "nothing changed",
  ERROR: "an error stopped it",
  UNSUPPORTED: "nobody carries this out"
};
/** "eligible" and "discarded" are about the rule; the others are about one thing it does. */
export const STATUSES = ["discarded", "eligible", "applied", "skipped", "blocked", "failed", "unsupported"];
const BLOCKED = ["NO_ROOM", "IMMUNE", "PROTECTED", "REFUSED", "STALE", "CHAIN"];
export const statusOf = code =>
  code === "ERROR"
    ? "failed"
    : code === "UNSUPPORTED"
      ? code.toLowerCase()
      : BLOCKED.includes(code)
        ? "blocked"
        : "skipped";

const MOST = 600;
export class Trace {
  entries = [];
  /** Entries beyond the limit: counted, not kept. */
  dropped = 0;
  /** Milliseconds inside each stage, those inside of it included, and how long people were waited for. */
  times = {};
  waited = 0;
  /** From the click until the work began: dnd5e takes the cost, and the user places the area on the map. */
  before = 0;
  status = "running";
  title = null;
  error = null;
  #seen = new Map();
  constructor(id, kind, parent = null, correlation = id) {
    Object.assign(this, { id, kind, parent, correlation, at: Date.now() });
  }
  /** @param {object} e  { rule, name, when, who, status, reason?, detail?, word?, executor?, target?, ms? } */
  add(e) {
    const key = [e.rule, e.name, e.when, e.who, e.status, e.reason, e.detail, e.word, e.target].join("|"),
      before = this.#seen.get(key);
    // The same question is often asked more than once. What was done is always a line of its own.
    if (before && !e.word) return void before.times++;
    if (this.entries.length >= MOST) return void this.dropped++;
    const entry = { ...e, times: 1 };
    this.#seen.set(key, entry);
    this.entries.push(entry);
  }
  /** What applicable() and candidates() call with each rule they leave out. */
  watch(who) {
    return (c, when, reason, detail = "") =>
      // The rules of the game are for everyone: that a target is not prone is no news.
      c.identifier !== "everyone" &&
      this.add({ rule: c.identifier, name: c.name, when, who, status: "discarded", reason, detail });
  }
  time(stage, ms) {
    this.times[stage] = (this.times[stage] ?? 0) + ms;
  }
  begin() {
    this.before = Date.now() - this.at;
  }
  /** What the module itself needed, in milliseconds: without dnd5e's part, and without the time people took to answer. */
  get own() {
    return Math.max(0, (this.ms ?? 0) - this.before - this.waited);
  }
  close(status) {
    this.status = status;
    this.ms = Date.now() - this.at;
    this.#seen.clear();
  }
  get counts() {
    const out = Object.fromEntries(STATUSES.map(s => [s, 0]));
    for (const { status, times } of this.entries)
      out[status] += status === "discarded" || status === "eligible" ? 1 : times;
    return out;
  }
  /** Plain data, for a copy. */
  toJSON() {
    const { id, correlation, kind, parent, error, at, ms, own, before, waited } = this,
      { status, title, counts, times, entries, dropped } = this;
    return {
      id,
      correlation,
      kind,
      parent,
      title,
      error,
      at: new Date(at).toISOString(),
      ms,
      own,
      before,
      status,
      counts,
      times,
      waited,
      dropped,
      entries
    };
  }
}
/** One line in words: "Push (hit): skipped, forced movement is off…". */
export function inWords({ name, rule, when, who, word, status, reason, detail, target, times }) {
  const what = word
      ? `${name ?? rule}, ${word}${target ? ` on ${target}` : ""}`
      : `${name ?? rule}${who ? `, ${who}` : ""}`,
    why = reason ? `: ${REASONS[reason] ?? reason}${detail ? ` (${detail})` : ""}` : "";
  return `${what} [${when}] ${status}${why}${times > 1 ? ` ×${times}` : ""}`;
}

const at = (sorted, part) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))] ?? 0;
const spread = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return { n: sorted.length, p50: at(sorted, 0.5), p95: at(sorted, 0.95), max: sorted.at(-1) ?? 0 };
};
/** Many traces in a few numbers. Milliseconds are those of the module itself. */
export function metrics(traces) {
  const over = traces.filter(t => t.status !== "running"),
    status = Object.fromEntries(STATUSES.map(s => [s, 0])),
    reasons = {},
    failures = {},
    stages = {};
  for (const trace of over) {
    for (const [s, n] of Object.entries(trace.counts)) status[s] += n;
    for (const { reason, status: s, executor } of trace.entries) {
      if (reason) reasons[reason] = (reasons[reason] ?? 0) + 1;
      if (s === "failed") failures[executor ?? "other"] = (failures[executor ?? "other"] ?? 0) + 1;
    }
    for (const [stage, ms] of Object.entries(trace.times)) (stages[stage] ??= []).push(ms);
  }
  return {
    actions: over.length,
    failedActions: over.filter(t => t.status === "failed").length,
    status,
    reasons,
    failures,
    ms: spread(over.map(t => t.own)),
    waited: spread(over.map(t => t.waited)),
    stages: Object.fromEntries(Object.entries(stages).map(([stage, all]) => [stage, spread(all)]))
  };
}
