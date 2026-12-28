/** What a person changes on a creature by hand: conditions, cover, Heroic Inspiration, whose aura counts. Not for Undo. */
import { ID } from "../shared.mjs";

/** Every condition there is, by name: [{ id, name, img, on }]. */
export function conditionsOf(actor) {
  return Object.entries(CONFIG.statusEffects ?? {})
    .map(([key, s]) => ({
      id: s.id ?? key,
      name: game.i18n.localize(s.name ?? s.label ?? key),
      img: s.img ?? s.icon,
      hud: s.hud
    }))
    .filter(s => s.img && s.hud !== false)
    .map(({ hud, ...s }) => ({ ...s, on: !!actor.statuses?.has(s.id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
export const COVER = ["coverHalf", "coverThreeQuarters", "coverTotal"];
export const toggleCondition = (actor, id) => actor.toggleStatusEffect(id);
/** One kind of cover at a time. */
export async function toggleCover(actor, id) {
  for (const other of COVER)
    if (other !== id && actor.statuses?.has(other)) await actor.toggleStatusEffect(other, { active: false });
  return actor.toggleStatusEffect(id);
}
/** `aura`: { paladin, among }, the uuid that was chosen and those there were to choose from. */
export const pickAura = (actor, aura) => actor.update({ [`flags.${ID}.aura`]: aura });
export const isInspired = actor => !!actor.system.attributes?.inspiration;
export const inspire = actor => actor.update({ "system.attributes.inspiration": !isInspired(actor) });
