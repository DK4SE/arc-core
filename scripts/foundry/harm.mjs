/**
 * The one way in which damage and healing reach a creature: an attack, a Fireball, thorns, a potion.
 *   plan    what everyone is about to take, which the rules may change
 *   apply   everyone takes it, at the same time
 *   follow  what comes of it, one creature after another: falling, kills, reactions
 * A Fireball hits all at once: the aura of a paladin who falls to it still protects the others.
 */
import { act, hpOf } from "./authority.mjs";
import { total } from "../engine/damage.mjs";
import { docOf } from "./facts.mjs";
import { nameOf } from "./log.mjs";
import { soften } from "./wounds.mjs";

/**
 * @param {Array<{target, amounts: Array<{value, type}>, multiplier}>} entries  changed in place by rules and listeners
 * @param {object} about  { source, activity, ignore, reduce, wards } as in wounds.mjs
 * @returns {Promise<object[]>} the entries that are left
 */
export async function plan(entries, about, log) {
  const data = { source: about.source ?? null, entries };
  await log.step("plan", data, async () => {
    for (const entry of data.entries)
      Object.assign(entry, await soften(entry.target, entry.amounts, { ...about, multiplier: entry.multiplier, log }));
  });
  return data.entries;
}

/**
 * What the card keeps about an entry until it is over, so that a reload halfway loses nothing. `done` is added once the
 * Hit Points have changed, and `past` says how much of what follows has happened.
 */
const noted = ({ target, amounts, multiplier, ignore, rolled = amounts }, about) => ({
  actor: target.uuid,
  parts: amounts,
  multiplier,
  ignore,
  by: about.source?.uuid ?? null,
  expect: hpOf(target),
  about: {
    activity: about.activity?.uuid ?? null,
    types: rolled.map(p => p.type),
    reactions: !!about.reactions,
    critical: !!about.critical
  },
  past: []
});
/** The list goes on the card before the first Hit Point changes. For one creature the next save is soon enough. */
export async function promise(entries, about, log) {
  const promises = entries.map(entry => noted(entry, about));
  log.plan.push(...promises);
  if (promises.length > 1) await log.secure?.();
  return promises;
}
export const kept = (promised, log) => {
  log.plan = log.plan.filter(entry => entry !== promised);
};

/**
 * @param {object} about  as for plan(), and { kind: "damage" or "healing", name, message, reactions, critical }
 * @param {object} then   told(target, done, taken): writes it on the card. follow: afterDamage() of perform.mjs
 * @returns {Promise<Array<{target, done}>>} whoever took something. No `done`: it could not be applied
 */
export async function inflict(entries, about, log, { told, follow = null }) {
  const { kind = "damage", source = null, name = "", message } = about,
    list = await plan(entries, about, log),
    promises = await promise(list, about, log);
  const strike = async (entry, promised) => {
    const taken = { kind, source, name, ...entry };
    const done = await log.step("apply", taken, async ({ target, amounts: parts, multiplier, ignore }) => {
      if (kind === "healing" && total(parts) * multiplier < 1) return undefined;
      const by = source?.uuid ?? null,
        done = log.did(await act("damage", { actor: target.uuid, parts, multiplier, message, ignore, by }));
      promised.done = done;
      return done;
    });
    return { taken, promised, done };
  };
  // Nobody waits for the others, and one that goes wrong does not keep the others from being told.
  const all = await Promise.allSettled(list.map((entry, i) => strike(entry, promises[i])));
  const struck = all.filter(one => one.status === "fulfilled").map(one => one.value);
  for (const one of struck) {
    if (one.done !== undefined) await told(one.taken.target, one.done, one.taken);
    if (!one.done || !follow) kept(one.promised, log);
  }
  const wrong = all.find(one => one.status === "rejected");
  if (wrong) throw wrong.reason;
  const reached = struck
    .filter(one => one.done !== undefined)
    .map(({ taken, done }) => ({ target: taken.target, done }));
  if (!follow) return reached;
  for (const { taken, promised, done } of struck)
    if (done) {
      const { types } = promised.about,
        { activity = null, reactions = false, critical = false } = about;
      await follow(taken.target, source, log, done, { activity, types, reactions, critical, past: promised.past });
      kept(promised, log);
    }
  return reached;
}

/**
 * The line of the card: what was rolled, and each step from there to what was taken.
 * `taken`: the entry, with { rolled, scale, steps } from wounds.mjs
 */
export function tell(target, lost, taken, log, label = "") {
  const { amounts, multiplier, rolled = amounts, scale = multiplier } = taken,
    damage = rolled.map(({ value, type }) => ({ value, type })),
    detail =
      damage.map(p => (p.type ? `${p.value} ${p.type}` : p.value)).join(", ") + (scale === 1 ? "" : `, ×${scale}`),
    text = `${label ? `${label}: ` : ""}${nameOf(target)} takes ${lost} damage (${detail})`;
  const final = Math.floor(total(amounts) * multiplier),
    steps = [...(taken.steps ?? [])];
  // Someone came in at a stage and changed the numbers.
  if (steps.length && steps.at(-1).value !== final) steps.push({ label: "Changed by a listener", value: final });
  for (const { label: step } of steps)
    if (/^(Resistance|Vulnerability|Immunity)/.test(step))
      log.word(target, step.replace(/, (half|double)$/, ""), !step.startsWith("Vuln"), null, "defence");
  log.note(text, "burst", { damage, times: scale, steps, ...(label ? {} : { about: { of: target, lost } }) });
}

/**
 * Carry out what an interrupted use still had to do. A creature whose Hit Points are no longer what they were then is
 * left alone: nobody can tell whether it had its share.
 */
export async function keepPromises(list, log, follow) {
  for (const { about = {}, past = [], done: before = null, ...entry } of list) {
    const target = docOf(entry.actor),
      who = target?.token?.name ?? target?.name ?? "A creature that is gone",
      same = !before || (!!target && hpOf(target).value === before.now),
      done = before ?? (target ? await act("damage", entry) : null);
    if (!same || !done || done.why) {
      const what = before ? "See by hand what followed its damage" : "Check them by hand";
      log.note(`${who}: its Hit Points have changed since. ${what}.`, "hand");
      continue;
    }
    const change = done.value + done.temp;
    if (!before) {
      log.did(done);
      log.note(`${who} ${change > 0 ? "regains" : "takes"} ${Math.abs(change)}`, change > 0 ? "heart" : "burst");
    }
    if (change <= 0)
      await follow(target, docOf(entry.by), log, done, { ...about, activity: docOf(about.activity), past });
  }
}
