/** What a creature does about something with an ability check, or finds out about another. */
import { esc } from "../shared.mjs";
import { act } from "./authority.mjs";
import { docOf, actorOf, evaluate, itemNamed, effectSource, activeEffects, castLevel, isMagic } from "./facts.mjs";
import { skillCheck } from "./checks.mjs";
import { strip } from "../engine/reader.mjs";
import { nameOf } from "./log.mjs";
import { htmlOf } from "./traits.mjs";

export const skillName = id => CONFIG.DND5E.skills[id]?.label ?? id;

/** Out of a grapple with Athletics or Acrobatics, out of webs and vines with Athletics. */
export async function breakFree(actor, statuses, log) {
  const held = activeEffects(actor)
    .filter(e => statuses.some(s => e.statuses?.has(s)))
    .map(effect => {
      const src = effectSource(effect);
      return { effect, dc: src.dc ?? docOf(src.activity)?.save?.dc?.value ?? null };
    });
  const { effect, dc } = held.find(h => h.dc) ?? held[0] ?? {};
  if (!effect) return;
  const total = id => actor.system.skills?.[id]?.total ?? 0,
    skill = effect.statuses.has("grappled") && total("acr") > total("ath") ? "acr" : "ath";
  // A mimic holds on tighter than others.
  const { item, activity } = effectSource(effect),
    holder = docOf(item) ?? docOf(activity)?.item,
    sticks = !!holder && /\bmade to escape this grapple have disadvantage\b/i.test(strip(htmlOf(holder)));
  const rolled = await skillCheck(actor, skill, dc, log, { disadvantage: sticks });
  if (rolled === null) return;
  const how = `${nameOf(actor)}: ${skillName(skill)} ${rolled}`;
  if (!dc) return log.note(`${how}. The DC of ${effect.name} is unknown: the GM decides.`, "triangle-exclamation");
  const free = rolled >= dc;
  if (free) log.did(await act("removeEffect", { uuid: effect.uuid }));
  log.note(`${how} vs DC ${dc}, ${free ? "free" : "still held"} (${effect.name})`, free ? "person-running" : "lock", {
    mark: [actor, free ? "Free" : "Still held", free, rolled]
  });
}

/** A stirge, a cloaker, a darkmantle: off with an action, and with a check when it holds fast. */
export async function pullOff(actor, log) {
  const effect = activeEffects(actor).find(e => effectSource(e).part === "attached");
  if (!effect) return;
  const { dc, origin } = effectSource(effect),
    who = nameOf(actorOf(origin) ?? actor);
  if (dc) {
    const total = await skillCheck(actor, "ath", dc, log);
    if (total === null) return;
    const how = `${nameOf(actor)}: ${skillName("ath")} ${total} vs DC ${dc}`;
    if (total < dc)
      return log.note(`${how}, ${who} still clings to it`, "lock", { mark: [actor, "Still held", false, total] });
    log.note(how, "check", { mark: [actor, "Free", true, total] });
  }
  log.did(await act("removeEffect", { uuid: effect.uuid }));
  log.note(`${who} no longer clings to ${nameOf(actor)}`, "person-running");
}

/** Dispel Magic: spells of the slot's level or lower end; the others need an ability check. */
export async function dispel(target, c, log) {
  const level = Math.max(3, (c.ctx.activity?.level ?? 3) + (c.ctx.activity?.scaling ?? 0)),
    ability = c.actor.system.attributes?.spellcasting,
    // An Abjurer adds its Proficiency Bonus.
    skilled = itemNamed(c.actor, "spell-breaker") ? (c.actor.system.attributes?.prof ?? 0) : 0,
    mod = (c.actor.system.abilities?.[ability]?.mod ?? 0) + skilled;
  const spells = new Map();
  for (const effect of activeEffects(target)) {
    const src = effectSource(effect),
      item = docOf(src.item);
    if (src.concentration || !(src.spell || isMagic(item))) continue;
    const key = `${src.source}|${src.origin}`;
    if (!spells.has(key))
      spells.set(key, { name: src.spell ?? item.name, level: src.level || castLevel(item), effects: [] });
    spells.get(key).effects.push(effect);
  }
  if (!spells.size) log.note(`${nameOf(target)}: no spell effect to end.`, "ban");
  for (const spell of spells.values()) {
    if (spell.level > level) {
      const { total } = await evaluate(`1d20 + ${mod}`, {}),
        ok = total >= 10 + spell.level;
      log.note(`${spell.name}: check ${total} vs DC ${10 + spell.level}`, ok ? "check" : "xmark", {
        mark: [c.actor, spell.name, ok, total]
      });
      if (!ok) continue;
    }
    for (const effect of spell.effects) log.did(await act("removeEffect", { uuid: effect.uuid }));
    log.note(`${spell.name} ends on ${nameOf(target)}`, "circle-xmark", { mark: [target, `Ends: ${spell.name}`] });
  }
}

/** What a creature resists, whispered to whoever plays the one who found out. */
export async function discern(actor, target, title) {
  if (!target || target === actor) return;
  const { dr, di, dv, ci } = target.system.traits ?? {},
    { damageTypes, conditionTypes } = CONFIG.DND5E,
    said = (trait, names) => [...(trait?.value ?? [])].map(id => names[id]?.label ?? id);
  const lines = [
    ["Resistances", said(dr, damageTypes)],
    ["Immunities", [...said(di, damageTypes), ...said(ci, { ...damageTypes, ...conditionTypes })]],
    ["Vulnerabilities", said(dv, damageTypes)]
  ].map(([word, list]) => `<p><strong>${word}:</strong> ${list.join(", ") || "none"}</p>`);
  const readers = game.users.filter(u => u.isGM || actor.testUserPermission(u, "OWNER"));
  await ChatMessage.implementation.create({
    whisper: readers.map(u => u.id),
    content: `<p><strong>${esc(title)}</strong>: ${esc(nameOf(target))}</p>${lines.join("")}`
  });
}
