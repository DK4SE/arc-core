/** Conditions, effects and forced movement: how a creature gets them, and what the card says about it. */
import { ID, setting } from "../shared.mjs";
import { lasts } from "../engine/lasts.mjs";
import { act } from "./authority.mjs";
import { actorOf, distance, tokenOf, spellDC, effectSource, activeEffects, castLevel, isMagic } from "./facts.mjs";
import { parts, totalFor } from "./formulas.mjs";
import { nameOf } from "./log.mjs";
import { wardedFrom } from "./auras.mjs";
import { rulesFor } from "./candidates.mjs";

/** Why something has to be done by hand, for the card. */
export const BECAUSE = {
  AUTO_MOVEMENT_DISABLED: "Forced movement is off in the settings.",
  NO_TOKEN: "There is no token for it on this scene.",
  REFUSED: "Foundry or another module did not accept the change."
};

export async function setStatus(target, status, log) {
  const ward = wardedFrom(target, [status]);
  if (ward) return log.missed("PROTECTED", `${nameOf(target)} cannot be ${status} (${ward})`);
  // Undefined when a listener took this over.
  const done = await log.step(
    "effect",
    { kind: "status", target, statuses: [status] },
    async () => log.did(await act("status", { actor: target.uuid, status, active: true })) ?? { why: "REFUSED" }
  );
  if (done?.immune) log.missed("IMMUNE", `${nameOf(target)} is immune to ${status}`);
  else if (done?.why === "ALREADY") log.missed("ALREADY", `${nameOf(target)} is already ${status}`);
  else if (done?.why)
    log.missed("REFUSED", `${nameOf(target)} should be ${status}. ${BECAUSE.REFUSED} Set it by hand.`);
  else if (done) log.note(`${nameOf(target)} is ${status}`, "bolt");
}
export async function endOneStatus(target, list, c, log) {
  const status = parts(list).find(s => target?.statuses?.has(s));
  if (!status) return;
  // The condition may come with an effect that has its own name, such as "Wrathful Smite".
  // Exhaustion has levels, so dnd5e takes one off by itself.
  const bringing = status === "exhaustion" ? [] : activeEffects(target).filter(e => e.statuses?.has(status));
  for (const effect of bringing) log.did(await act("removeEffect", { uuid: effect.uuid }));
  if (!bringing.length) log.did(await act("status", { actor: target.uuid, status, active: false }));
  log.note(`${nameOf(target)} is no longer ${status} (${c.name})`);
}
/** Forced movement: automatic, unless the table turned it off. A Shove someone chose always moves. */
export async function shove(target, c, feet, log) {
  if (!target) return;
  const token = tokenOf(target),
    from = tokenOf(c.actor),
    way = feet < 0 ? "pulled" : "pushed",
    byHand = why =>
      log.missed(why, `${nameOf(target)} should be ${way} ${Math.abs(feet)} ft. ${BECAUSE[why]} Move it by hand.`);
  if (!token || !from) return byHand("NO_TOKEN");
  if (feet < 0 && distance(token, from) <= 5)
    return void log.note(`${nameOf(target)} is next to ${nameOf(c.actor)} already`, "arrows-left-right");
  if (!setting("autoPush") && !c.chosen) return byHand("AUTO_MOVEMENT_DISABLED");
  const done = log.did(await act("push", { token: token.uuid, from: from.uuid, feet })) ?? { why: "REFUSED" };
  if (done.op === "move")
    log.note(`${nameOf(target)} is ${way} ${done.feet} ft`, "arrows-left-right", {
      mark: [target, `${feet < 0 ? "Pulled" : "Pushed"} ${done.feet} ft`]
    });
  else if (done.why === "NO_ROOM") log.missed("NO_ROOM", `${nameOf(target)} is not ${way}: something is in the way.`);
  else byHand("REFUSED");
}

