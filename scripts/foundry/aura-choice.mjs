/** "A creature can benefit from only one Aura of Protection at a time; the creature chooses which aura." */
import { ID } from "../shared.mjs";
import { amongOf, chosenProtection, differ, protectionsFor } from "./auras.mjs";
import { pickAura } from "./by-hand.mjs";
import { nameOf } from "./log.mjs";
import { ask } from "./prompts.mjs";

/** Is there anything to choose? With the same benefits, or fewer, the better aura counts by itself. */
export const mayChooseAura = actor => differ(protectionsFor(actor));

/** Ask once for the same paladins, or `again` when the creature wants to change its mind. */
export async function chooseAura(actor, { again = false } = {}) {
  const near = protectionsFor(actor);
  if (!differ(near)) return;
  const among = amongOf(near);
  if (!again && actor.flags?.[ID]?.aura?.among === among) return;
  const now = chosenProtection(actor, near),
    options = [now, ...near.filter(p => p !== now)].map(({ uuid, name, bonus, gifts, img }) => ({
      id: uuid,
      label: `${name}: +${bonus} to saves`,
      hint: gifts.join(", "),
      img
    }));
  const [paladin = now.uuid] = await ask(actor, {
    title: `${nameOf(actor)}: Aura of Protection`,
    text: "Two paladins are near, and only one of their auras counts. You can change it later, with a right-click.",
    options,
    one: true
  });
  await pickAura(actor, { paladin, among });
}
