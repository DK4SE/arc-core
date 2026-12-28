/**
 * Keeps the card of an action up to date while it goes on, so that a reload halfway loses nothing that was done:
 * the card still says what happened, Undo still takes it back, and a use can be repeated without paying again.
 */
import { ID } from "../shared.mjs";
import { act } from "./authority.mjs";
import { docOf } from "./facts.mjs";
import { keepPromises } from "./harm.mjs";
import { Log, post, resultOf } from "./log.mjs";

/** A quick use writes its card once, at the end. */
const FIRST = 1200,
  NEXT = 300;

export class Progress {
  #timer = null;
  #writing = null;
  #closed = false;

  /**
   * @param {Function} about   what the card keeps besides the log
   * @param {object} message   the card of a use. A turn or a walk has none: it gets one when there is something to tell
   * @param {Function} opened  called with a card that was made here
   */
  constructor({ log, actor, about, message = null, opened = null }) {
    Object.assign(this, { log, actor, about, message, opened });
    if (message ? !message.isOwner : !opened) return;
    if (message) this.#timer = setTimeout(() => this.#write(), FIRST);
    // From here on there is something to take back.
    log.changed = () => {
      if (this.#closed) return;
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => this.#write(), NEXT);
    };
    log.secure = () => {
      if (this.#closed) return;
      clearTimeout(this.#timer);
      this.#write();
      return this.#writing;
    };
  }
  #write() {
    if (this.#closed) return;
    this.#writing = Promise.resolve(this.#writing)
      .then(() => (this.#closed ? null : this.#save()))
      .catch(err => console.warn(`${ID} | saving the card`, err));
  }
  async #save() {
    const { log, actor, message } = this,
      about = { ...this.about(), state: "open" };
    if (message) return void (await message.update({ [`flags.${ID}.result`]: resultOf(log, about) }));
    this.message = await post(null, actor, log, about);
    if (this.message) this.opened(this.message);
  }
  /** Before the card is written for the last time. Gives back the card. */
  async close() {
    this.#closed = true;
    clearTimeout(this.#timer);
    this.log.changed = this.log.secure = null;
    await this.#writing;
    return this.message;
  }
}

/** After a reload, or when someone is gone: nobody carries on with what they had under way. */
export async function findInterrupted(gone = null) {
  const inCharge = !!game.users.activeGM?.isSelf;
  for (const message of game.messages) {
    const result = message.flags?.[ID]?.result;
    if (result?.state !== "open") continue;
    // This user's own only when the page has just loaded. Those of others when they are not there.
    if (gone ? message.author !== gone : !message.isAuthor && !(inCharge && !message.author?.active)) continue;
    const text = "The page was closed or reloaded halfway. What is written here was done, the rest was not.",
      lines = [...(result.lines ?? []), { text, icon: "triangle-exclamation" }];
    await message.update({ [`flags.${ID}.result`]: { lines, state: "interrupted" } });
  }
}
/** Give the creatures that were left out what they were about to take. `follow`: what comes after damage, see harm.mjs. */
export async function finishUse(message, follow) {
  const result = message.flags?.[ID]?.result,
    log = new Log();
  if (result?.state !== "interrupted" || !result.plan?.length) return;
  const { plan, lines: before = [], journal: done = [] } = result;
  // First of all: whoever presses the button a second time finds nothing left.
  await message.update({ [`flags.${ID}.result.plan`]: [], [`flags.${ID}.result.state`]: "finished" });
  await keepPromises(plan, log, follow);
  const { lines, journal } = log;
  await message.update({
    [`flags.${ID}.result.lines`]: [...before, ...lines],
    [`flags.${ID}.result.journal`]: [...done, ...journal]
  });
}
/** Take back what an interrupted use did, and do it again without paying. */
export async function repeatUse(message) {
  const { journal, activity: uuid, targets, scaling = 0, undone } = message.flags[ID].result,
    activity = docOf(uuid);
  if (!activity?.item?.isOwner) return ui.notifications.warn("ARC: the item is no longer there.");
  if (!undone && journal?.length && !(await act("undo", { message: message.uuid, keepCost: true }))) return null;
  await message.update({ [`flags.${ID}.result.state`]: "repeated" });
  const { type, system } = activity.item;
  return activity.use(
    {
      consume: false,
      scaling,
      ...(type === "spell" ? { spell: { slot: `spell${(system.level ?? 0) + scaling}` } } : {}),
      create: { measuredTemplate: false },
      arc: { targets, allowed: true, heard: true }
    },
    { configure: false },
    {}
  );
}