/** How long an effect about to be made lasts, in words. `item`: what caused it. */
function durationText(data, item) {
  const mine = data.flags?.[ID]?.effect ?? {},
    by = actorOf(mine.origin);
  return lasts({
    duration: data.duration,
    source: by ? nameOf(by) : undefined,
    statuses: data.statuses,
    dc: mine.dc,
    repeat: mine.repeat,
    concentration: !!data.flags?.dnd5e?.dependentOn && !mine.along,
    along: mine.along,
    inArea: !!mine.inArea,
    escape: mine.escape,
    name: data.name,
    rules: mine.rules ?? rulesFor(item, mine.source).rules
  });
}
/** Say what a creature got: "Goblin is Grappled, until it escapes (DC 14)". The name of the item alone says nothing. */
export function gained(target, data, item, log) {
  const { name } = data,
    from = item?.name ?? "",
    immune = target.system.traits?.ci?.value,
    statuses = [...(data.statuses ?? [])].filter(s => !immune?.has(s)),
    who = nameOf(target),
    said = statuses.map(statusName).join(" and "),
    time = durationText({ ...data, statuses }, item);
  if (!statuses.length) {
    const text = `${name === from ? `${who} is affected by ${name}` : `${who}: ${name}`}, ${time}`;
    return log.note(text, "wand-magic-sparkles");
  }
  const plain = [from, said, ...statuses.map(statusName)].some(s => s.toLowerCase() === name.toLowerCase());
  log.note(`${who} is ${said}${plain ? "" : ` (${name})`}, ${time}`, "bolt");
}
/** The picture of a condition, as in the token's own list. The picture of the weapon that caused it would say nothing. */
export function statusIcon([id] = [], item = null) {
  if (!id || item?.type === "spell") return null;
  return CONFIG.DND5E.conditionTypes[id]?.img ?? CONFIG.DND5E.statusEffects?.[id]?.img ?? null;
}
export const statusName = id => game.i18n.localize(CONFIG.statusEffects.find?.(e => e.id === id)?.name ?? id);
const durationOf = ({ until, seconds }) =>
  until ? { expiry: until } : seconds ? { value: seconds, units: "seconds" } : {};

/** The rest of the time that another effect still had. */
function timeOf(effect) {
  const { duration, start } = effect.toObject();
  return { duration, ...(start ? { start } : {}) };
}

/** The concentration a spell's effect hangs on, when its caster is the one who gives it. */
const heldBy = c =>
  isMagic(c.item)
    ? activeEffects(c.actor).find(e => {
        const src = effectSource(e);
        // A scroll may be gone from the sheet by now: then only its address is left on the effect.
        return src.concentration && (src.source === c.identifier || e.flags?.dnd5e?.item?.uuid === c.item.uuid);
      })
    : null;
/** A change may be a roll, made once when the effect starts: { roll: "1d8" }. */
const rolledChanges = (changes = [], c, target) =>
  Promise.all(
    changes.map(async change => {
      const value = change.value?.roll ? String(await totalFor(c, change.value.roll)) : change.value;
      return { ...change, value: inUnitsOf(target, change.key, value) };
    })
  );
