/** What ties a summoned creature to whoever summoned it: a steed that shares healing, a spirit that waits for orders. */
import { book } from "../shared.mjs";
import { CANNOT_ACT } from "../engine/conditions.mjs";
import { strip } from "../engine/reader.mjs";
import { spentLastTurn } from "./authority.mjs";
import { context } from "./candidates.mjs";
import { distance, docOf, itemNamed, tokenOf } from "./facts.mjs";
import { mend } from "./healing.mjs";
import { nameOf } from "./log.mjs";
import { perform } from "./perform.mjs";

/** What summoned this creature, an item or one of its activities, as dnd5e keeps it. */
const summonOf = actor => docOf(actor?.flags?.dnd5e?.summon?.origin);
const summonerOf = actor => {
  const from = summonOf(actor);
  return from?.actor ?? from?.item?.actor ?? null;
};
/** The players of the summoner play the creature as well. `token`: the data of the token that is about to be made. */
export function obeysItsSummoner({ actor }, profile, token) {
  const { OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS,
    owners = Object.entries(actor?.ownership ?? {}).filter(([user, level]) => user !== "default" && level === OWNER);
  if (token.actorLink || !owners.length) return;
  token.delta = { ...token.delta, ownership: { ...token.delta?.ownership, ...Object.fromEntries(owners) } };
}
/** "If you don't issue any, it takes the Dodge action." An action it took says that there was a command. */
export async function withoutOrders(actor, log) {
  const from = summonOf(actor),
    text = strip((from?.item ?? from)?.system?.description?.value ?? "");
  if (!game.combat?.started || !/\b(?:don.t issue any|issue no commands),[^.]*\bthe Dodge action\b/i.test(text)) return;
  if (spentLastTurn(actor).some(key => /^(?:action|attack|surge)/.test(key))) return;
  if ([...CANNOT_ACT, "dodging"].some(s => actor.statuses?.has(s))) return;
  const { rule } = book.actions.get("dodge");
  log.note(`${nameOf(actor)} was given no command, and takes the Dodge action`, "shield");
  await perform(
    { identifier: "dodge", name: "Dodge", rule, item: null, actor, ctx: context({ self: actor }) },
    { target: actor, log }
  );
}
/** `target` has regained `value` Hit Points from this activity. */
export async function shareHealing(target, value, { item }, log) {
  if (!(value > 0) || item?.type !== "spell" || !(item.system.level >= 1)) return;
  const token = tokenOf(target);
  if (!token) return;
  for (const { actor: steed, ...near } of [...(token.parent?.tokens ?? [])].map(t => ({ actor: t.actor, t }))) {
    if (!steed || steed === target || !itemNamed(steed, "life-bond") || steed.statuses?.has("dead")) continue;
    if (summonerOf(steed) !== target || !(distance(token, near.t) <= 5)) continue;
    await mend(steed, value, { source: target, name: "Life Bond", icon: "horse" }, log);
  }
}
