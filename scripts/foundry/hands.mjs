/** What is in a creature's hands, and whether one is free for what it wants to do. What is equipped counts as held. */
import { ID, setting } from "../shared.mjs";
import { identifierOf, tokenOf } from "./facts.mjs";
import { holdsOf } from "./grips.mjs";

const HANDS = 2,
  /** Features that make a weapon in hand a Spellcasting Focus. */
  WEAPON_IS_FOCUS = ["pact-of-the-blade", "martial-training"];
const has = (item, property) => !!item.system.properties?.has?.(property),
  knows = (actor, ...ids) => [...(actor.items ?? [])].some(i => ids.includes(identifierOf(i))),
  takesHand = item =>
    item.type === "weapon" && item.system.type?.value !== "natural" && identifierOf(item) !== "unarmed-strike",
  isShield = item => item.type === "equipment" && item.system.type?.value === "shield";

/** Whose hands are counted: characters, everyone or nobody. */
const minds = actor => {
  const who = setting("freeHands");
  return who === "all" || (who === "characters" && actor?.type === "character");
};
/** [{ name, kind, item, focus }]. `kind`: "weapon", "shield", "light" or "creature". */
export function inHands(actor) {
  const worn = [...(actor.items ?? [])].filter(i => i.system.equipped),
    blade = knows(actor, ...WEAPON_IS_FOCUS),
    // A holy symbol can be borne on a shield.
    emblem = worn.some(i => identifierOf(i) === "emblem"),
    light = tokenOf(actor)?.flags?.[ID]?.light;
  return [
    ...(light ? [{ name: actor.items.get(light.item)?.name ?? "a light", kind: "light", focus: false }] : []),
    ...worn
      .filter(takesHand)
      .map(item => ({ name: item.name, kind: "weapon", item, focus: blade || has(item, "foc") })),
    ...worn
      .filter(isShield)
      .map(item => ({ name: item.name, kind: "shield", item, focus: emblem || has(item, "foc") })),
    ...holdsOf(actor)
      .filter(h => h.effect.statuses?.has("grappled"))
      .map(h => ({ name: h.token?.name ?? h.target.name, kind: "creature", focus: false }))
  ];
}
const named = held => `(${held.map(h => h.name).join(", ")})`;

/** Why its hands do not allow this use, or null. */
export function handsAgainst({ actor, item, type }) {
  if (!actor || !item || !minds(actor)) return null;
  if (item.type === "weapon" && type === "attack") return bothHands(actor, item);
  // What a magic item casts needs no components.
  if (item.type !== "spell" || item.flags?.dnd5e?.cachedFor) return null;
  const somatic = has(item, "somatic"),
    material = has(item, "material");
  if (!somatic && !material) return null;
  const held = inHands(actor);
  if (held.length < HANDS || knows(actor, "subtle-spell")) return null;
  // The hand with the focus makes the gestures too, but only for a spell that needs the focus.
  if (material && held.some(h => h.focus)) return null;
  const waved = knows(actor, "war-caster") && held.some(h => ["weapon", "shield"].includes(h.kind));
  if (somatic && !waved) return `No free hand for the Somatic component ${named(held)}.`;
  return material ? `No free hand for the Material component ${named(held)}.` : null;
}
/** Another weapon can be put away as part of the attack; a shield, a torch or a creature cannot. */
function bothHands(actor, weapon) {
  if (!has(weapon, "two")) return null;
  const others = inHands(actor).filter(h => h.kind !== "weapon");
  return others.length ? `${weapon.name} needs both hands ${named(others)}.` : null;
}
/** Why there is no hand to take something in, or null. A new light takes the place of the one that burns. */
export function noHandFor(actor, what, { light = false } = {}) {
  if (!minds(actor)) return null;
  const held = inHands(actor).filter(h => !light || h.kind !== "light");
  return held.length < HANDS ? null : `No free hand for ${what} ${named(held)}.`;
}
