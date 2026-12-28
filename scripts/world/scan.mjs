/**
 * Looks for what gets in the way of the automation. Pure: it reads plain data and changes nothing.
 * A finding: { id, kind, item?, effect?, name, text }
 */

/** Modules that automated combat before, and left their marks on items. */
export const OLD = ["midi-qol", "midiProperties", "dae", "chris-premades", "ActiveAuras", "itemacro", "effectmacro"];
/** Changes that only those modules understood. */
const DEAD_CHANGE = /^(flags\.(midi-qol|dae|ActiveAuras|chris-premades)|macro\.|StatusEffect|ATL\.)/i;

export const KINDS = {
  traces: { name: "Left by another automation module", fix: "Remove its data" },
  dead: { name: "Effects nothing reads any more", fix: "Remove those changes" },
  lost: { name: "Effects whose cause is gone", fix: "Remove the effect" },
  mechanics: { name: "Items without their mechanics", fix: "Add them from the official item" },
  passive: { name: "Items without their passive effect", fix: "Add it from the official item" }
};

export const changesOf = effect => effect.system?.changes ?? effect.changes ?? [];
export const isDead = change => DEAD_CHANGE.test(change.key ?? "");
const activities = item => Object.keys(item.system?.activities ?? {}).length;
const effectsOf = item => item.effects ?? [];

/**
 * @param {object} actor    plain data, as toObject() gives it
 * @param {object} about    old: marks to look for; exists(uuid): does this document still exist;
 *                          official(item): plain data of the official item of the same name, or null
 */
export function scan(actor, { old = OLD, exists = () => true, official = () => null } = {}) {
  const found = [];
  const add = (kind, name, text, where) =>
    found.push({ id: [kind, where.item, where.effect].filter(Boolean).join(":") || kind, kind, name, text, ...where });
  const marks = doc => old.filter(key => doc.flags?.[key] !== undefined);
  const about = (doc, where) => {
    if (marks(doc).length) add("traces", doc.name, marks(doc).join(", "), where);
  };
  const effect = (e, where) => {
    about(e, { ...where, effect: e._id });
    const dead = changesOf(e).filter(isDead);
    if (old.length && dead.length) add("dead", e.name, dead.map(c => c.key).join(", "), { ...where, effect: e._id });
  };

  about(actor, {});
  for (const e of actor.effects ?? []) {
    effect(e, {});
    const cause = [e.flags?.dnd5e?.dependentOn, e.flags?.["arc-core"]?.effect?.origin].find(u => u && !exists(u));
    if (cause) add("lost", e.name, "Its concentration or its caster no longer exists.", { effect: e._id });
  }
  for (const item of actor.items ?? []) {
    if (item.flags?.["arc-core"]?.ignoreCheck) continue;
    about(item, { item: item._id });
    for (const e of effectsOf(item)) effect(e, { item: item._id });
    const theirs = ["feat", "spell"].includes(item.type) ? official(item) : null;
    if (!theirs) continue;
    if (!activities(item) && activities(theirs))
      add("mechanics", item.name, "It has no activities, and the official one does.", { item: item._id });
    else if (!effectsOf(item).length && effectsOf(theirs).some(e => e.transfer && changesOf(e).length))
      add("passive", item.name, "The official one has a passive effect.", { item: item._id });
  }
  return found;
}
