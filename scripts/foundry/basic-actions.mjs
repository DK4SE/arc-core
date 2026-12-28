/** Runs the actions that need no item (content/actions.mjs), and recognises items that stand for one. */
import { book } from "../shared.mjs";
import { check } from "../engine/conditions.mjs";
import { context } from "./candidates.mjs";
import { markUsed } from "./authority.mjs";
import { afford, handOrAsk } from "./legality.mjs";
import { noHandFor } from "./hands.mjs";
import { usesFor } from "./environment.mjs";
import { perform } from "./perform.mjs";
import { weaponFor } from "./strikes.mjs";
import { happen } from "./happen.mjs";
import { dropHeld, holdsOf } from "./grips.mjs";
import { dash, grant, inFight, movementOf } from "./walk.mjs";
import { hide, search, whyNotHide } from "./stunts.mjs";
import { ask } from "./prompts.mjs";
import { filled, htmlOf } from "./traits.mjs";
import { planOf } from "./plans.mjs";
import { blink } from "./blink.mjs";
import { rulesFor } from "./candidates.mjs";
import { namedActions, travel } from "../engine/plans.mjs";
import { strip } from "../engine/reader.mjs";

/**
 * @param {string} id  a key of BASIC_ACTIONS, or one that another module registered
 * @param {object} more  what is different this time about the effect it gives
 */
export async function basicAction(id, token, other = null, more = null) {
  return oneAtATime(`${id}|${token?.actor?.uuid}`, () => takeAction(id, token, other, more));
}
/** A double click on Dash is one Dash: the second one comes before the first is paid for. */
const under = new Set();
async function oneAtATime(key, job) {
  if (under.has(key)) return false;
  under.add(key);
  try {
    return await job();
  } finally {
    under.delete(key);
  }
}
async function takeAction(id, token, other, more) {
  const action = book.actions.get(id);
  if (!action || !token?.actor) return false;
  const actor = token.actor,
    target = other?.actor ?? actor,
    ctx = context({ self: actor, other: other?.actor });
  if (!check(action.rule.if, ctx)) {
    if (action.refuse) ui.notifications.warn(`${other?.name ?? token.name}: ${action.refuse.toLowerCase()}`);
    return false;
  }
  // Said before it costs anything.
  if (action.rule.do.strike && !weaponFor(actor, action.rule.do.strike)) {
    ui.notifications.warn(`${token.name}: its sheet needs a melee weapon or an Unarmed Strike for ${action.label}.`);
    return false;
  }
  if (action.hand && !(await handOrAsk(action.label, noHandFor(actor, action.label)))) return false;
  const pays = action.cost
    ? await afford(actor, action.label, id, { attack: action.cost === "attack", bonus: action.cost === "bonus" })
    : () => {};
  if (!pays) return false;
  const { rule } = action,
    now = more ? { ...rule, do: { ...rule.do, effect: { ...rule.do.effect, ...more } } } : rule,
    c = { identifier: id, name: action.label, rule: now, item: null, actor, ctx, chosen: true };
  const { status } = await happen("action", { actor, token, title: action.label }, async log => {
    await pays(log);
    await log.step("follow", { id, target }, data => perform(c, { target: data.target, log, activity: null }));
  });
  return status === "done";
}

/**
 * Ready an attack for whoever comes to a place: a bow that covers a doorway. `cell`: { i, j }, and the squares around
 * it count too. opportunity.mjs asks when somebody walks there.
 */
export const readyAt = (token, cell, { activity, mode, name = activity.item.name }) =>
  basicAction("ready", token, null, {
    source: "guard",
    name: `Readied: ${name}`,
    note: "It waits for an enemy at the place it watches. The attack takes its Reaction.",
    guard: { i: cell.i, j: cell.j, scene: token.parent?.id ?? null, activity: activity.uuid, mode: mode ?? null }
  });

/** Dash as an action of its own: from the menu or an action bar. */
export const takeDash = token => oneAtATime(`dash|${token?.actor?.uuid}`, () => dashNow(token));
async function dashNow(token) {
  const { actor } = token;
  if (!inFight(token)) return false;
  const pays = await afford(actor, "Dash", "dash");
  if (!pays) return false;
  await happen("action", { actor, token, title: "Dash" }, async log => {
    await pays(log);
    log.did(await dash(token));
    log.note(`${token.name} takes the Dash action`, "person-running", { mark: [actor, "Dash"] });
  });
  return true;
}

/** Is what the action asks for there right now? */
export const makesSense = ({ rule }, token, other = null) =>
  check(rule.if, context({ self: token.actor, other: other?.actor ?? null }));
/** Actions on oneself that make sense right now. */
export function offered(token) {
  const ctx = context({ self: token.actor });
  return [...book.actions].filter(([, a]) => a.on === "self" && a.offer && check(a.rule.if, ctx));
}

/**
 * Items on a sheet that stand for an action of the game. `instead`: nothing else about the item needs doing.
 * `tells`: the card of the item says it. `stops`: why it cannot be done now, asked before anything is paid.
 */
