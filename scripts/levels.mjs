/** How much the module does for this table: Essentials, Assisted or Full. Takes effect at once, no reload. */
import { ID, setting } from "./shared.mjs";
import { FIRST_LEVEL, LEVELED, LEVELS, defaultOf } from "./settings-data.mjs";

const ORDER = Object.keys(LEVELS);
/** The level the GM chose last. Single settings may differ from it. */
export const level = () => (ORDER.includes(setting("level")) ? setting("level") : FIRST_LEVEL);
export const levelAtLeast = name => ORDER.indexOf(level()) >= ORDER.indexOf(name) && ORDER.includes(name);

/** Whoever chose nothing has what the level has: also the players, for what is theirs to decide. */
export function followLevel(id = level()) {
  for (const key of LEVELED) {
    const known = game.settings.settings?.get(`${ID}.${key}`);
    if (known) known.default = defaultOf(key, id);
  }
}
/** What was chosen before gives way: the table's settings, and this GM's own. */
export async function chooseLevel(id) {
  if (!game.user.isGM || !Object.hasOwn(LEVELS, id)) return false;
  await game.settings.set(ID, "level", id);
  followLevel(id);
  for (const key of LEVELED)
    if (game.settings.get(ID, key) !== defaultOf(key, id)) await game.settings.set(ID, key, defaultOf(key, id));
  return true;
}
