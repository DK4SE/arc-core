/** Follow-up attacks and damage to creatures nearby: Cleave, Riposte, Flurry of Blows, Sweeping Attack, Hail of Thorns. */
import { ask } from "./prompts.mjs";
import {
  docOf,
  itemNamed,
  tokenOf,
  distance,
  sees,
  evaluate,
  spellDC,
  abilityDC,
  activeEffects,
  effectSource
} from "./facts.mjs";
import { basicAttack, unarmedAttack, weaponAttacks, rangeOf, isEnemy } from "./aim.mjs";
import { formulaFor, totalFor, resolveType, dataFor } from "./formulas.mjs";
import { rollSave } from "./saves.mjs";
import { dealDamage, useAsOwner } from "./perform.mjs";
import { setStatus, giveEffect } from "./effects.mjs";
import { inGrip } from "./grips.mjs";
import { nameOf } from "./log.mjs";

const isDown = actor => (actor?.system.attributes?.hp?.value ?? 1) <= 0;
const around = token => [...(token?.parent?.tokens ?? [])].filter(t => t.actor && !t.hidden);

/** The weapon of this attack if the creature itself made it; otherwise its longest melee weapon. */
export function weaponFor(actor, spec, activity) {
  if (spec.with === "unarmed") return unarmedAttack(actor) ?? basicAttack(actor);
  if (spec.with === "basic") return basicAttack(actor);
  if (spec.with === "enchanted") {
    const mine = e => e.type === "enchantment" && e.system?.origin?.activity === activity?.uuid;
    return weaponAttacks(actor).find(a => [...(a.activity.item.effects ?? [])].some(mine))?.activity ?? null;
  }
  if (spec.with === "other") {
    // The other hand: a different melee weapon that is not two-handed.
    const free = a =>
      a.kind === "attack" && a.activity.item !== activity?.item && !a.activity.item.system.properties?.has?.("two");
    return (
      weaponAttacks(actor)
        .filter(a => a.activity.item.id !== activity?.item?.id)
        .find(free)?.activity ?? null
    );
  }
  if (activity?.type === "attack" && activity.actor?.uuid === actor.uuid) return docOf(activity.uuid) ?? activity;
  const melee = weaponAttacks(actor).filter(a => a.kind === "attack");
  return melee.sort((a, b) => rangeOf(b.activity).near - rangeOf(a.activity).near)[0]?.activity ?? unarmedAttack(actor);
}

/** One creature out of several: the only one, or the one its owner picks. `always` lets the owner say no to a single one. */
export async function choose(actor, tokens, title, always = false) {
  if (!tokens.length || (tokens.length === 1 && !always)) return tokens[0] ?? null;
  const options = tokens.map(t => ({ id: t.id ?? t.uuid, label: t.name, img: t.texture?.src }));
  const [id] = await ask(actor, { title: `${nameOf(actor)}: ${title}`, text: "Choose one creature.", options });
  return tokens.find(t => (t.id ?? t.uuid) === id) ?? null;
}

/**
 * The creatures a rule is about, when they are not the target itself.
 * spec: { who: "ally" | "enemy" | "any", within, around: "target"?, held?, self?, effect?, status?, down?, all?, count?, ask? }
 */
export async function pickTargets(spec, c, target) {
  const me = tokenOf(c.actor),
    centre = spec.around === "target" ? tokenOf(target) : me;
  if (!me || !centre) return spec.self ? [c.actor] : [];
  const side = t => spec.who === "any" || (t.disposition === me.disposition) === (spec.who === "ally");
  const marked = t =>
    !spec.effect ||
    activeEffects(t.actor)
      .map(effectSource)
      .some(x => x.source === spec.effect && x.origin === c.actor.uuid);
  const fits = around(me).filter(
    t =>
      (t !== me || spec.self) &&
      (spec.around !== "target" || t !== centre) &&
      side(t) &&
      (!spec.held || inGrip(c.actor, t.actor)) &&
      marked(t) &&
      (!spec.status || t.actor.statuses?.has(spec.status)) &&
      !t.actor.statuses?.has("dead") &&
      (spec.down || !isDown(t.actor)) &&
      distance(centre, t) <= (spec.within ?? Infinity)
  );
  if (spec.all) {
    // More than it may choose: the nearest ones.
    const count = spec.count ? await totalFor(c, spec.count) : Infinity;
    fits.sort((a, b) => distance(me, a) - distance(me, b));
    return fits.slice(0, Math.max(1, count)).map(t => t.actor);
  }
  const one = await choose(c.actor, fits, c.name, spec.ask);
  return one ? [one.actor] : [];
}

async function targetOf(spec, c, target, reach) {
  const me = tokenOf(c.actor),
    first = tokenOf(target),
    canHit = t => (spec.anyone || isEnemy(me, t)) && !isDown(t.actor) && distance(me, t) <= reach && sees(me, t);
  if (!me) return null;
  if (spec.target !== "near") {
    if (target !== c.actor)
      return first && canHit(first)
        ? first
        : spec.orNear
          ? targetOf({ ...spec, target: "near" }, c, target, reach)
          : null;
    const chosen = [...(game.user.targets ?? [])].map(t => t.document).find(canHit);
    if (chosen) return chosen;
  }
  const close = t => !spec.within || distance(first, t) <= spec.within;
  return choose(
    c.actor,
    around(me).filter(t => t !== first && canHit(t) && close(t)),
    c.name,
    spec.ask
  );
}

