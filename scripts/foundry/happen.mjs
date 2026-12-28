/** Everything that is not the use of an item, carried out by the executor all the same: turns, moves, falls, rests. */
import { executor } from "../shared.mjs";
import { isStop } from "../engine/executor.mjs";
import { failed } from "../diagnostics.mjs";
import { act } from "./authority.mjs";
import { Log, post } from "./log.mjs";
import { Progress } from "./progress.mjs";

/** What an item cost whose action comes next, for the card of that action: actor uuid → { journal, card, activity }. */
const bills = new Map();
/** Pay for an item that stands for an action of the game, and then take the action: one Undo gives back both. */
export async function paidBefore(actor, { card, activity }, pay, run) {
  const bill = new Log();
  try {
    await pay(bill);
    bills.set(actor.uuid, { journal: bill.journal, card, activity });
    return await run();
  } finally {
    bills.delete(actor.uuid);
  }
}

/**
 * Do something as an action of its own, with its own card. No lines, no card.
 * @param {string} kind    "turnStart", "turnEnd", "combatStart", "move", "arrival", "area", "fall", "action",
 *                         "effectEnd", "rest" or "concentration"
 * @param {object} about   { actor, token, title, parent }
 * @param {Function} work  (log, action): what happens, in stages: log.step(...)
 * @returns the action, with its card in `card`
 */
export async function happen(kind, about, work) {
  // Taken at once: moving somewhere is an action of its own too, and must not take the bill of the teleport.
  const { journal: paid = [], ...price } = (kind === "action" && bills.get(about.actor?.uuid)) || {};
  if (kind === "action") bills.delete(about.actor?.uuid);
  const log = new Log(),
    action = executor.start(kind, { ...about, log });
  log.action = action;
  const progress = new Progress({
    log,
    actor: about.actor,
    about: () => ({ title: about.title }),
    opened: card => (action.card = card)
  });
  return executor.run(
    action,
    () => work(log, action),
    async () => {
      const { status, reason, undo } = action;
      if (status === "cancelled") log.note(reason, "ban");
      if (status === "failed")
        log.note("An error stopped this halfway. Undo takes back what was done.", "triangle-exclamation");
      const draft = await progress.close();
      log.journal.push(...paid);
      const more = { title: about.title, ...(price.card ? { price } : {}) };
      action.card = (await post(draft, about.actor, log, more)) ?? draft;
      if (status === "cancelled" && undo && action.card) await act("undo", { message: action.card.uuid });
    }
  );
}

/** One part of something bigger. An error in it is told on the card, and the other parts still happen. */
export async function piece(log, name, job) {
  try {
    return await job();
  } catch (err) {
    if (isStop(err)) throw err;
    failed(`in ${name}`, err);
    log.note(`${name}: an error stopped this part. Do it by hand.`, "triangle-exclamation");
  }
}
