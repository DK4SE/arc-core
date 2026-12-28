/**
 * One use at a time for each creature, from the moment it is about to be paid for until it has been.
 * Without it, two clicks in a row both see an action that is still there. No Foundry here.
 */
export class Gate {
  #held = new Map();
  /**
   * @param {number} brief   how long a use may take to say that it can be paid for. One that cannot never says so
   * @param {number} patience  how long it may then take to be paid for
   */
  constructor({ brief = 500, patience = 10000 } = {}) {
    Object.assign(this, { brief, patience });
  }
  /** Come in, or get a promise that is kept when it is worth trying again. `what`: tells two uses apart. */
  enter(key, what = null) {
    const now = this.#held.get(key);
    if (now) return now.over;
    let open;
    const over = new Promise(done => (open = done)),
      mine = { what, over, open, timer: null };
    this.#held.set(key, mine);
    this.#wait(key, mine, this.brief);
    return null;
  }
  /** It can be paid for: from here on it gets more time. */
  confirm(key) {
    const mine = this.#held.get(key);
    if (mine) this.#wait(key, mine, this.patience);
  }
  /** It has been paid for, or given up. */
  leave(key) {
    const mine = this.#held.get(key);
    if (!mine) return;
    clearTimeout(mine.timer);
    this.#held.delete(key);
    mine.open(mine.what);
  }
  #wait(key, mine, ms) {
    clearTimeout(mine.timer);
    mine.timer = setTimeout(() => this.#held.get(key) === mine && this.leave(key), ms);
  }
}
