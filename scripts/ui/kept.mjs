/** What this person marked as a favourite, and which drawer of the menu stays open. Kept on this computer. */
import { ID, ownChoice } from "../shared.mjs";

const now = () => ownChoice("kept") ?? {};
/** "conditions": their ids. "effects": the keys of effect-library.mjs. */
export const keptOf = kind => now()[kind] ?? [];
export function keepOrDrop(kind, id) {
  const list = keptOf(kind),
    next = list.includes(id) ? list.filter(x => x !== id) : [...list, id];
  return game.settings.set(ID, "kept", { ...now(), [kind]: next });
}
export const drawerOpen = () => now().open === true;
export const rememberDrawer = open => game.settings.set(ID, "kept", { ...now(), open });
