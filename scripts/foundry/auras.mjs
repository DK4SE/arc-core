/** Auras: rules that reach whoever is near their holder. And the one Aura of Protection that counts, where two meet. */
import { ID } from "../shared.mjs";
import { CANNOT_ACT, check } from "../engine/conditions.mjs";
import { applicable } from "../engine/rules.mjs";
import { candidates, carriesEffect, context, ready, rulesFor, sources } from "./candidates.mjs";
import { creature, distance, docOf, identifierOf, isMagic, rollData, tokenOf } from "./facts.mjs";
import { apart } from "./planes.mjs";

/** Features on the sheet, and spells the creature is concentrating on. */
function auraSources(actor) {
  const features = [...(actor.items ?? [])]
    .filter(i => i.type !== "spell" && ready(i))
    .map(item => ({ item, identifier: identifierOf(item) }));
  const spells = sources(actor)
    .filter(([, src]) => src.concentration)
    .map(([, src]) => ({ item: docOf(src.item), identifier: src.source }))
    .filter(s => s.item);
  return [...features, ...spells];
}

/* Paladins side by side */

/** The size of an Aura of Protection, and of everything that comes with it. */
const PROTECTION = "@sw.aura";
const withProtection = rule => rule.holder === "aura" && rule.radius === PROTECTION && !rule.foes;
const reachOf = (rule, actor, item) =>
  Number(Roll.safeEval(Roll.replaceFormulaData(String(rule.radius), rollData(actor, item), { missing: "0" })));
/** A bonus that is the same each time, as a number. */
const worthOf = ({ do: { bonus } }, actor, item) =>
  Number(
    bonus && !/d\d/.test(bonus)
      ? Roll.safeEval(Roll.replaceFormulaData(String(bonus), rollData(actor, item), { missing: "0" }))
      : 0
  );
const mainAura = actor => {
  const own = auraSources(actor).find(s => s.identifier === "aura-of-protection"),
    rule = own && rulesFor(own.item, own.identifier).rules.find(withProtection);
  return rule ? { ...own, rule } : null;
};
/** Each Aura of Protection that reaches it, its own too: { uuid, name, img, bonus, gifts }, `gifts` being what comes with it. */
export function protectionsFor(actor) {
  const token = tokenOf(actor);
  if (!token) return [];
  return [...(token.parent?.tokens ?? [])].flatMap(t => {
    const holder = t.actor;
    if (!holder || t.disposition !== token.disposition || apart(holder, actor)) return [];
    if (CANNOT_ACT.some(s => holder.statuses?.has(s))) return [];
    const main = mainAura(holder);
    if (!main || distance(t, token) > reachOf(main.rule, holder, main.item)) return [];
    const gifts = auraSources(holder)
      .filter(s => s.identifier !== main.identifier && rulesFor(s.item, s.identifier).rules.some(withProtection))
      .map(s => s.item.name);
    return [
      { uuid: holder.uuid, name: t.name, img: main.item.img, bonus: worthOf(main.rule, holder, main.item), gifts }
    ];
  });
}
const better = (a, b) => b.bonus - a.bonus || b.gifts.length - a.gifts.length;
/** Does one of them bring something that the best one lacks? */
export function differ(protections) {
  const [best, ...others] = [...protections].sort(better);
  return others.some(p => p.gifts.some(g => !best.gifts.includes(g)));
}
export const amongOf = protections =>
  protections
    .map(p => p.uuid)
    .sort()
    .join();
/** The one that counts: what the creature chose while the same paladins are near, or else the best. */
export function chosenProtection(actor, protections) {
  const { paladin, among } = actor.flags?.[ID]?.aura ?? {};
  return (
    (among === amongOf(protections) && protections.find(p => p.uuid === paladin)) || [...protections].sort(better)[0]
  );
}
/** What dnd5e adds to the saves of a paladin by itself, whether the aura is active or not. */
function onTheSheet(actor) {
  const main = mainAura(actor);
  return main && carriesEffect(main.item) ? worthOf(main.rule, actor, main.item) : 0;
}

