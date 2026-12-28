/** Keeps two uses of one creature from being paid for at once. dnd5e asks here right before it takes anything. */
import { listen } from "../entrance.mjs";
import { ID, setting, trace } from "../shared.mjs";
import { Gate } from "../engine/gate.mjs";
import { refusals } from "./legality.mjs";

const gate = new Gate();
/** What another use brings costs nothing of its own, and may come while that one is still going on. */
const isFree = ({ reaction, zone, extra, granted } = {}) => !!(reaction || zone || extra || granted);
const applies = (activity, usage) => setting("enabled") && !!activity.actor && !isFree(usage.arc);

/** Paid for, or given up: the next one may come. */
export const settled = actor => gate.leave(actor?.uuid);

/** @param {Function} again  uses the activity once more, with what was already chosen */
export function registerGate(again) {
  listen("dnd5e.preActivityConsumption", (activity, usage) => {
    if (!applies(activity, usage)) return;
    const busy = gate.enter(activity.actor.uuid, activity.uuid);
    if (!busy) return;
    trace("waits for the use before it", activity.item?.name);
    busy
      .then(before => {
        // The second half of a double click. Another attack that is still to be had goes on.
        if (before === activity.uuid && !usage.arc?.allowed && refusals(activity).length)
          return void trace("a double click", activity.item?.name);
        return again(activity, usage);
      })
      .catch(err => console.error(`${ID} | after waiting`, err));
    return false;
  });
  // From here on dnd5e writes to the server, which can take a while.
  listen("dnd5e.activityConsumption", (activity, usage) => {
    if (applies(activity, usage)) gate.confirm(activity.actor.uuid);
  });
}
