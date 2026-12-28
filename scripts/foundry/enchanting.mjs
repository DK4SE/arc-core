/**
 * Magic Weapon, Shillelagh, True Strike: dnd5e waits for somebody to drag the weapon onto the card. Here the caster is asked
 * which one, only when there are several, and dnd5e puts the enchantment on it. The card can still be used by hand.
 */
import { act } from "./authority.mjs";
import { identifierOf } from "./facts.mjs";
import { rangeOf } from "./aim.mjs";
import { ask } from "./prompts.mjs";
import { nameOf } from "./log.mjs";

/** What the description says and the item's restrictions do not. */
const ONLY = { shillelagh: ["club", "quarterstaff"] };

/** Making a magic item out of a plain one, or choosing a cantrip once and for all, stays on the card. */
const inAFight = ({ activation, restrictions, enchant }) =>
  !!activation?.type &&
  !enchant?.self &&
  (restrictions?.type === "weapon" || !!restrictions?.categories?.has?.("ammo"));
const fits = (activity, item) =>
  item.system.equipped !== false &&
  item.system.quantity !== 0 &&
  (ONLY[identifierOf(activity.item)]?.includes(item.system.type?.baseItem) ?? true) &&
  activity.canEnchant(item) === true;

/** The weapons it may go on: the user's, and with a touch those of whoever it is aimed at. */
function weaponsFor(activity, targets) {
  const holders = new Set([activity.actor, ...(activity.range?.units === "touch" ? targets : [])]);
  return [...holders].flatMap(actor => [...(actor.items ?? [])].filter(item => fits(activity, item)));
}
/** True Strike has one for ranged weapons and one for the others. Else the one of the spell's level, or picked. */
function profileFor(activity, item, picked) {
  const list = [...(activity.availableEnchantments ?? [])],
    called = p => activity.item.effects.get(p._id)?.name ?? "",
    attack = [...(item.system.activities ?? [])].find(a => a.type === "attack");
  if (list.some(p => /\branged\b/i.test(called(p)))) {
    const ranged = !!attack && !rangeOf(attack).melee;
    return list.find(p => /\branged\b/i.test(called(p)) === ranged)?._id;
  }
  return list.find(p => p._id === picked)?._id ?? list[0]?._id;
}

export async function enchant({ activity, usage, message, log }, targets) {
  if (!inAFight(activity) || typeof activity.canEnchant !== "function") return;
  const { actor, item } = activity,
    weapons = weaponsFor(activity, targets),
    title = item.name;
  if (!weapons.length) return log.note(`${title}: no weapon in hand that it can go on.`, "hand-pointer");
  const options = weapons.map((w, i) => ({
    id: String(i),
    label: w.actor === actor ? w.name : `${w.name} (${nameOf(w.actor)})`,
    img: w.img
  }));
  const [id] = weapons.length === 1 ? ["0"] : await ask(actor, { title, text: "Choose the weapon.", options }),
    weapon = weapons[id];
  if (!weapon) return log.note(`${title}: no weapon chosen. Drop one on the card above.`, "hand-pointer");
  const name = weapon.name,
    made = log.did(
      await act("enchant", {
        uuid: weapon.uuid,
        activity: activity.uuid,
        profile: profileFor(activity, weapon, usage.enchantmentProfile),
        message: message?.uuid
      })
    );
  if (made) log.note(`${name} is enchanted (${title})`, "wand-magic-sparkles");
}