const BY_NAME = [
  { name: /\bhide\b/i, run: (token, how) => hide(token, how), instead: true, stops: whyNotHide },
  { name: /\bsearch\b/i, run: (token, how) => search(token, how), instead: true },
  { name: /\bdash\b/i, run: token => dash(token), tells: "dash" },
  { name: /\bdisengage\b/i, run: token => markUsed(token.actor, "disengage"), anyType: true, tells: "disengage" }
];
/** Feats with nothing of their own but the name of an action, as other modules leave them on a sheet. */
const STANDS_FOR = {
  dodge: "dodge",
  help: "help",
  ready: "ready",
  grapple: "grapple",
  escape: "break-free",
  "improvised weapon": "improvised"
};
export function standsFor({ type, item }) {
  const id = STANDS_FOR[item?.name?.trim().toLowerCase()];
  return id && type === "utility" && item.type === "feat" && !item.effects?.size && !rulesFor(item).rules.length
    ? id
    : null;
}
/** Movement of its own, on top of the turn's. Walking it is up to whoever plays the monster. */
export const setOff = (token, item, trip) =>
  happen("action", { actor: token.actor, token, title: item.name }, async log => {
    if (trip.kind === "teleport") return void (await blink(token, trip.feet, log));
    if (trip.kind === "leap") {
      // The leap costs 10 feet, whatever its length: the rest comes on top of what is left.
      log.did(await grant(token, trip.feet - trip.cost));
      return void log.note(
        `${token.name} can jump up to ${trip.feet} ft for ${trip.cost} ft of movement`,
        "person-running"
      );
    }
    const { half, mode, safe, then } = trip;
    // The Swoop of a Roc is for one that holds somebody.
    const drops = /^drops (?:that|the) creature\b/i.test(then ?? "");
    if (drops && !holdsOf(token.actor).length) return void log.note(`${token.name} holds nobody`, "hand");
    const feet = Math.floor(movementOf(token, mode).speed / (half ? 2 : 1));
    if (!feet) return void log.note(`${token.name} cannot move that way`, "person-walking");
    log.did(await grant(token, feet, { safe, log }));
    const how = safe ? ", and its next feet provoke no Opportunity Attacks" : "";
    log.note(`${token.name} can move ${feet} ft more now${how}`, "person-walking");
    if (drops) {
      const [id] = await ask(token.actor, {
        title: item.name,
        text: "Move first, then answer.",
        options: [{ id: "drop", label: "Drop what it holds", img: item.img }]
      });
      if (id) await dropHeld(token.actor, log);
    } else if (then) log.note(`Then it ${then}`, "hand-pointer");
  });
/** Where the text of a use takes its owner. For a character only a teleport is certain. */
export function tripOf({ actor, item }) {
  if (!item || !["feat", "spell"].includes(item.type)) return null;
  if (actor?.type === "npc" && item.type === "feat") return travel(strip(filled(item)));
  const [first = ""] = strip(htmlOf(item)).split(/(?<=\.)\s/);
  if (!/\byou (?:magically |can )?teleport up to\b/i.test(first) || rulesFor(item).from === "rule book") return null;
  return travel(first);
}
/** "It takes the Disengage or Hide action": every one of them, or the one that is chosen. */
function fromText(activity) {
  const { actor, item, type } = activity;
  if (type !== "utility") return null;
  const trip = tripOf(activity),
    // Moving and then attacking: ui/multiattack.mjs does the one and then the other.
    more = item?.type === "spell" || !!activity.effects?.length || !!activity.target?.template?.type;
  if (trip && !planOf(item)) return { run: token => setOff(token, item, trip), instead: !more };
  if (actor?.type !== "npc" || item?.type !== "feat") return null;
  const named = namedActions(strip(filled(item)));
  if (!named) return null;
  const of = id => BY_NAME.find(entry => entry.name.test(id));
  const run = async (token, how) => {
    let { ids } = named;
    if (named.choice) {
      const options = ids.map(id => ({ id, label: TITLES[id], img: item.img })),
        text = "Which one does it take?";
      ids = (await ask(actor, { title: `${token.name}: ${item.name}`, text, options })).slice(0, 1);
      if (!ids.length) return void ui.notifications.warn(`${token.name}, ${item.name}: nothing was chosen.`);
    }
    const quick = ids.filter(id => QUICK[id]);
    if (quick.length)
      await happen("action", { actor, token, title: item.name }, async log => {
        for (const id of quick) {
          log.did(await of(id).run(token, how));
          log.note(`${token.name} takes the ${TITLES[id]} action`, QUICK[id], { mark: [actor, TITLES[id]] });
        }
      });
    // These two roll, and write a card of their own.
    for (const id of ids.filter(id => !QUICK[id])) await of(id).run(token, how);
  };
  return { run, instead: true };
}
const TITLES = { dash: "Dash", disengage: "Disengage", hide: "Hide", search: "Search" },
  QUICK = { dash: "person-running", disengage: "person-walking-arrow-right" };
/** The Dash or Disengage of an item, told on its own card. */
export async function takeQuick(token, { run, tells }, log) {
  if (log.did(await run(token)))
    log.note(`${token.name} takes the ${TITLES[tells]} action`, QUICK[tells], { mark: [token.actor, TITLES[tells]] });
}
export function actionOf(activity) {
  const own = usesFor(activity) ?? fromText(activity);
  if (own) return own;
  const text = `${activity.name ?? ""} ${activity.item?.name ?? ""}`;
  return BY_NAME.find(entry => entry.name.test(text) && (entry.anyType || activity.type === "utility")) ?? null;
}