/**
 * Attack once more.
 * spec: { target: "near"?, orNear?, within?, ask?, with: "unarmed" | "other" | "basic" | "enchanted"?, times?, noModifier?, add?, replace?,
 *         anyone?: a friend too, toHit?: a formula on the attack roll, unless?: the feature that does without it }
 */
export async function strike(spec, c, { target, log, activity, extra }) {
  // A free extra attack never brings another one. One that costs a Reaction or Bonus Action limits itself.
  if (extra && !c.rule.cost) return;
  const attack = weaponFor(c.actor, spec, activity);
  // Nothing was enchanted: the card says so already.
  if (!attack && spec.with === "enchanted") return;
  if (!attack) return log.note(`${c.name}: ${nameOf(c.actor)} has no attack to make.`, "hand");
  const foe = await targetOf(spec, c, target, rangeOf(attack).near);
  if (!foe) {
    if (!spec.ask) log.note(`${c.name}: no enemy within reach. Make the attack by hand if there is one.`, "hand");
    return;
  }
  // Two-Weapon Fighting gives the other hand its modifier back.
  const bothHands = spec.with === "other" && itemNamed(c.actor, "two-weapon-fighting");
  const times = spec.times ? await totalFor(c, spec.times) : 1,
    toHit = spec.toHit && !itemNamed(c.actor, spec.unless ?? []) ? formulaFor(c, spec.toHit) : null,
    add = spec.add ? { formula: formulaFor(c, spec.add), label: c.name } : null;
  log.note(`${c.name}: ${nameOf(c.actor)} attacks ${foe.name}${times > 1 ? ` ${times} times` : ""}`, "swords");
  for (let i = 0; i < times && !isDown(foe.actor); i++) {
    const request = {
      activity: attack.uuid,
      targets: [foe.actor.uuid],
      extra: true,
      ...(attack.isSpell ? { free: true, scaling: c.ctx.activity?.scaling ?? 0 } : {}),
      noModifier: !!spec.noModifier && !bothHands,
      add,
      toHit: toHit && { formula: toHit, name: c.name },
      replace: spec.replace ?? null
    };
    await useAsOwner(c.actor, request);
  }
}

/** Damage to one more creature near the target. `sameRoll`: only if the attack roll would hit it too. */
export async function splash({ formula, type, within = 5, sameRoll = false }, c, { target, log, activity }) {
  const me = tokenOf(c.actor),
    first = tokenOf(target);
  if (!me || !first) return;
  const total = c.ctx.roll?.total ?? 0,
    reach = sameRoll && activity ? rangeOf(activity).near : Infinity;
  const near = around(first).filter(
    t => t !== first && isEnemy(me, t) && !isDown(t.actor) && distance(first, t) <= within && distance(me, t) <= reach
  );
  const foe = await choose(c.actor, near, c.name);
  if (!foe) return;
  const ac = foe.actor.system.attributes?.ac?.value ?? 10;
  if (sameRoll && total < ac) return log.note(`${c.name}: ${total} does not hit ${foe.name}`, "xmark");
  const about = { data: dataFor(c), from: c.actor, label: c.name };
  await dealDamage(foe.actor, formula, resolveType(type, activity), log, about);
}

/**
 * Everyone near the target: one damage roll, half on a successful save.
 * spec: { ability?, formula?, type?, within?, none?, around: "self"?, foes?, others?, status?, effect? }
 *   ability  the save; without one, nobody saves
 *   others   the target itself is left out
 *   notSelf  whoever does it is left out, wherever it stands
 *   seers    only those who can see whoever does it
 *   dc       a number of its own
 *   none     a success means no damage
 *   effect   an effect for those who fail, `status` a lasting condition
 */
export async function burst(spec, c, { target, log, activity }) {
  const { ability, formula, type, within = 5, none = false } = spec,
    me = tokenOf(c.actor),
    centre = spec.around === "self" ? me : tokenOf(target);
  if (!centre) return;
  const dc = spec.dc ? spec.dc : spec.dcBest ? abilityDC(c.actor, spec.dcBest) : spellDC(c.actor),
    statuses = [spec.status, spec.effect?.status].flat().filter(Boolean),
    roll = formula ? await evaluate(formulaFor(c, formula), {}) : null;
  const caught = around(centre).filter(
    t =>
      !(spec.notSelf && t === me) &&
      !(spec.seers && !sees(t, me)) &&
      !t.actor.statuses?.has("dead") &&
      (spec.foes ? isEnemy(me, t) : t !== me || centre !== me) &&
      (t === centre ? !spec.others : distance(centre, t) <= within)
  );
  for (const { actor } of caught) {
    const save = ability
      ? await rollSave({ target: actor, ability, dc, source: c.actor, activity, statuses, log })
      : { success: false };
    if (!save) continue;
    if (ability) log.save(actor, ability, dc, save, ` (${c.name})`);
    if (roll && !(save.success && none)) {
      const multiplier = save.success ? 0.5 : 1;
      await dealDamage(actor, String(roll.total), type, log, { from: c.actor, multiplier, label: c.name });
    }
    if (save.success) continue;
    if (spec.effect) await giveEffect(actor, spec.effect, c, log, { dc, ability });
    for (const s of [spec.status].flat().filter(Boolean)) await setStatus(actor, s, log);
  }
}
