/** Sets right the numbers in which dnd5e's own monsters differ from the book, while they are brought into the world. */
import { ERRATA } from "../content/errata.mjs";

const FROM = /^Compendium\.dnd5e\./;
const same = (a, b) => a === b || (typeof b === "object" && b && JSON.stringify(a) === JSON.stringify(b));
/** Where a path of the list leads: into the item (^), into an effect of the item by name (@), or into the activity. */
function placeOf(path, { system, effects = [] }, activity) {
  if (path.startsWith("^")) return [system, path.slice(1)];
  if (!path.startsWith("@")) return [activity, path];
  const [name, ...rest] = path.slice(1).split(".");
  return [effects.find(e => e.name === name) ?? {}, rest.join(".")];
}
const pairs = wrong => Object.entries(wrong).map(([path, [, right]]) => [path, right]);
/**
 * What has to change on this monster and its items. A number that is no longer the wrong one stays.
 * @param {{name: string, items: object[], system: object}} source  The actor's own data
 */
export function corrections({ name, items = [], system: own = {} }) {
  const found = [];
  for (const [item, type, wrong] of ERRATA[name] ?? []) {
    if (!item) {
      const isWrong = ([path, [was]]) => same(foundry.utils.getProperty(own, path) ?? null, was);
      if (Object.entries(wrong).every(isWrong)) found.push({ item: name, change: pairs(wrong) });
      continue;
    }
    for (const held of items) {
      if (held.name !== item) continue;
      for (const [id, activity] of Object.entries(held.system.activities ?? {})) {
        const now = path => foundry.utils.getProperty(...placeOf(path, held, activity)) ?? "";
        const isWrong = ([path, [was]]) => was === null || same(now(path), was);
        if (activity.type !== type || !Object.entries(wrong).every(isWrong)) continue;
        found.push({ _id: held._id, item, id, change: pairs(wrong) });
      }
    }
  }
  return found;
}
/** For preCreateActor: the monster is not in the world yet, so nothing that anybody typed is touched. */
export function setRight(actor, data, options = {}) {
  const from = actor._stats?.compendiumSource ?? data?._stats?.compendiumSource ?? "";
  if (actor.type !== "npc" || !(FROM.test(from) || options.fromCompendium)) return [];
  const source = actor.toObject(),
    found = corrections(source);
  for (const { _id, id, change } of found) {
    if (!_id) {
      for (const [path, right] of change) foundry.utils.setProperty(source.system, path, structuredClone(right));
      actor.updateSource({ system: source.system });
      continue;
    }
    const item = source.items.find(i => i._id === _id);
    for (const [path, right] of change)
      foundry.utils.setProperty(...placeOf(path, item, item.system.activities[id]), structuredClone(right));
  }
  if (found.some(f => f._id)) actor.updateSource({ items: source.items });
  return found.map(f => f.item);
}