/** Aura rules for a moment that reach `actor`: from allies (and itself, unless the system already did it) and from foes. */
export function auras(actor, args, when) {
  const token = tokenOf(actor),
    found = new Map();
  if (!token) return [];
  const facts = context({ self: actor, ...args }),
    anchors = { other: tokenOf(args.other) },
    has = (t, ...statuses) => statuses.some(s => t.actor.statuses?.has(s)),
    near = protectionsFor(actor),
    chosen = near.length ? chosenProtection(actor, near) : null,
    // One Aura of Protection at a time: those of the other paladins do nothing.
    idle = new Set(near.map(p => p.uuid).filter(uuid => uuid !== chosen.uuid)),
    already = when === "save" ? onTheSheet(actor) : 0;
  const reaches = (holder, item, rule) => {
    const friendly = holder.disposition === token.disposition,
      anchor = rule.around ? anchors[rule.around] : token;
    if (!!rule.foes === friendly || !anchor || (holder === token && rule.do.bonus && carriesEffect(item))) return false;
    if (holder === anchor) return true;
    return distance(holder, anchor) <= reachOf(rule, holder.actor, item);
  };
  for (const holder of [...(token.parent?.tokens ?? [])].filter(
    t => t.actor && !has(t, "dead") && !apart(t.actor, actor)
  ))
    for (const { item, identifier } of auraSources(holder.actor))
      for (const rule of rulesFor(item, identifier).rules) {
        if (rule.holder !== "aura" || rule.when !== when) continue;
        if (!rule.steady && has(holder, ...CANNOT_ACT)) continue;
        if (withProtection(rule) && idle.has(holder.actor.uuid)) continue;
        // Two copies of the same aura do not add up: the better one counts. But each stench asks for a save of its own.
        const key = `${rule.do.use ? holder.actor.uuid : ""}|${identifier}|${JSON.stringify(rule.do)}`;
        const worth = worthOf(rule, holder.actor, item);
        if (found.get(key)?.worth >= worth || !reaches(holder, item, rule)) continue;
        const ctx = { ...facts, holder: creature(holder.actor) };
        if (!check(rule.if, ctx)) continue;
        found.set(key, {
          identifier,
          worth,
          name: rule.label ?? item.name,
          img: item.img,
          rule,
          item,
          actor: holder.actor,
          ctx
        });
      }
  if (already) settleOwn(found, actor, already, { facts, chosen });
  return [...found.values()];
}
/** A paladin has the bonus of its own aura on the sheet. Next to a better aura only the difference counts; Incapacitated, none. */
function settleOwn(found, actor, already, { facts, chosen }) {
  if (chosen?.uuid === actor.uuid) return;
  const theirs = [...found].find(([, c]) => c.identifier === "aura-of-protection");
  if (theirs) {
    const [key, c] = theirs;
    return void found.set(key, { ...c, rule: { ...c.rule, do: { bonus: String(c.worth - already) } } });
  }
  const { item, identifier, rule } = mainAura(actor);
  found.set("own", {
    identifier,
    item,
    actor,
    worth: -already,
    name: `${item.name} is inactive`,
    img: item.img,
    rule: { ...rule, do: { bonus: String(-already) } },
    ctx: { ...facts, holder: creature(actor) }
  });
}
/** The rules of a creature and of the auras around it, for moments nobody chooses at. */
export const standing = (actor, args, when, used) => [
  ...applicable(candidates({ self: actor, ...args }), when, used).filter(c => !c.rule.ask),
  ...auras(actor, args, when)
];
/** What keeps a creature from all of these conditions (Aura of Courage, Mindless Rage), or null. `item`: what brings them. */
export function wardedFrom(actor, statuses, item = null) {
  const list = [...(statuses ?? [])];
  if (!list.length) return null;
  const wards = standing(actor, { roll: { statuses: list, magic: isMagic(item) } }, "afflicted").filter(
    c => c.rule.do.immune
  );
  return list.every(s => wards.some(c => [c.rule.do.immune].flat().includes(s))) ? wards[0].name : null;
}
