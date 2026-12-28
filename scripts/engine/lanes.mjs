/**
 * One lane for each creature: changes to the same one wait for each other, changes to different ones do not.
 * A change that fails or never answers does not hold up the next. No Foundry here.
 */
export class Lanes {
  #ends = new Map();
  constructor(patience = 10000) {
    this.patience = patience;
  }
  get busy() {
    return this.#ends.size;
  }
  run(key, job) {
    const before = this.#ends.get(key),
      mine = before ? before.then(job) : Promise.resolve().then(job);
    let timer;
    const end = Promise.race([
      mine.catch(() => {}),
      // Counted from its own turn, not from the moment it joined.
      (before ?? Promise.resolve()).then(() => new Promise(done => (timer = setTimeout(done, this.patience))))
    ]).then(() => {
      clearTimeout(timer);
      if (this.#ends.get(key) === end) this.#ends.delete(key);
    });
    this.#ends.set(key, end);
    return mine;
  }
}
