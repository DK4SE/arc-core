/**
 * What just happened to a creature, in a word: a miss, a save, its Initiative, whom it follows. Nothing is drawn here.
 * Every screen that may know it hears the hook "arc-core.word", and an interface shows it as it likes:
 * What a word is made of: foundry/tell.mjs.
 */
import { listen } from "../entrance.mjs";
import { ID } from "../shared.mjs";
import { tokenOf } from "../foundry/facts.mjs";
import { tell as say } from "../foundry/tell.mjs";
import { leaderOf } from "../foundry/follow.mjs";

/** How many lines of each card were told. A card is saved more than once while a long use goes on. */
const told = new Map();
/** The marks of a card that this screen has not told yet. `changed`: what an update brings, else the card itself. */
export function fresh(id, changed) {
  const { lines, state } = changed?.flags?.[ID]?.result ?? {};
  if (state && !["open", "done"].includes(state)) told.delete(id);
  // Without lines it is an undo, or something of dnd5e.
  if (!Array.isArray(lines)) return [];
  const before = told.get(id) ?? 0;
  told.set(id, lines.length);
  return lines.slice(before <= lines.length ? before : 0).flatMap(line => line.mark ?? []);
}
function fromCard(message, changed) {
  const marks = fresh(message.id, changed);
  if (!message.visible || !canvas.ready) return;
  for (const { token, text, ...more } of marks) say(fromUuidSync(token), text, more);
}
/**
 * "Athletics", "Dexterity save": the name of what was rolled from a sheet. Null for anything else. A save against a DC
 * that is known belongs to a use, and its card has said it already.
 */
export function checkName({ type, system = {}, rolls = [] }) {
  const { skills = {}, abilities = {} } = CONFIG.DND5E;
  if (type === "save" && abilities[system.ability] && !Number.isFinite(rolls[0]?.options?.target))
    return `${abilities[system.ability].label} save`;
  if (type !== "check" || system.type === "initiative") return null;
  if (system.tool) return "Tool";
  return (skills[system.skill] ?? abilities[system.ability])?.label ?? "Check";
}
/** What came of a check: only when this screen may know the DC. */
export function verdictOf({ total, options = {} } = {}) {
  const told = game.user.isGM || game.settings.get("dnd5e", "challengeVisibility") === "all";
  return told && Number.isFinite(options.target) ? total >= options.target : null;
}
const edgeOf = ({ options = {} } = {}) => ({ 1: ", Advantage", "-1": ", Disadvantage" })[options.advantageMode] ?? "";
async function fromRoll(message) {
  const name = checkName(message),
    [roll] = message.rolls ?? [],
    total = roll?.total;
  if (!name || !Number.isFinite(total) || !message.isContentVisible) return;
  // With 3D dice, not before they lie still.
  await game.dice3d?.waitFor3DAnimationByMessageID?.(message.id);
  const good = verdictOf(roll),
    came = good === null ? "" : good ? ": success" : ": failure";
  say(canvas.scene?.tokens.get(message.speaker?.token), `${name}${edgeOf(roll)}${came}`, {
    roll: total,
    good,
    kind: message.type === "save" ? "save" : "check"
  });
}
/** How it got there, when that is worth a word: up a wall, over a gap, or in no time at all. */
const WAYS = { climb: "Climbs", jump: "Jumps" };
/** A climb is many short moves: it is said once. */
const lately = new Map();
function fromMove(token, movement) {
  const last = movement?.passed?.waypoints?.at(-1),
    word = WAYS[last?.action];
  if (!word) return;
  const now = Date.now(),
    before = lately.get(token.id) ?? 0;
  lately.set(token.id, now);
  if (now - before > 3000) say(token, word, { kind: "move" });
}
const names = new Map();
function fromToken(token, changes) {
  if (!("follows" in (changes.flags?.[ID] ?? {})) || !token.isOwner) return;
  const leader = leaderOf(token),
    before = names.get(token.id);
  if (leader) say(token, `Following ${leader.name}`, { kind: "move" });
  else say(token, before ? `No longer following ${before}` : "No longer following", { kind: "move" });
  if (leader) names.set(token.id, leader.name);
  else names.delete(token.id);
}
/** What an update is about to change, kept in its options: every screen gets those, and by then the old value is gone. */
const OLD = "arcBefore";
const remember = (doc, options, values) => {
  if (Object.keys(values).length) options[OLD] = { ...options[OLD], [doc.id]: values };
};
const signed = n => `${n > 0 ? "+" : "−"}${Math.abs(n)}`;
/**
 * What was spent or came back: ["−1 Second Wind", "+1 level 3 slot"], each with whether it came back.
 * `before` and `now`: how many are left, by name.
 */
