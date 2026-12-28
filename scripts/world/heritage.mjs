/**
 * This module and its interface had other names while they were being made. What a world or a person kept under the old names is copied
 * to the new ones, once. Nothing old is changed or removed, so the way back stays open.
 */
import { ID } from "../shared.mjs";

/** Old name → new name. */
export const NAMES = { "swift-combat": ID, "swift-combat-bar": "arc-ui" };
/** Where a kind of document keeps others, and of what kind those are. */
const INSIDE = {
  Actor: { items: "Item", effects: "ActiveEffect" },
  Item: { effects: "ActiveEffect" },
  Scene: { tokens: "Token", regions: "Region" },
  Combat: { combatants: "Combatant" }
};
const TOP = ["Actor", "Item", "Scene", "Combat", "ChatMessage", "User"],
  AT_ONCE = 100;

/** What this browser keeps: a person's own settings, and the keys they chose. Before the settings are registered. */
export function inheritHere(storage = globalThis.localStorage) {
  if (!storage) return;
  for (const [old, now] of Object.entries(NAMES)) {
    for (const key of Object.keys(storage).filter(k => k.startsWith(`${old}.`)))
      if (storage.getItem(now + key.slice(old.length)) === null)
        storage.setItem(now + key.slice(old.length), storage.getItem(key));
    const keys = parsed(storage.getItem("core.keybindings")),
      mine = Object.entries(keys ?? {}).filter(([k]) => k.startsWith(`${old}.`));
    if (!mine.length) continue;
    const renamed = Object.fromEntries(mine.map(([k, v]) => [now + k.slice(old.length), v]));
    storage.setItem("core.keybindings", JSON.stringify({ ...renamed, ...keys }));
  }
}
function parsed(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** What the world keeps. On the screen of the active GM. @returns {Promise<number>} how many things were copied */
export async function inherit() {
  if (!game.users.activeGM?.isSelf) return 0;
  const done = game.settings.get(ID, "inherited"),
    due = Object.entries(NAMES).filter(([, now]) => !done.includes(now) && game.modules.get(now)?.active);
  if (!due.length) return 0;
  let count = 0;
  for (const [old, now] of due) count += await settings(old, now);
  for (const type of TOP) {
    const all = [...(game.collections.get(type) ?? [])].map(doc => doc._source);
    count += await carry(type, all, null, due);
  }
  await game.settings.set(ID, "inherited", [...done, ...due.map(([, now]) => now)]);
  if (count) ui.notifications.info("ARC brought over what this world kept under the module's old name.");
  return count;
}
async function settings(old, now) {
  const kept = [...game.settings.storage.get("world")]
    .map(doc => doc._source)
    .filter(s => s.key.startsWith(`${old}.`) && !s.user)
    .map(s => ({ key: s.key.slice(old.length + 1), value: s.value }))
    // The level first: what the others are by themselves depends on it.
    .sort((a, b) => (b.key === "level") - (a.key === "level"));
  let count = 0;
  for (const { key, value } of kept) {
    if (!game.settings.settings.has(`${now}.${key}`)) continue;
    try {
      await game.settings.set(now, key, typeof value === "string" ? JSON.parse(value) : value);
      count++;
    } catch (err) {
      // An option that no longer exists: the setting stays as it comes.
      console.warn(`${ID} | the old setting ${key} was left out`, err);
    }
  }
  return count;
}

/** The flags one document still has under an old name only, under the new one. Null when there are none. */
function flagsFor({ flags }, due) {
  const found = due.filter(([old, now]) => flags?.[old] && !flags[now]);
  return found.length ? Object.fromEntries(found.map(([old, now]) => [now, flags[old]])) : null;
}
/** @param {object[]} sources  the documents as they are saved, all in the same `parent` */
async function carry(type, sources, parent, due) {
  const updates = sources
    .map(source => ({ _id: source._id, flags: flagsFor(source, due) }))
    .filter(change => change.flags);
  const kind = CONFIG[type].documentClass;
  for (let n = 0; n < updates.length; n += AT_ONCE)
    await kind.updateDocuments(updates.slice(n, n + AT_ONCE), { ...(parent ? { parent } : {}), [ID]: { quiet: true } });
  let count = updates.length;
  for (const source of sources) {
    if (type === "Token") count += await ofItsOwn(source, parent, due);
    if (!INSIDE[type]) continue;
    const doc = parent ? parent.getEmbeddedDocument(type, source._id) : game.collections.get(type).get(source._id);
    if (doc) count += await within(type, source, doc, due);
  }
  return count;
}
async function within(type, source, doc, due) {
  let count = 0;
  for (const [field, kind] of Object.entries(INSIDE[type]))
    if (source[field]?.length) count += await carry(kind, source[field], doc, due);
  return count;
}
/** A token that is not linked keeps only its differences from the sheet. What it has from the sheet comes from there. */
async function ofItsOwn({ _id, actorLink, delta }, scene, due) {
  const actor = !actorLink && delta && scene.tokens.get(_id)?.actor;
  if (!actor) return 0;
  const flags = flagsFor(delta, due);
  if (flags) await actor.update({ flags }, { [ID]: { quiet: true } });
  return (flags ? 1 : 0) + (await within("Actor", delta, actor, due));
}
