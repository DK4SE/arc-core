/**
 * Does one thing after another, and always knows where it is. Nothing here knows any game.
 *
 * What is under way is a pile of scenes. A scene is a list of parts, done in order, and only the scene on top goes on.
 * That is all an interruption is: another scene on top. When it is over, the one below goes on where it was.
 *
 * A part says how it went:
 *   nothing          it is done: on to the next part
 *   first(scene)     that scene goes first, and then this part is done again
 *   ask(questions)   people have to decide, all at the same time. Then it is done again, with their answers in `given`
 *   listen()         it waits for a request. Then it is done again, with the request in `given.request`
 *   stop()           the rest of the scene does not happen
 *
 * The state is plain data. Whoever saves it after every step can go on from there, on another day and another screen.
 */

export const first = scene => ({ first: scene });
export const ask = questions => ({ ask: [questions].flat() });
export const listen = () => ({ listen: true });
export const stop = () => ({ stop: true });

/**
 * One part of a scene.
 * @param {string} name
 * @param {Function} work  (scene, tools) => how it went. `scene.about` is its data, `scene.given` what people said
 * @param {object} traits  `changes`: it changes the table, so it is never silently done twice after a reload.
 *                         `once`: about => a name. Whatever has that name is carried out only once
 */
export const part = (name, work, { changes = false, once = null } = {}) => ({ name, work, changes, once });

const VERSION = 1;
/** So many steps without a person in between are a circle. */
const PATIENCE = 500;
/** How many names of finished parts are kept. */
const REMEMBERED = 200;

const opened = ({ kind, ...about }) => ({ kind, at: 0, about, given: {} });
export const newState = scene => ({
  version: VERSION,
  pile: [opened(scene)],
  waiting: null,
  changing: false,
  done: [],
  asked: 0
});
export const isState = state => state?.version === VERSION && Array.isArray(state.pile);

export class Conductor {
  /** Each run has a number. One that was left behind sees that it is not the last, and stops. */
  #run = 0;
  /**
   * @param {object} scenes  { kind: [part, …] }
   * @param {object} state   from newState(), or one that was saved
   * @param {object} tools   handed to every part
   * @param {Function} save  gets the state after every step
   * @param {Function} tell  gets every part as it begins: { scene, part, about }
   */
  constructor({ scenes, state, tools = {}, save = () => {}, tell = () => {} }) {
    if (!isState(state)) throw new Error("this state cannot go on here");
    Object.assign(this, { scenes, state, tools, save, tell });
  }

  get scene() {
    return this.state.pile.at(-1);
  }
  get part() {
    return this.scene && this.scenes[this.scene.kind][this.scene.at];
  }
  get waiting() {
    return this.state.waiting;
  }

  /** Go on until somebody has to decide, or everything is over. */
  async run() {
    const run = ++this.#run;
    for (let steps = 0; this.scene && !this.waiting && run === this.#run; steps++) {
      if (steps < PATIENCE) await this.#step(run);
      else this.#trouble("circle");
      if (run === this.#run) await this.save(this.state);
    }
  }
  /** Go on from a saved state. What was cut short while it changed the table is for a person to judge. */
  async resume() {
    if (this.state.changing) this.#trouble("cut-short");
    await this.run();
  }
  /** Leave everything that is under way, and stand in the lowest scene again. */
  leave() {
    this.#run++;
    // What had begun to change the table is not begun again.
    if (this.state.changing) this.#remember(this.part?.once?.(this.scene.about));
    Object.assign(this.state, { pile: this.state.pile.slice(0, 1), waiting: null, changing: false });
    this.scene.given = {};
  }

  /** Take the answer to a question. False when nobody is asking that any more, or when it is no answer to it. */
  answer(id, choice) {
    const question = this.waiting?.questions?.find(q => q.id === id && !q.answered);
    if (!question) return false;
    const known = question.options.map(o => o.id).concat(question.otherwise);
    if (![choice].flat().every(c => known.includes(c))) return false;
    Object.assign(question, { answered: true, choice });
    if (this.waiting.questions.every(q => q.answered)) {
      for (const q of this.waiting.questions) this.scene.given[q.key] = q.choice;
      this.state.waiting = null;
    }
    return true;
  }
  /** Hand a request to the part that listens. False when none does. */
  request(request) {
    if (!this.waiting?.listen) return false;
    this.scene.given.request = request;
    this.state.waiting = null;
    return true;
  }

  async #step(run) {
    const { scene, part } = this;
    if (!part) return void this.state.pile.pop();
    const name = part.once?.(scene.about);
    if (this.state.done.includes(name)) return this.#next(scene);
    if (scene.given.trouble === "skip") return this.#next(scene, name);
    delete scene.given.trouble;

    if (part.changes) {
      this.state.changing = true;
      await this.save(this.state);
    }
    this.tell({ scene: scene.kind, part: part.name, about: scene.about });
    let outcome;
    try {
      outcome = (await part.work(scene, this.tools)) ?? {};
    } catch (error) {
      if (run === this.#run) this.#trouble("error", String(error?.message ?? error));
      return;
    }
    // Somebody went on without it.
    if (run !== this.#run) return;
    this.state.changing = false;
    this.#follow(scene, outcome, name);
  }
  #follow(scene, outcome, name) {
    if (outcome.first) this.state.pile.push(opened(outcome.first));
    else if (outcome.ask) this.#ask(outcome.ask);
    else if (outcome.listen) this.state.waiting = { listen: true };
    else if (outcome.stop) this.state.pile.pop();
    else this.#next(scene, name);
  }
  #next(scene, name) {
    this.#remember(name);
    scene.at++;
    scene.given = {};
  }
  #remember(name) {
    const { done } = this.state;
    if (name && !done.includes(name)) done.push(name);
    done.splice(0, done.length - REMEMBERED);
  }
  #ask(questions) {
    this.state.waiting = { questions: questions.map(q => ({ ...q, id: `q${++this.state.asked}` })) };
  }
  /** Something went wrong. The rest does not stop for it: somebody says whether to do this part again or to leave it. */
  #trouble(why, message = "") {
    this.state.changing = false;
    const about = { why, message, part: this.part?.name };
    this.#ask([{ key: "trouble", about, options: [{ id: "again" }, { id: "skip" }], otherwise: "skip" }]);
  }
}
