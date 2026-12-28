/**
 * Carries out what happens, one named stage after another. No Foundry here.
 *
 * The rule book answers "what applies?". This answers "what happens now, and may it go on?".
 * An Action is one thing under way: a Fireball, the start of a turn, a walk. It can wait, stop, and say where it is.
 * One action can belong to another, as the damage of an area belongs to the turn that brought it: they stop together.
 * Listeners come in before or after a stage: they change its data, skip its work, or cancel the whole action.
 */

import { Trace } from "./trace.mjs";

/** In their usual order. From "roll" to "effect" they repeat for each attack and each target. `moments`: rules read there. */
export const STAGES = {
  declare: { hint: "someone is about to use something", early: true, moments: [] },
  validate: { hint: "is it allowed? Listeners add to data.reasons", early: true, moments: ["beforeUse"] },
  pay: { hint: "dnd5e has taken uses and slots; the turn's action is marked", moments: ["paying"] },
  target: { hint: "who is affected: data.targets", moments: [] },
  cast: { hint: "choices about the spell, and Counterspell", moments: ["casting", "cast"] },
  roll: {
    hint: 'a d20 test: data.kind is "attack", "save", "death", "concentration" or "check"',
    moments: [
      ..."concentration breaking".split(" "),
      ..."targeted targetedBy reached aiming facing bracing attack attacked miss allyMissed".split(" "),
      ..."save selfSaveFailed allySaveFailed selfSaveMade saveNearby".split(" ")
    ]
  },
  react: {
    hint: "answers to that roll, before anything is dealt",
    moments: ["hitBy", "allyHitBy", "saveMade", "saveFailed"]
  },
  land: {
    hint: "an attack has hit or missed: its damage, its effects and all it brings are inside this stage",
    moments: ["hit", "missedBy", "deflected"]
  },
  damage: {
    hint: "damage or healing of the use is rolled and dealt, and answered",
    moments: "damage damageRolled damagedBy dropped died allyDropped kill dropNearby".split(" ")
  },
  plan: {
    hint: "what everyone is about to take, before anyone does: data.entries, each { target, amounts, multiplier }",
    moments: ["hurting", "healing"]
  },
  apply: {
    hint: "one creature takes it, at the same time as the others: data.amounts, final when it is damage",
    moments: []
  },
  effect: { hint: "one creature is about to get an effect or a condition", moments: ["effects", "afflicted"] },
  follow: { hint: "what comes after the use, and what an action without an item does", moments: ["used"] },
  moment: {
    hint: "a turn, a combat or a rest begins or ends, or an effect is over: data.when says which",
    moments: [
      ..."turnStart turnEnd otherTurnStart otherTurnEnd zoneArrives zoneTurnStart zoneTurnEnd zoneCasterTurnEnd".split(
        " "
      ),
      ..."initiative ended rested shortRested".split(" ")
    ]
  },
  leave: {
    hint: "data.token is about to leave or enter the reach of data.foe, who may strike",
    moments: ["opportunity"]
  },
  move: { hint: "a token goes from data.cells[data.from] to data.cells[data.to]", moments: [] },
  arrive: {
    hint: "a token has moved: areas on its way, and whoever waited for it. data.trail is where it has been",
    moments: ["zoneEnter", "zoneMove", "zoneInside", "approached"]
  },
  fall: { hint: "a creature lands after data.feet", moments: ["falling", "allyFalling", "aloft"] },
  close: { hint: "the card is written. Always runs, also after an error", moments: [] }
};

/** Thrown at the border of a stage to leave a cancelled action. */
class Stopped extends Error {
  constructor(action) {
    super(action.reason ?? "Cancelled");
    this.action = action;
  }
}
/** Was this thrown to leave a cancelled action? Whoever catches errors must let it go on. */
export const isStop = err => err instanceof Stopped;

/** How long a listener may take, in milliseconds. One that needs longer calls action.pause(). */
const PATIENCE = 120000;

export class Action {
  /** "declared", "running", "done", "cancelled" or "failed". */
  status = "declared";
  stage = null;
  /** Every stage it went into, in order. */
  history = [];
  reason = null;
  /** What to do about a cancelled action: give back what it cost, and take back what it did. */
  refund = false;
  undo = false;
  error = null;
  failedAt = null;
  /** The action it is a part of. */
  parent = null;
  #children = new Set();
  #executor;
  /** The stages it is inside of, the outermost first: [{ stage }]. Reactions of several creatures can overlap. */
  #inside = [];
  /** Stages whose own work has begun. */
  #begun = new Set();
  /** Where each error first came up. It passes through every outer stage on its way out. */
  #where = new WeakMap();
  #closing = false;
  #gate = null;
  #stop;
  #stopped = new Promise(resolve => (this.#stop = resolve));

