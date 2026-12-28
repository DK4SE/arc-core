/**
 * A word about a creature, for every screen that may know it: the hook "arc-core.word". Nothing is drawn here.
 *   { token, text, roll, good, kind }   roll: the total, or null. good: for the creature; null: neither
 */
import { ID } from "../shared.mjs";

/** What a word can be about. An interface may show only some of them. */
export const KINDS = [
  "attack",
  "defence",
  "save",
  "check",
  "initiative",
  "reaction",
  "damage",
  "effect",
  "supply",
  "move",
  "refusal"
];
export function tell(token, text, { roll = null, good = null, kind = "effect" } = {}) {
  if (!token?.object?.visible || token.isSecret) return;
  Hooks.callAll(`${ID}.word`, { token, text, roll, good, kind });
}
/** Something that cannot be done, for whoever tried: beside the creature, and why in a sentence. */
export function refuse(token, reason, hint = "") {
  tell(token, reason, { good: false, kind: "refusal" });
  ui.notifications.warn(`${token.name}: ${reason.toLowerCase()}.${hint}`);
}