export function supplies(before, now) {
  return Object.entries(before).flatMap(([name, was]) => {
    const change = (now[name] ?? was) - was;
    return change ? [{ text: `${signed(change)} ${name}`, good: change > 0 ? true : null }] : [];
  });
}
const slotName = key => (key === "pact" ? "Pact Magic slot" : `level ${key.replace("spell", "")} slot`),
  slotsOf = (actor, keys) =>
    Object.fromEntries(keys.map(key => [slotName(key), Number(actor.system.spells?.[key]?.value) || 0])),
  slotKeys = changes =>
    Object.entries(changes.system?.spells ?? {}).flatMap(([key, slot]) => (Number.isFinite(slot?.value) ? [key] : []));
/** What a creature has left is for those who may see its sheet. A rest gives everything back: no list of it. */
function tellSupplies(actor, before, now, options) {
  if (!before || options.isRest || !actor?.testUserPermission?.(game.user, "OBSERVER")) return;
  for (const { text, good } of supplies(before, now)) say(tokenOf(actor), text, { good, kind: "supply" });
}
/** Foundry writes that Exhaustion came. How deep it goes is told here. */
function tellExhaustion(actor, before, now) {
  if (Number.isFinite(before) && now > 0 && now !== before && Math.max(before, now) > 1)
    say(tokenOf(actor), `Exhaustion ${now}`, { good: now < before });
}
/** As written on the sheet: dnd5e reads the level from an effect that it makes a moment later. */
const tired = actor => (actor._source ?? actor).system?.attributes?.exhaustion;
function registerSupplies() {
  listen("preUpdateItem", (item, changes, options) => {
    if (item.actor && changes.system?.uses?.spent !== undefined)
      remember(item, options, { [item.name]: Number(item.system.uses?.value) || 0 });
  });
  listen("updateItem", (item, changes, options) =>
    tellSupplies(item.actor, options[OLD]?.[item.id], { [item.name]: Number(item.system.uses?.value) || 0 }, options)
  );
  listen("preUpdateActor", (actor, changes, options) => {
    remember(actor, options, slotsOf(actor, slotKeys(changes)));
    if (changes.system?.attributes?.exhaustion !== undefined) options.arcTired = tired(actor) ?? 0;
  });
  listen("updateActor", (actor, changes, options) => {
    tellSupplies(actor, options[OLD]?.[actor.id], slotsOf(actor, slotKeys(changes)), options);
    tellExhaustion(actor, options.arcTired, tired(actor));
    const inspired = changes.system?.attributes?.inspiration;
    if (typeof inspired === "boolean" && actor.type === "character")
      say(tokenOf(actor), inspired ? "Heroic Inspiration" : "Heroic Inspiration used", {
        good: inspired || null,
        kind: "supply"
      });
  });
}
/** Foundry writes over the token which effects come and go, except those that change nothing on the sheet: Vex, Sap. */
const unsaid = (effect, options) =>
  options.animate !== false && effect.isTemporary && !effect.statuses?.size && !effect.system?.changes?.length;
const comes = (effect, options) =>
  unsaid(effect, options) && effect.parent?.documentName === "Actor" && say(tokenOf(effect.parent), effect.name);
const goes = (effect, options) =>
  unsaid(effect, options) && say(tokenOf(effect.target ?? effect.parent), `Ends: ${effect.name}`);
export function registerWords() {
  registerSupplies();
  listen("createActiveEffect", comes);
  listen("deleteActiveEffect", goes);
  listen("moveToken", fromMove);
  listen("createChatMessage", message => {
    fromCard(message, message);
    return void fromRoll(message);
  });
  listen("updateChatMessage", fromCard);
  listen("updateToken", fromToken);
  listen("updateCombatant", (fighter, { initiative }) => {
    if (Number.isFinite(initiative) && (!fighter.hidden || game.user.isGM))
      say(fighter.token, "Initiative", { roll: Math.floor(initiative), kind: "initiative" });
  });
}