  constructor(executor, id, kind, about = {}) {
    this.#executor = executor;
    Object.assign(this, about, { id, kind });
    /** Shared by everything one action brought about, also on the cards and in the reports. */
    this.correlation = this.parent?.correlation ?? newId();
    this.trace = new Trace(this.parent ? newId() : this.correlation, kind, this.parent?.trace.id, this.correlation);
    this.parent?.adopt(this);
  }
  adopt(child) {
    this.#children.add(child);
    if (this.cancelled) child.cancel(this.reason, this);
  }
  get targets() {
    return (this.use?.targets ?? []).map(t => t.actor);
  }
  get cancelled() {
    return this.reason !== null;
  }
  get paused() {
    return !!this.#gate;
  }
  get over() {
    return ["done", "cancelled", "failed"].includes(this.status);
  }
  /** Has the work of this stage begun? One that a listener skipped does not count. */
  passed(stage) {
    return this.#begun.has(stage);
  }
  /** Where it is, the outermost stage first: "land > roll". */
  get path() {
    return this.#inside.map(frame => frame.stage).join(" > ") || (this.stage ?? "");
  }

  /** Wait before the next stage, until resume(). */
  pause() {
    if (this.#gate || this.over) return;
    let open;
    const wait = new Promise(resolve => (open = resolve));
    this.#gate = { wait, open };
  }
  resume() {
    this.#gate?.open();
    this.#gate = null;
  }
  /** Stop at the next border between stages. False when it is too late. */
  cancel(reason = "Cancelled.", { refund = false, undo = false } = {}) {
    if (this.over || this.cancelled || this.#closing) return false;
    Object.assign(this, { reason: String(reason), refund, undo });
    this.resume();
    this.#stop();
    for (const child of this.#children) child.cancel(reason, { refund, undo });
    return true;
  }

  /** Go through one stage: listeners before, the work, listeners after. The work gets `data`; undefined when skipped. */
  async step(stage, data, work) {
    // What comes after the card is written could not be undone any more.
    if (this.#closing && stage !== "close") throw new Stopped(this);
    await this.#border();
    this.#enter(stage, data);
    const frame = { stage },
      began = performance.now();
    this.#inside.push(frame);
    try {
      const goes = await this.#executor.hear(stage, "before", data, this);
      await this.#border();
      if (goes) {
        this.#begun.add(stage);
        data.outcome = await work(data);
        await this.#executor.hear(stage, "after", data, this);
      }
      await this.#border();
      return data.outcome;
    } catch (err) {
      if (err instanceof Object && !this.#where.has(err)) this.#where.set(err, this.path);
      throw err;
    } finally {
      this.trace.time(stage, performance.now() - began);
      // Back to the stage it is inside of, also after an error that someone catches further out.
      this.#inside = this.#inside.filter(other => other !== frame);
      if (!this.#closing || stage === "close") this.stage = this.#inside.at(-1)?.stage ?? stage;
    }
  }
  /** declare and validate: dnd5e waits for the answer, so nothing here can take time. False stops the use. */
  early(stage, data) {
    this.#enter(stage, data);
    this.#begun.add(stage);
    if (!this.#executor.hearNow(stage, data, this)) this.cancel();
    return !this.cancelled;
  }
  #enter(stage, data) {
    if (!Object.hasOwn(STAGES, stage)) throw new Error(`There is no stage called "${stage}".`);
    this.stage = stage;
    this.history.push(stage);
    this.#executor.announce(stage, this, data);
  }
  async #border() {
    if (this.#closing) return;
    if (this.#gate) await this.#gate.wait;
    this.check();
  }
  check() {
    if (this.cancelled) throw new Stopped(this);
  }
  /** From here on it is too late to cancel or to wait. */
  finish(error) {
    this.failedAt = error ? (this.#where.get(error) ?? this.path) : null;
    this.error = error;
    this.#closing = true;
    this.#inside = [];
    this.stage = "close";
    this.resume();
    this.status = error ? "failed" : this.cancelled ? "cancelled" : "done";
    this.parent?.forget(this);
  }
  forget(child) {
    this.#children.delete(child);
  }
  /** Resolves when the action is cancelled, so that nobody waits for a listener in vain. */
  get stopped() {
    return this.#stopped;
  }
}

/** No crypto.randomUUID: browsers only have it on https, and many tables play over plain http. */
const newId = () => Array.from({ length: 12 }, () => Math.floor(Math.random() * 36).toString(36)).join("");
/** How many traces are remembered. */
const REMEMBERED = 40;

export class Executor {
  constructor({ patience = PATIENCE } = {}) {
    this.patience = patience;
  }
  /** What the last actions did and why, the newest first. In memory only. */
  traces = [];
  #listeners = [];
  #running = new Map();
  #count = 0;
  /** Set by main.mjs: how to tell others about a stage, and what to do with an error in a listener. */
  announce = () => {};
  /** Called with every action that is over. */
  closed = () => {};
  report = (where, err) => console.error(where, err);

  /**
   * Come in at a stage. The handler gets (data, action); returning false skips the stage's own work.
   * Lower `order` goes first. `kinds`: only these kinds of action, such as ["use"]. Returns a function that takes the listener away.
   */
  on(stage, handler, { when = "before", order = 0, source = "external", kinds = null } = {}) {
    if (!Object.hasOwn(STAGES, stage)) throw new Error(`There is no stage called "${stage}".`);
    if (typeof handler !== "function") throw new Error("A stage needs a function to call.");
    if (!["before", "after"].includes(when)) throw new Error('`when` is "before" or "after".');
    if (STAGES[stage].early && when === "after") throw new Error(`"${stage}" has nothing to come after: use "before".`);
    const listener = { stage, handler, when, order, source, kinds: kinds && [kinds].flat() };
    this.#listeners = [...this.#listeners, listener].sort((a, b) => a.order - b.order);
    return () => {
      this.#listeners = this.#listeners.filter(l => l !== listener);
    };
  }
  /** Take away every listener of one source. */
  off(source) {
    this.#listeners = this.#listeners.filter(l => l.source !== source);
  }
  #at(stage, when, { kind }) {
    return this.#listeners.filter(l => l.stage === stage && l.when === when && (!l.kinds || l.kinds.includes(kind)));
  }
  /** The answer of a listener. It is not waited for once the action is cancelled, or for ever. */
  async #answer(answer, stage, action) {
    if (typeof answer?.then !== "function") return answer;
    let timer;
    const late = new Promise((_, reject) => {
      const error = new Error(`no answer after ${Math.round(this.patience / 1000)} seconds, going on without it`);
      timer = setTimeout(() => reject(error), this.patience);
    });
    // Its own error, if it comes too late, is nobody's business any more.
    Promise.resolve(answer).catch(() => {});
    try {
      return await Promise.race([answer, late, ...(stage === "close" ? [] : [action.stopped])]);
    } finally {
      clearTimeout(timer);
    }
  }
  /** A listener with an error is reported and passed over: it does not stop the game. */
  async hear(stage, when, data, action) {
    let goes = true;
    for (const { handler, source } of this.#at(stage, when, action)) {
      if (action.cancelled && stage !== "close") break;
      try {
        if ((await this.#answer(handler(data, action), stage, action)) === false) goes = false;
      } catch (err) {
        this.report(`in a listener of ${source}, ${when} ${stage}`, err);
      }
    }
    // The card is always written.
    return goes || stage === "close";
  }
  hearNow(stage, data, action) {
    for (const { handler, source } of this.#at(stage, "before", action)) {
      try {
        const answer = handler(data, action);
        if (typeof answer?.then === "function") throw new Error(`"${stage}" cannot wait: answer at once.`);
        if (answer === false) return false;
      } catch (err) {
        this.report(`in a listener of ${source}, ${stage}`, err);
      }
      if (action.cancelled) return false;
    }
    return true;
  }

  start(kind, about) {
    return new Action(this, ++this.#count, kind, about);
  }
  /** Everything under way on this screen, the oldest first. */
  get running() {
    return [...this.#running.values()];
  }
  /** Do the work, then close, whatever happened in between. An error comes out again once the card is written. */
  async run(action, work, close) {
    if (action.over || this.#running.has(action.id)) throw new Error("An action is carried out only once.");
    this.#running.set(action.id, action);
    this.traces = [action.trace, ...this.traces].slice(0, REMEMBERED);
    action.trace.title = action.item?.name ?? action.title ?? action.kind;
    let error = null;
    try {
      action.check();
      action.status = "running";
      action.trace.begin();
      await work(action);
      action.check();
    } catch (err) {
      if (!(err instanceof Stopped && err.action === action)) error = err;
    }
    action.finish(error);
    try {
      await action.step("close", {}, () => close(action));
    } catch (err) {
      if (error) this.report("while closing", err);
      error ??= err;
    } finally {
      this.#running.delete(action.id);
      action.trace.error = error ? `${action.failedAt}: ${error.message}` : action.reason;
      action.trace.close(action.status);
      this.closed(action);
    }
    if (error) throw error;
    return action;
  }
}