/** "-10" is 10 feet. On a sheet whose Speeds are in metres it has to be 3. */
function inUnitsOf(target, key, value) {
  const metres = ["m", "meter"].includes(target?.system.attributes?.movement?.units),
    counted = key === "system.attributes.movement.bonus" && Number.isFinite(Number(value));
  return metres && counted ? String(Math.round(Number(value) * 3) / 10) : value;
}
/** A creature with no Hit Point maximum left is dead, whatever brought it there. */
export async function withered(target, log) {
  const { max = 0, tempmax = 0 } = target?.system.attributes?.hp ?? {};
  if (max > 0 && max + (tempmax ?? 0) <= 0 && !target.statuses?.has("dead")) await setStatus(target, "dead", log);
}
export async function drainMaximum(target, value, log) {
  const { max = 0, tempmax = 0 } = target?.system.attributes?.hp ?? {},
    amount = Math.min(value, max + (tempmax ?? 0));
  if (amount <= 0 || target.statuses?.has("dead")) return;
  if (!log.did(await act("maximum", { actor: target.uuid, value: -amount }))) return;
  log.note(`${nameOf(target)}'s Hit Point maximum drops by ${amount}, until a Long Rest`, "heart-crack");
  await withered(target, log);
}
/** Create an effect from a rule's own description. */
export async function giveEffect(target, spec, c, log, { dc, ability } = {}) {
  if (!target) return;
  const statuses = parts(spec.status),
    spared = statuses.filter(s => target.system.traits?.ci?.value?.has(s)),
    called = spec.name ?? (statuses.map(statusName).join(", ") || c.name),
    // The kind of damage it is about, for effects that protect from what has just hurt someone.
    name = called.replace("{type}", (c.ctx.activity?.damageTypes ?? []).join(", "));
  const ward = wardedFrom(target, statuses, c.item);
  if (ward) return log.missed("PROTECTED", `${nameOf(target)} is protected from ${name} (${ward})`);
  const origin = c.effect ? (c.src?.origin ?? c.actor.uuid) : c.actor.uuid,
    saves = spec.save?.ability;
  // `along`: the effect it ends with.
  const held = spec.along ?? (spec.until ? null : heldBy(c));
  const memory = {
    source: spec.source ?? c.identifier,
    origin,
    item: c.item?.uuid ?? null,
    level: c.slot?.level ?? c.src?.level ?? castLevel(c.item, c.scaling ?? c.ctx?.activity?.scaling),
    ...(isMagic(c.item) ? { spell: c.item.name } : {}),
    part: spec.part ?? statuses.join(","),
    repeat: spec.repeat ?? null,
    ...(spec.worse ? { worse: spec.worse } : {}),
    ...(spec.rules ? { rules: spec.rules } : {}),
    ...(spec.stack ? { stack: spec.stack } : {}),
    ...(spec.inArea ? { inArea: true } : {}),
    ...(spec.whileAble ? { whileAble: true } : {}),
    ...(spec.guard ? { guard: spec.guard } : {}),
    ...(spec.along ? { along: spec.along.name } : {}),
    dc: dc ?? (saves ? spellDC(c.actor) : null),
    ability: saves ?? ability ?? null
  };
  // "A number of days equal to your Monk level".
  const seconds = typeof spec.seconds === "string" ? await totalFor(c, spec.seconds) : spec.seconds;
  const data = {
    name,
    statuses,
    img: spec.img ?? statusIcon(statuses, c.item) ?? c.item?.img ?? "icons/svg/aura.svg",
    description: spec.note ?? "",
    origin: c.item?.uuid ?? c.actor.uuid,
    transfer: false,
    disabled: false,
    showIcon: 2,
    ...(spec.sameTime && c.effect ? timeOf(c.effect) : { duration: durationOf({ ...spec, seconds }) }),
    system: { changes: await rolledChanges(spec.changes, c, target), origin: { actor: origin } },
    flags: {
      [ID]: { effect: memory, ...(spec.charges ? { charges: await totalFor(c, spec.charges) } : {}) },
      // An effect that lasts as long as the spell goes when Concentration does.
      ...(held ? { dnd5e: { dependentOn: held.uuid } } : {})
    }
  };
  const made = await log.step(
    "effect",
    { kind: "effect", target, source: c.actor, statuses, data },
    async given => log.did(await act("effect", { actor: target.uuid, data: given.data })) ?? { why: "REFUSED" }
  );
  if (!created(made, target, name, log)) return made?.immune ? made : null;
  gained(target, data, c.item, log);
  if (spared.length)
    log.note(`${nameOf(target)} is immune to ${spared.map(statusName).join(", ")}`, "shield", {
      mark: [target, `Immune: ${spared.map(statusName).join(", ")}`, true]
    });
  return made;
}
/** Did the effect really come to be? If not, the card says why. Undefined means that a listener took it over. */
export function created(made, target, name, log) {
  if (made?.immune) log.missed("IMMUNE", `${nameOf(target)} is immune to ${name}`);
  else if (made?.why === "ALREADY") log.missed("ALREADY", `${nameOf(target)} already has ${name}`);
  else if (made?.why) log.missed(made.why, `${nameOf(target)} should get ${name}. ${BECAUSE.REFUSED} Add it by hand.`);
  return made?.op === "effect";
}
