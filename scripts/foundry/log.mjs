/** What one use or turn did, and how it reaches the chat. */
import { ID } from "../shared.mjs";
import { limitKey } from "../engine/rules.mjs";
import { markUsed, wasUsed } from "./authority.mjs";
import { tokenOf } from "./facts.mjs";

export const nameOf = actor => tokenOf(actor)?.name ?? actor?.name ?? "?";

/** Lines for the card, reasons for "Why?", and the journal for Undo. */
export class Log {
  lines = [];
  /** Each reason once, with everyone it holds for: text → names. */
  #why = new Map();
  journal = [];
  /** The action this belongs to. A turn or a fall has none yet: its steps just happen. */
  action = null;
  /** Called when there is something new to take back: the card is saved while the use goes on (progress.mjs). */
  changed = null;
  /** Set by progress.mjs: writes the card now, and waits for it. */
  secure = null;
  /** What everyone still has to take (harm.mjs). */
  plan = [];
  /** What did not happen, and why: [{ code, detail }]. The codes are REASONS in engine/trace.mjs. */
  misses = [];
  /** Rules that act once per action, and have. */
  #once = new Set();
  /** Rules that are answering damage right now. Two creatures with thorns would go on for ever. */
  answering = new Set();

  get trace() {
    return this.action?.trace ?? null;
  }
  /** What applicable() tells about the rules of `actor` it leaves out. */
  dropped(actor) {
    return this.trace?.watch(nameOf(actor)) ?? null;
  }
  /** Something did not happen. `text`: what the table should read, and do by hand. */
  missed(code, text = null, detail = "") {
    this.misses.push({ code, detail });
    if (text) this.note(text, "hand");
  }
  /** Has this limited rule of `actor` been used? */
  used(actor) {
    return key => wasUsed(actor, key) || this.#once.has(`${actor.uuid}|${key}`);
  }
  /** Remember that a rule was used, for as long as its limit says. */
  async remember(actor, c) {
    const key = limitKey(c.identifier, c.rule, c.ctx);
    if (c.rule.limit === "action") this.#once.add(`${actor.uuid}|${key}`);
    else this.did(await markUsed(actor, key));
    this.trace?.add({ rule: c.identifier, name: c.name, when: c.rule.when, who: nameOf(actor), status: "eligible" });
  }

  /** One stage of the action (engine/executor.mjs). Everything that rolls, hurts or gives an effect goes through here. */
  step(stage, data, work) {
    return this.action ? this.action.step(stage, data, work) : work(data);
  }
  /**
   * `damage`: [{ value, type }], shown in the colour of each kind. `times`: the multiplier.
   * `steps`: [{ label, value }], how the damage was worked out.
   * `gm`: a line for the GM alone.
   * `about`: what the line says of one creature, for a table of many (ui/crowd.mjs): { save }, { lost } or { fate }.
   * `mark`: [actor, word, good, roll, kind], what is told about its token on every screen (ui/words.mjs). For more: `word`.
   */
  note(text, icon = "circle-info", { damage, times, steps, mark, about, gm } = {}) {
    if (mark) this.word(...mark);
    const words = this.#words.splice(0);
    this.lines.push({
      text,
      icon,
      ...(gm ? { gm: true } : {}),
      ...(words.length ? { mark: words } : {}),
      ...(damage ? { damage, times: times ?? 1 } : {}),
      ...(steps?.length > 1 ? { steps } : {}),
      ...(about ? { about: { ...about, of: about.of.uuid, name: nameOf(about.of) } } : {})
    });
  }
  #words = [];
  /** A word for a creature's token. It is told with the next line of the card. */
  word(actor, text, good = null, roll = null, kind = "effect") {
    const token = tokenOf(actor)?.uuid;
    if (token) this.#words.push({ token, text, good, roll, kind });
  }
  /**
   * A reason for "Why?". `who`: the creature it is about; the same reason for eight of them is one line with eight names.
   * `by`: what is different for each, such as whom it stands behind.
   */
  because(text, who = null, by = null) {
    if (!this.#why.has(text)) this.#why.set(text, new Set());
    if (who) this.#why.get(text).add(by ? `${who} (${by})` : who);
  }
  get why() {
    return [...this.#why].map(([text, names]) => (names.size ? `${text}: ${[...names].join(", ")}` : text));
  }
  /** Several reasons for the same thing share one line: "Advantage: target prone, Vex". */
  group(label, reasons) {
    if (reasons.length) this.because(`${label}: ${[...new Set(reasons)].join(", ")}`);
  }
  /** Keep what `act` returned, so Undo can take it back. */
  did(entry) {
    if (entry?.op && entry.op !== "none") {
      this.journal.push(entry);
      this.changed?.();
    }
    return entry;
  }
  /** The price of the use itself. Undo gives it back; repeating or cancelling a use does not. */
  paid(entry) {
    if (entry?.op && entry.op !== "none") this.journal.push({ ...entry, cost: true });
  }
  save(target, ability, dc, result, suffix = "") {
    // A listener may have asked for another ability or DC.
    ability = result.ability ?? ability;
    dc = result.dc ?? dc;
    const outcome = result.success ? "success" : "failure";
    const text = `${nameOf(target)}: ${ability.toUpperCase()} save ${result.total ?? "auto"} vs DC ${dc}, ${outcome}${suffix}`;
    this.note(text, result.success ? "check" : "xmark", {
      ...(suffix
        ? {}
        : { about: { of: target, save: { ability, dc, total: result.total ?? null, success: !!result.success } } }),
      mark: [target, savedWord(result), !!result.success, result.total, "save"]
    });
  }
}

const savedWord = ({ success, total, edge = 0 }) => {
  if (total === null || total === undefined) return success ? "Saved without a roll" : "Failed save, no roll";
  return `${success ? "Saved" : "Failed save"}${edge ? `, ${edge > 0 ? "Advantage" : "Disadvantage"}` : ""}`;
};
/** What the card keeps. `about`: { title, item, activity, targets, scaling }. */
export const resultOf = ({ lines, why, journal, trace, plan }, about) => ({
  lines,
  why,
  journal,
  // Always written: an update of a message only adds to what is there.
  plan,
  state: "done",
  ...(trace ? { trace: trace.id } : {}),
  ...about
});

/** Write the result on the usage card, or on a card of its own when there is none. */
export async function post(message, actor, log, about = {}) {
  // A card that was saved halfway has to say that it is over.
  if (!log.lines.length && message?.flags?.[ID]?.result?.state !== "open") return null;
  const result = resultOf(log, { title: "", ...about });
  if (message?.isOwner) {
    const isThere = () => !!game.messages?.get?.(message.id);
    try {
      return await message.update({ [`flags.${ID}.result`]: result });
    } catch (err) {
      if (isThere()) throw err;
      // Somebody deleted the card meanwhile. What was done still has to be told, and to be taken back.
      const { deltas = null, concentration = null } = message.system ?? {};
      if (deltas || concentration) result.owed = { deltas, concentration };
    }
  }
  const ChatMessage5e = ChatMessage.implementation;
  return ChatMessage5e.create({
    speaker: ChatMessage5e.getSpeaker({ actor }),
    content: "",
    flags: { [ID]: { result } }
  });
}
