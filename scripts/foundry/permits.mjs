/** What a player's client may ask of the GM's. The GM's screen decides, whatever the message says. */
import { ID } from "../shared.mjs";
import { docOf, actorOf } from "./facts.mjs";

const NUMBERS = ["value", "temp", "lose", "delta", "left", "feet", "multiplier", "failure", "success"];
/** What Undo may put back. */
const PUT_BACK = ["ActiveEffect", "Item", "Region"];
const isNumber = n => n === undefined || n === null || (typeof n === "number" && Number.isFinite(n));

/** Its own creatures, and those on the scene the player looks at or where the combat is. */
function within(user, uuid) {
  const doc = docOf(uuid);
  // Gone already: nothing can be changed there.
  if (!doc) return true;
  const scenes = [game.scenes?.get(user.viewedScene), game.combat?.scene].filter(Boolean);
  if (doc.documentName === "Scene") return scenes.includes(doc);
  const actor = actorOf(uuid),
    holder = ["Item", "ActiveEffect"].includes(actor?.documentName) ? (actor.actor ?? actor.parent) : actor;
  if (holder?.documentName !== "Actor")
    return ["Wall", "Region"].includes(doc.documentName) && scenes.includes(doc.parent);
  // Without a canvas there is no scene to compare with.
  if (holder.testUserPermission(user, "OWNER") || !scenes.length) return true;
  if (holder.token) return scenes.includes(holder.token.parent);
  return scenes.some(scene => [...scene.tokens].some(t => t.actor === holder));
}

/** @param {string} key  which part of `payload` names the document, from authority.mjs */
export function mayAsk(user, op, payload, key) {
  if (!user || user.isGM) return true;
  if (!payload || !NUMBERS.every(n => op === "inspiration" || op === "mark" || isNumber(payload[n]))) return false;
  if (op === "clearAreas") return Array.isArray(payload.areas);
  if (op === "undo") {
    const message = docOf(payload.message);
    // The journal is kept on the player's own message, so it is not taken on trust either.
    const journal = message?.flags?.[ID]?.result?.journal ?? [];
    return message?.author === user && journal.every(e => mayReverse(user, e));
  }
  if (op === "damage" && !(payload.parts ?? []).every(p => Number.isFinite(Number(p.value)))) return false;
  return within(user, payload[key]);
}
function mayReverse(user, entry) {
  if (entry.op === "restoreAll") return entry.entries.every(e => mayReverse(user, e));
  if (entry.op !== "restore") return within(user, entry.token ?? entry.actor ?? entry.uuid);
  return [entry, ...(entry.also ?? [])].every(
    ({ parent, type = "ActiveEffect" }) => PUT_BACK.includes(type) && within(user, parent)
  );
}
