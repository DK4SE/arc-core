/** Repairs what scan.mjs found. A copy of each actor is kept in a compendium first, and nothing starts until it is checked. */
import { ID } from "../shared.mjs";
import { docOf, identifierOf } from "../foundry/facts.mjs";
import { OLD, scan, changesOf, isDead } from "./scan.mjs";

const PACK = "arc-core-backups";
/** Where official items come from, the best first. */
const OFFICIAL = [
  p => p.metadata.packageName === "dnd-players-handbook",
  p => p.metadata.packageName === "dnd5e" && /24$/.test(p.metadata.name)
];

/* Looking */

const oldLeft = () => OLD.filter(id => !game.modules.get(id)?.active);
/** Official items by type and identifier, from the index only. */
async function library() {
  const found = new Map();
  for (const wanted of OFFICIAL)
    for (const pack of game.packs.filter(p => p.documentName === "Item" && wanted(p)))
      for (const entry of await pack.getIndex({ fields: ["system.identifier"] })) {
        const key = `${entry.type}:${entry.system?.identifier || identifierOf(entry)}`;
        if (!found.has(key)) found.set(key, entry.uuid);
      }
  return found;
}
const keyOf = item => `${item.type}:${identifierOf(item)}`;
/** 2014 items are other rules: the 2024 mechanics do not belong on them. */
const comparable = item =>
  ["feat", "spell"].includes(item.type) &&
  item.system.source?.rules !== "2014" &&
  (!item.system.activities?.size || !item.effects.size);

function everyActor() {
  const loose = [...(canvas.scene?.tokens ?? [])].filter(t => t.actor && !t.actorLink).map(t => t.actor);
  return [...game.actors, ...loose];
}
/** @returns {Promise<Array<{uuid, name, findings}>>} */
export async function check(actors = everyActor()) {
  const books = await library(),
    loaded = new Map(),
    out = [];
  for (const actor of actors) {
    for (const item of actor.items.filter(comparable)) {
      const key = keyOf(item);
      if (books.has(key) && !loaded.has(key)) loaded.set(key, (await fromUuid(books.get(key)))?.toObject() ?? null);
    }
    const official = data => {
      const item = actor.items.get(data._id);
      return item && comparable(item) ? (loaded.get(keyOf(item)) ?? null) : null;
    };
    const findings = scan(actor.toObject(), { old: oldLeft(), exists: uuid => !!docOf(uuid), official });
    if (findings.length) out.push({ uuid: actor.uuid, name: actor.name, findings });
  }
  return out;
}

/* Keeping a copy */

const packId = `world.${PACK}`;
async function backups() {
  if (game.packs.get(packId)) return game.packs.get(packId);
  const Packs = foundry.documents.collections.CompendiumCollection;
  return Packs.createCompendium({ type: "Actor", label: "ARC backups", name: PACK });
}
const ids = list =>
  [...list]
    .map(d => d._id ?? d.id)
    .sort()
    .join();
async function keep(actor, findings) {
  const pack = await backups(),
    { _id, folder, ...data } = actor.toObject();
  const touched = {
    actor: actor.uuid,
    name: actor.name,
    at: Date.now(),
    items: [...new Set(findings.map(f => f.item).filter(Boolean))],
    effects: [...new Set(findings.filter(f => !f.item && f.effect).map(f => f.effect))]
  };
  data.flags = { ...data.flags, [ID]: { ...data.flags?.[ID], backup: touched } };
  data.name = `${actor.name}, ${new Date().toLocaleString()}`;
  const made = await Actor.implementation.create(data, { pack: pack.collection });
  // Read it back: a copy that is not whole is no copy.
  const copy = made && (await fromUuid(made.uuid));
  if (!copy || ids(copy.items) !== ids(actor.items) || ids(copy.effects) !== ids(actor.effects))
    throw new Error(`The backup of ${actor.name} is not complete. Nothing was changed on it.`);
  return copy;
}

/* Repairing */

