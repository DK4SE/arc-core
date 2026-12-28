/**
 * What only the one who acts knows. Whoever may answer with Counterspell sees that a spell is cast, not which one:
 * the card keeps the name to its caster and the GM until everybody has answered.
 */
import { ID, setting } from "../shared.mjs";
import { applicable } from "../engine/rules.mjs";
import { candidates } from "./candidates.mjs";
import { canPay } from "./choices.mjs";
import { isMagic, tokenOf } from "./facts.mjs";

/** Could an enemy answer this spell while it is being cast? */
function mayBeAnswered(activity) {
  const { actor, item } = activity,
    mine = tokenOf(actor);
  if (!setting("enabled") || !game.combat?.started || !mine?.parent || !isMagic(item)) return false;
  return [...mine.parent.tokens]
    .filter(t => t.actor && t.disposition !== mine.disposition)
    .some(t =>
      applicable(candidates({ self: t.actor, other: actor, activity }), "cast").some(c => c.rule.ask && canPay(c))
    );
}
/** On the card dnd5e is about to write. */
export function veil(activity, config) {
  if (mayBeAnswered(activity)) foundry.utils.setProperty(config, `data.flags.${ID}.veiled`, true);
}
export async function unveil(message) {
  if (message?.flags?.[ID]?.veiled && message.isOwner) await message.update({ [`flags.${ID}.veiled`]: false });
}
/** Is the name of the spell kept from this user? A page that was closed halfway keeps nothing back. */
export const isVeiled = message =>
  !!message.flags?.[ID]?.veiled &&
  message.flags[ID].result?.state !== "interrupted" &&
  !message.isAuthor &&
  !game.user.isGM;
