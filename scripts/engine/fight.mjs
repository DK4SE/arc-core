/**
 * How a fight goes, as scenes for the conductor (conductor.mjs). No Foundry here: `table` does whatever has to be done.
 *
 *   opening    who is surprised → everyone rolls Initiative → ties → begin → what comes with rolling Initiative
 *   ending     let the last action finish → the end of the turn → Legendary Actions → is it over? → pass the turn
 *   arriving   the start of a turn
 *
 * The turn passes last. Nobody can act on a turn whose beginning, or the end of the one before, is still going on.
 */
import { ask, first, listen, part, stop } from "./conductor.mjs";

/** "Nobody", "no", "as it is": what counts when a question is not answered. */
const NO = "no";

/* The whole fight: it waits for the turn to be passed, or to have been passed */

const SCENE_FOR = { begin: "opening", pass: "ending", arrived: "arriving" };
function turns({ given }) {
  const { type, ...about } = given.request ?? {};
  delete given.request;
  return SCENE_FOR[type] ? first({ kind: SCENE_FOR[type], ...about }) : listen();
}

/* Before the first turn */

/** A surprised creature has Disadvantage on its Initiative roll. It matters only to those who still have to roll. */
async function surprise({ given }, { table }) {
  const fresh = await table.withoutInitiative();
  if (!fresh.length) return;
  if (!given.surprised && table.asksForSurprise())
    return ask({
      key: "surprised",
      many: true,
      options: fresh.map(({ id, name }) => ({ id, label: name })),
      otherwise: []
    });
  await table.surprise(given.surprised ?? []);
}
/** Everyone is waited for: whoever wants to roll says when. The others are rolled for. */
async function ready({ given }, { table }) {
  const rollers = (await table.rollers()).filter(({ id }) => !(id in given));
  if (rollers.length)
    return ask(
      rollers.map(({ id }) => ({ key: id, kind: "initiative", who: id, options: [{ id: "roll" }], otherwise: "roll" }))
    );
}
async function initiative(scene, { table }) {
  const missing = await table.withoutInitiative();
  if (missing.length) await table.rollInitiative(missing.map(c => c.id));
}
/** The players decide between their characters, and the GM wherever a monster is in it. */
async function ties({ about, given }, { table }) {
  about.settled ??= [];
  const [tied] = (await table.ties()).filter(({ key }) => !about.settled.includes(key));
  if (!tied) return;
  const key = `tie ${tied.key}`;
  if (!(key in given))
    return ask({
      key,
      kind: "tie",
      who: tied.players ? tied.ids[0] : null,
      about: { total: tied.total },
      options: tied.ids.map((id, i) => ({ id, label: tied.names[i] })),
      otherwise: tied.ids[0]
    });
  about.settled.push(tied.key);
  await table.goesFirst(given[key], tied.ids);
  return ties({ about, given }, { table });
}

/* Between two turns */

/**
 * "Immediately after another creature's turn", one at a time. Whoever takes one uses it like anything else, with its
 * own targets and dice, and the turn waits. Passing the turn once more goes on without it.
 */
async function legendary({ about, given }, { table }) {
  const passed = given.request?.type === "pass";
  delete given.request;
  if (passed) return;
  await table.finish(about.who);
  for (const who of about.taken ?? []) await table.finish(who, { whole: true });
  about.offered ??= await table.legendary(about.who);
  if (!about.offered.length) return;
  if (!about.offered.every(({ who }) => who in given))
    return ask(
      about.offered.map(({ who, left, options }) => ({
        key: who,
        kind: "legendary",
        who,
        about: { left },
        options,
        otherwise: NO
      }))
    );
  about.taken ??= [];
  const next = about.offered.find(({ who }) => given[who] !== NO && !about.taken.includes(who));
  if (!next) return;
  about.taken.push(next.who);
  return (await table.takeLegendary(next.who, given[next.who])) ? listen() : legendary({ about, given }, { table });
}

const nameOf = what => about => `${about.round}.${about.who}.${what}`;
/** What the beginning and the end of a turn are called: { round, who } => a name. Each happens once. */
export const startOf = nameOf("start"),
  endOf = nameOf("end");
/** The end of a turn that passed without us, because the GM picked another in the tracker, is caught up on. */
const lateEnd = ({ about }, { table }) => about.prior && table.end(about.prior);

export const FIGHT = {
  fight: [part("turns", turns)],
  opening: [
    part("surprise", surprise),
    part("ready", ready),
    part("initiative", initiative, { changes: true }),
    part("ties", ties),
    part("begin", ({ about }, { table }) => table.begin(about.to), { changes: true }),
    part("Initiative rolled", (scene, { table }) => table.rolled(), { changes: true })
  ],
  ending: [
    part("last action", ({ about }, { table }) => table.finish(about.who)),
    part("end of turn", ({ about }, { table }) => table.end(about), { changes: true, once: endOf }),
    part("Legendary Actions", legendary, { once: nameOf("legendary") }),
    part("over?", async (scene, { table }) => ((await table.over()) ? stop() : undefined)),
    part("pass", ({ about }, { table }) => table.pass(about.to), { changes: true })
  ],
  arriving: [
    part("end of the turn before", lateEnd, {
      changes: true,
      once: ({ prior }) => prior && endOf(prior)
    }),
    part("start of turn", ({ about }, { table }) => table.start(about), { changes: true, once: startOf })
  ]
};
export const newFight = () => ({ kind: "fight" });