/** Foundry's own unsetFlag refuses the flags of a module that is not active. */
function removeMarks(doc) {
  const { ForcedDeletion } = foundry.data.operators,
    marks = oldLeft().filter(key => doc.flags?.[key] !== undefined);
  return doc.update({ flags: Object.fromEntries(marks.map(key => [key, new ForcedDeletion()])) });
}
const REPAIR = {
  traces: doc => removeMarks(doc),
  dead: effect => effect.update({ "system.changes": changesOf(effect.toObject()).filter(c => !isDead(c)) }),
  lost: effect => effect.delete({ [ID]: { quiet: true } }),
  mechanics: async item => {
    const theirs = await officialOf(item);
    if (!theirs) return;
    const { activities, uses } = theirs.system;
    const update = { "system.activities": activities };
    if (uses?.max && !item.system.uses?.max)
      Object.assign(update, { "system.uses.max": uses.max, "system.uses.recovery": uses.recovery });
    // The effects first: the activities refer to them by id.
    await addEffects(item, theirs.effects);
    await item.update(update);
  },
  passive: async item => {
    const theirs = await officialOf(item);
    if (theirs)
      await addEffects(
        item,
        theirs.effects.filter(e => e.transfer)
      );
  }
};
const officialOf = async item => (await fromUuid((await library()).get(keyOf(item))))?.toObject() ?? null;
const addEffects = (item, effects) => {
  const missing = effects.filter(e => !item.effects.has(e._id));
  return missing.length ? item.createEmbeddedDocuments("ActiveEffect", missing, { keepId: true }) : null;
};
const placeOf = (actor, { item, effect }) => {
  const holder = item ? actor.items.get(item) : actor;
  return effect ? holder?.effects.get(effect) : holder;
};
/** @param {Array<{uuid, findings}>} chosen  only what the GM ticked. Returns how many were repaired. */
export async function repair(chosen) {
  let count = 0;
  for (const { uuid, findings } of chosen) {
    const actor = docOf(uuid);
    if (!actor || !findings.length) continue;
    await keep(actor, findings);
    for (const finding of findings) {
      const doc = placeOf(actor, finding);
      if (!doc) continue;
      await REPAIR[finding.kind](doc);
      count++;
    }
  }
  return count;
}
/** This item is meant to be as it is: say no more about it. */
export const ignore = (uuid, item) => docOf(uuid)?.items.get(item)?.setFlag(ID, "ignoreCheck", true);

/* Going back */

export async function copies() {
  const pack = game.packs.get(packId);
  if (!pack) return [];
  const docs = await pack.getDocuments();
  return docs
    .map(doc => ({ uuid: doc.uuid, ...doc.flags?.[ID]?.backup }))
    .filter(b => b.actor)
    .sort((a, b) => b.at - a.at);
}
/** Puts back what the repair touched. Hit Points, spent uses of other items and the rest of the sheet stay as they are. */
export async function restore(uuid) {
  const copy = await fromUuid(uuid),
    { actor: from, items = [], effects = [] } = copy?.flags?.[ID]?.backup ?? {},
    actor = docOf(from);
  if (!actor) throw new Error("That actor no longer exists. Its copy is still in the compendium.");
  await putBack(actor, "Item", copy.items, actor.items, items);
  await putBack(actor, "ActiveEffect", copy.effects, actor.effects, effects);
  const marks = OLD.filter(k => copy.flags?.[k] !== undefined).map(k => [`flags.${k}`, copy.flags[k]]);
  if (marks.length) await actor.update(Object.fromEntries(marks));
  return actor.name;
}
async function putBack(actor, type, saved, now, list) {
  const data = list.map(id => saved.get(id)?.toObject()).filter(Boolean),
    there = data.map(d => d._id).filter(id => now.has(id));
  if (there.length) await actor.deleteEmbeddedDocuments(type, there, { [ID]: { quiet: true } });
  if (data.length) await actor.createEmbeddedDocuments(type, data, { keepId: true });
}
