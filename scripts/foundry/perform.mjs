/**
 * What a rule's `do` can do to creatures: one short function for each word.
 * To teach the engine a new word: add it to ACTIONS in engine/rules.mjs and a function to WORDS here.
 * Words about rolls (advantage, bonus, addDamage, ac…) are read where the roll is made: attack.mjs, saves.mjs, flow.mjs.
 *
 * c        the rule with its holder: { rule, name, actor, item, effect, src, ctx }
 * scene    { target, log, activity }
 */
import { ID, setting } from "../shared.mjs";
import { isStop } from "../engine/executor.mjs";
import { statusOf } from "../engine/trace.mjs";
import { CUSTOM, executorOf } from "../engine/words.mjs";
import { failed } from "../diagnostics.mjs";
import { check } from "../engine/conditions.mjs";
import { applicable } from "../engine/rules.mjs";
import { act, markUsed, refresh, reactionReady, turnOf } from "./authority.mjs";
import {
  docOf,
  actorOf,
  tokenOf,
  evaluate,
  itemNamed,
  spellDC,
  abilityDC,
  effectSource,
  activeEffects,
  spentSlot,
  creature,
  distance,
  sharersOf,
  bearersOf
} from "./facts.mjs";
import { gather, gatherTogether, pool } from "./choices.mjs";
import { skillCheck } from "./checks.mjs";
import { parts, dataFor, fill, totalFor, formulaFor, resolveType } from "./formulas.mjs";
import { rollSave, bestSave } from "./saves.mjs";
import { nameOf } from "./log.mjs";
import { ask } from "./prompts.mjs";
import { pickForm } from "./forms.mjs";
import { guards, alliesOf, othersOf, candidates } from "./candidates.mjs";
import { inflict, tell } from "./harm.mjs";
import { strike, splash, burst, pickTargets } from "./strikes.mjs";
import { savesOf } from "./traits.mjs";
import { dash, grant, movementOf } from "./walk.mjs";
import { blink } from "./blink.mjs";
import { recoverSlots } from "./recovery.mjs";
import { hurtWhileDown, tooMuch } from "./hazards.mjs";
import { oneMoreAction } from "./economy.mjs";
import { isMetric, readable } from "./units.mjs";
import { BECAUSE, setStatus, endOneStatus, shove, drainMaximum, giveEffect } from "./effects.mjs";
import { heal, shelter } from "./healing.mjs";
import { skillName, breakFree, pullOff, dispel, discern } from "./deeds.mjs";

const receiver = ({ to }, c, { victim, target }) => ({ self: c.actor, victim })[to] ?? target;
/** They run in this order, whatever the order in the rule. */
const WORDS = {
  push: (feet, c, { target, log }) => shove(target, c, feet, log),
  pull: (feet, c, { target, log }) => shove(target, c, -feet, log),
  async status(list, c, { target, log }) {
    for (const s of parts(list)) await setStatus(target, s, log);
  },
  async exhaust(levels, c, { target, log }) {
    const done = log.did(await act("exhaustion", { actor: target.uuid, delta: levels }));
    if (done?.immune) log.missed("IMMUNE", `${nameOf(target)} is immune to Exhaustion`);
    else if (done?.why) log.missed("REFUSED", `${nameOf(target)} should gain Exhaustion. ${BECAUSE.REFUSED}`);
    else if (done) log.note(`${nameOf(target)} gains ${levels} Exhaustion (now ${done.now})`, "bolt");
  },
  /** Whoever has this effect from the holder loses it. Before `effect`: "only one creature at a time". */
  async endMine(source, c, { log }) {
    for (const { actor, effects } of bearersOf(c.actor, source))
      for (const { uuid, name } of effects) {
        log.did(await act("removeEffect", { uuid }));
        log.note(`${name} ends on ${nameOf(actor)}`, "circle-xmark");
      }
  },
  /** `to`: "self", or "victim" for the ally whose attacker is the target. */
  effect(spec, c, { target, victim, activity, log }) {
    // What holds a creature needs a DC to get out of.
    const holds = parts(spec.status).some(s => HOLDS.includes(s)),
      dc = holds ? activity?.save?.dc?.value : undefined;
    return giveEffect(receiver(spec, c, { victim, target }), spec, c, log, { dc });
  },
  async loseConcentration(yes, c, { target, log }) {
    if (!yes || !target?.concentration?.effects?.size) return;
    if (log.did(await act("endConcentration", { actor: target.uuid })))
      log.note(`${nameOf(target)} loses Concentration`, "xmark", { mark: [target, "Concentration lost", false] });
  },
  save: (spec, c, scene) => demandSave(spec, c, scene),
  async damageOther(list, c, { target, log, activity }) {
    if (target)
      for (const p of parts(list)) await hurt(target, c, { ...p, type: resolveType(p.type, activity) }, c.actor, log);
  },
  async damageSelf(list, c, { log }) {
    for (const p of parts(list)) await hurt(c.actor, c, p, actorOf(c.ctx.origin), log);
  },
  /** Hit Points that are lost, not damage: nothing resists or halves it. */
  /** What this many Hit Points or fewer are left of is destroyed: Mace of Smiting. */
  async finish(left, c, { target, log, activity }) {
    const now = target?.system.attributes?.hp?.value ?? 0;
    if (now <= 0 || now > left) return;
    const done = log.did(await act("hp", { actor: target.uuid, value: 0 }));
    log.because(`${c.name}: only ${now} HP were left of ${nameOf(target)}`);
    if (done) await afterDamage(target, c.actor, log, done, { activity, reactions: false });
  },
  loseHp: (formula, c, { log }) => bleed(c.actor, formula, c, log),
  heal: (formula, c, { log }) => heal(c.actor, formula, c, log),
  healOther: (formula, c, { target, log }) => heal(target, formula, c, log),
  tempHp: (formula, c, { log }) => shelter(c.actor, formula, c, log),
  tempHpOther: (formula, c, { target, log }) => shelter(target, formula, c, log),
  cure: (list, c, { target, log }) => endOneStatus(target, list, c, log),
  async cureAll(list, c, { target, log }) {
    for (const status of parts(list)) await endOneStatus(target, status, c, log);
  },
  endStatus: (list, c, { log }) => endOneStatus(c.actor, list, c, log),
  async damageOrigin(yes, c, { log }) {
    const origin = actorOf(c.ctx.origin),
      taken = c.ctx.roll;
    if (origin && taken?.damage)
      await dealDamage(origin, taken.damage, taken.types?.[0] ?? "force", log, { label: c.name });
  },
  async damageHeld(yes, c, { log }) {
    const taken = c.ctx.roll;
    for (const held of sharersOf(c.actor))
      if (taken?.damage) await dealDamage(held, taken.damage, taken.types?.[0] ?? "force", log, { label: "Held" });
  },
  detach: (yes, c, { log }) => pullOff(c.actor, log),
  async lowerMaximum(type, c, { target, log, taken }) {
    await drainMaximum(target, taken?.[type] ?? 0, log);
  },
  /** The poison of a coated blade is gone with the first hit. */
  async endEnchantment(name, c, { log }) {
    for (const e of [...(c.item?.effects ?? [])].filter(e => e.isAppliedEnchantment && e.name === name))
      log.did(await act("removeEffect", { uuid: e.uuid }));
  },
  /** What the rest would have given is held back before it: hazards.mjs, restless. */
  noRest: (yes, c, { log }) => log.note(`${nameOf(c.actor)} gains no benefit from this rest (${c.name})`, "bed"),
  regain: (spec, c, { log }) => regain(spec, c, log),
  mark: async (key, c, { log }) => log.did(await markUsed(c.actor, key)),
  repeatSave: (spec, c, { log }) => repeatSave(spec, c, log),
  async endEffect(yes, c, { log }) {
    if (!c.effect || c.rule.do.repeatSave) return;
    log.did(await act("removeEffect", { uuid: c.effect.uuid }));
    const bearer = c.effect.parent?.documentName === "Actor" ? c.effect.parent : c.actor;
    log.note(`${c.effect.name} ends on ${nameOf(bearer)}`, "circle-xmark");
  },
  async consume(yes, c, { log }) {
    if (c.effect && !c.rule.do.repeatSave && !c.rule.do.endEffect)
      log.did(await act("removeEffect", { uuid: c.effect.uuid }));
  },
  /** An effect that ends unless its bearer does something about it now. */
  async endUnless(way, c, { target, log }) {
    if (!c.effect) return;
    const title = `${nameOf(c.actor)}: ${c.effect.name}`,
      options = [{ id: "keep", label: way, img: c.img }];
    const kept = await ask(c.actor, { title, text: `${c.effect.name} is about to end.`, options });
    if (!kept.length) await WORDS.endEffect(true, c, { target, log });
  },
  /** Dice of a ward that are used up. */
  async useCharge(n, c, { log }) {
    if (c.effect) log.did(await act("charges", { uuid: c.effect.uuid, delta: -n }));
  },
  count: async (key, c, { log }) => log.did(await act("count", { actor: c.actor.uuid, key })),
  async storeDice(formula, c, { log }) {
    const n = await totalFor(c, formula),
      { dice } = await evaluate(`${n}d20`, {}),
      faces = dice[0].results.map(r => r.result);
    log.did(await act("dice", { uuid: c.item.uuid, dice: faces }));
    log.note(`${c.name}: ${faces.join(", ")}`, "dice-d20");
  },
  /** "lower": the best spent slot below the one just used. "same": that very slot. */
  async regainSlot(which, c, { log }) {
    const slot = spentSlot(c.actor, (which === "same") + (c.ctx.activity?.level ?? 0) + (c.ctx.activity?.scaling ?? 0));
    if (!slot) return;
    log.did(await act("slot", { actor: c.actor.uuid, key: slot.key, delta: 1 }));
    log.note(`${nameOf(c.actor)} regains a level ${slot.level} slot (${c.name})`, "battery-full");
  },
  async recoverSlots(formula, c, { log }) {
    await recoverSlots(c.actor, await totalFor(c, formula), c.name, log, {
      img: c.img ?? c.item?.img,
      one: c.rule.do.justOne
    });
  },
  /** An item of a compendium, on the sheet of whoever made it. */
  async conjure({ uuid, quantity = 1 }, c, { log }) {
    const made = await fromUuid(uuid).catch(() => null);
    if (!made) return log.note(`${c.name}: add ${quantity} to the sheet by hand.`, "hand-pointer");
    const { _id, ...data } = made.toObject();
    foundry.utils.mergeObject(data, { system: { quantity }, _stats: { compendiumSource: uuid } });
    if (log.did(await act("conjure", { actor: c.actor.uuid, data })))
      log.note(`${nameOf(c.actor)} now has ${quantity} × ${made.name}`, "box-open");
  },
  /** To the Ethereal Plane or back, with those who come along. */
  async crossPlanes(yes, c, { targets = [], log }) {
    const there = !!c.actor.statuses?.has("ethereal");
    for (const who of new Set([c.actor, ...targets.map(t => t.actor)]))
      if (!there) await setStatus(who, "ethereal", log);
      else if (who.statuses?.has("ethereal")) await endOneStatus(who, "ethereal", c, log);
  },
  /** Another shape: what it can and cannot do in it, until it changes again. */
  async shapeShift(yes, c, { log }) {
    // dnd5e places the other shape as a creature of its own.
    if (c.ctx.activity?.type === "summon")
      return log.note(`${c.name}: put the token of its other shape aside by hand.`, "hand-pointer");
    const picked = await pickForm(c, log);
    if (!picked) return;
    for (const { uuid } of picked.ends) log.did(await act("removeEffect", { uuid }));
    if (picked.spec) await giveEffect(c.actor, picked.spec, c, log);
    else log.note(`${nameOf(c.actor)} is in its true form`, "paw");
  },
  dispel: (yes, c, { target, log }) => dispel(target, c, log),
  discern: async (yes, c, { target }) => !(await discern(c.actor, target, c.name)),
  /** An ability check that has to work first: { skill, dc, do }. */
  async check({ skill, dc, do: outcome }, c, scene) {
    const total = await skillCheck(c.actor, skill, dc, scene.log),
      yes = total >= dc;
    if (total === null) return;
    scene.log.note(`${nameOf(c.actor)}: ${skillName(skill)} ${total} vs DC ${dc}`, yes ? "check" : "xmark", {
      mark: [c.actor, skillName(skill), yes, total, "check"]
    });
    if (yes) await perform({ ...c, rule: { ...c.rule, do: outcome } }, scene);
  },
  escape: (statuses, c, { log }) => breakFree(c.actor, parts(statuses), log),
  async lift(feet, c, { target, log }) {
    const token = tokenOf(target),
      done = token && log.did(await act("lift", { token: token.uuid, feet }));
    if (done?.op === "move")
      return log.note(`${nameOf(target)} rises ${done.feet} ft`, "arrow-up", {
        mark: [target, `Rises ${done.feet} ft`]
      });
    const why = token ? "REFUSED" : "NO_TOKEN";
    log.missed(why, `${nameOf(target)} should rise ${feet} ft. ${BECAUSE[why]} Move it by hand.`);
  },
  async swapInitiative(yes, c, { target, log }) {
    if (log.did(await act("swapInitiative", { actor: c.actor.uuid, other: target.uuid })))
      log.note(`${nameOf(c.actor)} and ${nameOf(target)} swap Initiative (${c.name})`, "right-left");
  },
  async addInitiative(formula, c, { target, log }) {
    const delta = await totalFor(c, formula);
    if (log.did(await act("initiative", { actor: target.uuid, delta })))
      log.note(`${nameOf(target)}: Initiative +${delta} (${c.name})`, "arrow-up");
  },
  /** Something that happens only on some faces of a die: { die, atLeast, do } or { die, equals: "@castLevel", do }. */
  async chance({ die = 20, atLeast, equals, do: outcome }, c, scene) {
    const { total } = await evaluate(`1d${die}`, {}),
      yes = equals ? total === (await totalFor(c, equals)) : total >= atLeast;
    scene.log.note(`${c.name}: ${total} on a d${die}${yes ? "" : ", nothing happens"}`, "dice");
    if (yes) await perform({ ...c, rule: { ...c.rule, do: outcome } }, scene);
  },
  /**
   * What somebody out of their mind does this turn: { die, rows: [{ upTo, text, still?, idle?, attacks? }] }.
   * `still`: Speed 0. `idle`: no action and no Bonus Action. `attacks`: whoever is in reach, at random.
   */
  async behaves({ die, rows }, c, { target, log }) {
    const who = c.effect ? c.actor : target,
      { total } = await evaluate(`1d${die}`, {}),
      { text, still, idle, attacks } = rows.find(row => total <= row.upTo) ?? {};
    if (!who || !text) return;
    const way = /\brandom direction\b/.test(text) ? (await evaluate("1d4", {})).total : 0,
      heading = way ? `: ${["north", "east", "south", "west"][way - 1]}` : "";
    log.note(`${nameOf(who)} rolls ${total} on a d${die}. It ${text}${heading}`, "dice");
    const says = { forbid: `${c.name}: it ${text}.` },
      stops = (cost, own) => ({ when: "beforeUse", holder: "effect", if: { cost: [cost], ...own }, do: says });
    const effect = {
      name: `${c.name}: ${total} on the d${die}`,
      source: "behaviour",
      note: `It ${text}${heading}.`,
      until: "targetStart",
      changes: still ? [{ key: "system.attributes.movement.multiplier", type: "override", value: "0" }] : [],
      rules: idle ? [stops("action"), stops("bonus")] : []
    };
    if (still || idle) await giveEffect(who, effect, c, log);
    if (!attacks) return;
    const me = tokenOf(who),
      near = othersOf(who).filter(
        t => t.actor.system.attributes?.hp?.value > 0 && distance(me, t) <= creature(who).reach
      ),
      pick = near.length ? (await evaluate(`1d${near.length}`, {})).total : 0;
    if (!pick) return log.note(`${nameOf(who)}: nobody within reach, so it does nothing`, "hand");
    await strike({ with: "basic", anyone: true }, { ...c, actor: who }, { target: near[pick - 1].actor, log });
  },
  refresh: async (key, c, { log }) =>
    void log.did(await (key === "action" && setting("economy") ? oneMoreAction(c.actor) : refresh(c.actor, key))),
  async inspire(yes, c, { log }) {
    if (log.did(await act("inspiration", { actor: c.actor.uuid, value: true })))
      log.note(`${nameOf(c.actor)} gains Heroic Inspiration (${c.name})`, "star");
  },
  async inspireOther(yes, c, { target, log }) {
    if (log.did(await act("inspiration", { actor: target.uuid, value: true })))
      log.note(`${nameOf(target)} gains Heroic Inspiration (${c.name})`, "star");
  },
  async dash(yes, c, { log }) {
    const token = tokenOf(c.actor);
    if (token && log.did(await dash(token))) log.note(`${nameOf(c.actor)} takes the Dash action`, "person-running");
  },
  /** Movement on top of the turn's: { half, safe, by }. `by`: the way it moves, "fly" or "swim". `safe`: it provokes no Opportunity Attacks. */
  async stride({ half = false, safe = false, by }, c, { log }) {
    const token = tokenOf(c.actor),
      full = token ? (by ? movementOf(token, by) : movementOf(token)).speed / (half ? 2 : 1) : 0,
      more = isMetric() ? readable(full) : Math.floor(full);
    if (!more) return;
    log.did(await grant(token, more, { safe, log }));
    const how = safe ? ", provoking no Opportunity Attacks" : "";
    log.note(
      `${c.name}: ${nameOf(c.actor)} can move ${more} ${canvas.scene.grid.units} more now${how}`,
      "person-walking"
    );
  },
  teleport: (feet, c, { log }) => blink(tokenOf(c.actor), feet, log, { why: c.name }),
  use: (spec, c, { target, log }) => useItem(spec, c, target, log),
  splash,
  burst,
  strike,
  /** Commander's Strike: the chosen ally attacks with its Reaction, and gets the die. */
  async commandStrike({ add }, c, { target, log }) {
    if (!reactionReady(target)) return log.note(`${nameOf(target)} has no Reaction left.`, "hand");
    log.did(await markUsed(target, "reaction"));
    const spec = { orNear: true, ask: true, add: add && formulaFor(c, add) };
    await strike(spec, { ...c, actor: target }, { target, log });
  },
  /** Dice between braces are rolled: "{1d4 + 1} turns in a row". */
  async note(text, c, { log }) {
    const [, dice] = text.match(/\{(\d*d\d[^}]*)\}/) ?? [],
      said = dice ? text.replace(`{${dice}}`, (await evaluate(dice, {})).total) : text;
    log.note(`${c.name}: ${said}`);
  }
};

/** Carry out a rule. `only` limits it to some words, when the roll already took care of the rest. */
export async function perform(c, scene, only = null) {
  const { pick } = c.rule.do;
  if (pick) {
    // The rule is about other creatures than the one at hand.
    const { pick: _, note, ...rest } = c.rule.do,
      chosen = await pickTargets(pick, c, scene.target);
    if (!chosen.length) scene.log.note(`${c.name}: nobody to choose.`, "crosshairs");
    if (pick.roll) await rollOnce(rest, pick.roll, chosen.length, c);
    for (const target of chosen) await perform({ ...c, rule: { ...c.rule, do: rest } }, { ...scene, target });
    if (note) await WORDS.note(note, c, scene);
    return;
  }
  for (const [word, run] of [...Object.entries(WORDS), ...[...CUSTOM].map(([word, { run }]) => [word, run])]) {
    const value = c.rule.do[word];
    if (value && (!only || only.includes(word))) await carryOut(word, run, value, c, scene);
  }
}
/**
 * One word of a rule. What came of it goes into the trace: done, or why not. An error stops this word and no other.
 * `quiet`: a word about a roll, which leaves nothing on the card when it works.
 */
export async function carryOut(word, run, value, c, scene, { quiet = false } = {}) {
  const { log, target } = scene,
    on = ON_THE_HOLDER.includes(word) ? c.actor : word === "effect" ? receiver(value, c, scene) : target,
    was = { lines: log.lines.length, did: log.journal.length, misses: log.misses.length },
    began = performance.now();
  const tell = (status, more = {}) =>
    log.trace?.add({
      rule: c.identifier,
      name: c.name,
      when: c.rule.when,
      who: nameOf(c.actor),
      word,
      executor: executorOf(word),
      ...(on ? { target: nameOf(on) } : {}),
      status,
      ms: Math.round(performance.now() - began),
      ...more
    });
  try {
    const answer = await run(value, c, scene),
      misses = log.misses.slice(was.misses),
      changes = log.journal.slice(was.did).map(e => e.op);
    for (const { code, detail } of misses) tell(statusOf(code), { reason: code, detail });
    if (changes.length || quiet || answer === true || (!misses.length && log.lines.length > was.lines))
      tell("applied", changes.length ? { changes } : {});
    else if (!misses.length)
      tell("skipped", { reason: target || !NEEDS_TARGET.includes(word) ? "NO_CHANGE" : "NO_TARGET" });
  } catch (err) {
    if (isStop(err)) throw err;
    failed(`in ${c.name}, "${word}"`, err);
    log.note(`${c.name}: an error stopped a part of it ("${word}"). Do it by hand.`, "triangle-exclamation");
    tell("failed", { reason: "ERROR", detail: err.message });
  }
}
/** Words about whoever has the rule, not about the creature at hand. */
const ON_THE_HOLDER = "damageSelf loseHp heal tempHp endStatus detach noRest mark count escape teleport".split(" ");
const NEEDS_TARGET = "push pull status effect save finish damageOther healOther tempHpOther cure cureAll lift".split(
  " "
);
/** One roll for everyone chosen: "same" gives each of them that much, "split" divides it. */
async function rollOnce(act, how, count, c) {
  for (const word of ["healOther", "tempHpOther", "addInitiative"]) {
    if (!act[word] || !count) continue;
    const total = await totalFor(c, act[word]);
    act[word] = String(how === "split" ? Math.floor(total / count) : total);
  }
}

async function bleed(target, formula, c, log) {
  const lost = await totalFor(c, formula),
    now = target?.system.attributes?.hp?.value ?? 0;
  if (lost <= 0 || now <= 0) return;
  const done = log.did(await act("hp", { actor: target.uuid, lose: lost }));
  if (!done) return tellRefused(target, done, log);
  log.note(`${nameOf(target)} loses ${Math.min(lost, now)} HP (${c.name})`, "droplet");
  await afterDamage(target, actorOf(c.ctx.origin), log, done, { reactions: false });
}

/* Saves that belong to a rule */

/** Topple, smites, maneuvers, Grapple: the rule itself asks for a save. */
async function demandSave(spec, c, { target, log, activity }) {
  const left = target?.system.attributes?.hp?.value ?? 0;
  if (!target || (spec.maxHp && (left > spec.maxHp || left <= 0))) return;
  const dc = await saveDC(spec, c),
    ability = bestSave(target, spec.ability);
  const large = spec.advantageFrom && ["lg", "huge", "grg"].includes(target.system.traits?.size);
  const result = await rollSave({
    target,
    ability,
    dc,
    source: c.actor,
    activity,
    statuses: parts(spec.status),
    advantage: large ? 1 : 0,
    log
  });
  if (!result) return;
  log.save(target, ability, dc, result, ` (${c.name})`);
  if (result.success) {
    for (const effect of parts(spec.onSuccess)) await giveEffect(target, effect, c, log);
    return;
  }
  const tooBig = spec.pushUpTo && !check({ otherMaxSize: spec.pushUpTo }, { other: creature(target) });
  if (spec.push && !tooBig) await shove(target, c, spec.push, log);
  let lost = 0;
  for (const p of parts(spec.damage)) {
    const done = await hurt(target, c, { ...p, type: resolveType(p.type, activity) }, c.actor, log);
    lost += Math.max(0, -((done?.value ?? 0) + (done?.temp ?? 0)));
  }
  // Drain Life: part of it comes back.
  if (spec.feeds && lost) await heal(c.actor, String(Math.floor(lost * spec.feeds)), c, log);
  if (spec.until || spec.seconds || spec.source) await giveEffect(target, spec, c, log, { dc, ability });
  else for (const s of parts(spec.status)) await setStatus(target, s, log);
  if (spec.note) log.note(spec.note.replace("{dc}", dc));
}
async function saveDC(spec, c) {
  // That of whoever gave the effect it comes from.
  if (spec.dc === "effect") return c.src?.dc ?? saveOf(c.src)?.save?.dc?.value;
  if (typeof spec.dc === "string") return totalFor(c, spec.dc);
  return spec.dc ?? (spec.dcBest ? abilityDC(c.actor, spec.dcBest) : spellDC(c.actor));
}

const saveOf = src => docOf(src?.activity) ?? docOf(src?.item)?.system?.activities?.find?.(a => a.type === "save");
/** One save for all that the same failure brought: the breath of a gold dragon leaves two effects. log → key → outcome */
const ANSWERED = new WeakMap();
/** The bearer of an effect saves again; it ends on a success. */
export async function repeatSave(spec, c, log) {
  const { effect, actor: bearer } = c;
  if (!effect) return;
  const src = effectSource(effect),
    caster = actorOf(src.origin);
  const activity = saveOf(src);
  const ability = spec.ability ?? src.ability ?? (activity?.save ? savesOf(activity)[0] : undefined);
  const dc = src.dc ?? activity?.save?.dc?.value;
  if (!ability || !dc) {
    const text = `${effect.name}: ${nameOf(bearer)} repeats the save, but its DC is unknown. Roll it by hand.`;
    return log.note(text, "triangle-exclamation");
  }
  if (!ANSWERED.has(log)) ANSWERED.set(log, new Map());
  const answers = ANSWERED.get(log),
    key = [bearer.uuid, src.item, src.origin, ability].join(),
    known = spec.tally || !src.item ? null : answers.get(key);
  if (known && known.effect !== effect.uuid) {
    if (known.success) log.did(await act("removeEffect", { uuid: effect.uuid }));
    return known.success;
  }
  const result = await rollSave({
    target: bearer,
    ability,
    dc,
    source: caster,
    activity,
    statuses: [...effect.statuses],
    advantage: spec.advantage ? 1 : 0,
    log
  });
  if (!result) return;
  answers.set(key, { effect: effect.uuid, success: result.success });
  log.save(bearer, ability, dc, result, ` (${effect.name})`);
  if (spec.tally) return void (await tally(spec.tally, effect, bearer, result.success, log));
  if (result.success) {
    log.did(await act("removeEffect", { uuid: effect.uuid }));
    log.note(`${effect.name} ends`, "circle-xmark");
  } else for (const p of parts(spec.damage)) await hurt(bearer, { ...c, name: effect.name }, p, caster, log);
  return result.success;
}
/** Three successes or three failures, and the like. */
async function tally({ successes, failures, status }, effect, bearer, success, log) {
  const count = { s: 0, f: 0, ...effect.flags?.[ID]?.tally };
  count[success ? "s" : "f"]++;
  if (count.s >= successes) return void log.did(await act("removeEffect", { uuid: effect.uuid }));
  await effect.update({ [`flags.${ID}.tally`]: count });
  if (count.f < failures) return;
  if (status) {
    await effect.update({ statuses: [status] });
    log.note(`${nameOf(bearer)} is ${status}`, "skull");
  }
  await effect.setFlag(ID, "settled", true);
}

/* Uses and items */

async function regain({ item: identifier, upTo, by }, c, log) {
  const item = itemNamed(c.actor, identifier),
    uses = pool(item);
  if (!uses) return;
  const max = Number(item.system.uses?.max) || uses.left,
    goal = by ? uses.left + (await totalFor(c, by)) : (upTo ?? max),
    gained = Math.min(max, goal) - uses.left;
  if (gained <= 0) return;
  log.did(await act("item", { uuid: item.uuid, path: uses.path, delta: -gained }));
  log.note(`${nameOf(c.actor)} regains ${gained} ${item.name} (${c.name})`, "battery-full");
}
async function useItem(spec, c, target, log) {
  const all = [...(c.item?.system.activities ?? [])],
    activity = all.find(a => a.id === spec.id) ?? all[0];
  if (!activity) return;
  const targets = spec.who
    ? reachedBy(spec, c).map(a => a.uuid)
    : spec.target === "other"
      ? target
        ? [target.uuid]
        : []
      : [c.actor.uuid];
  if (!targets.length) return;
  await useAsOwner(c.actor, { activity: activity.uuid, targets });
  log.note(`${nameOf(c.actor)} uses ${c.item.name}`, "hand-sparkles");
  if (spec.spits) for (const uuid of targets) await spitOut(actorOf(uuid), c, log);
}
/** Whoever is still alive in there comes out, Prone. */
async function spitOut(target, c, log) {
  if (!target || (target.system.attributes?.hp?.value ?? 0) <= 0) return;
  for (const effect of activeEffects(target).filter(e => effectSource(e).item === c.item.uuid))
    log.did(await act("removeEffect", { uuid: effect.uuid }));
  log.note(`${nameOf(c.actor)} disgorges ${nameOf(target)}`, "arrow-up");
  await setStatus(target, "prone", log);
}
/** Did it begin in this turn of its holder? */
function fresh({ start }, holder) {
  const now = turnOf(holder);
  return !!start && !!now && start.round === now.round && start.turn === now.turn;
}
/** Who a trait reaches: `who` "all", "foes", or "held", the creatures in its grip or its belly; `around` in feet, `belly`: only the swallowed, `later`: not on the turn it began. */
function reachedBy({ who, around, belly, later }, c) {
  const mine = tokenOf(c.actor),
    inGrip = actor =>
      activeEffects(actor).some(e => {
        const src = effectSource(e),
          own = src.item === c.item?.uuid;
        if (src.origin !== c.actor.uuid || (later && fresh(e, c.actor))) return false;
        // In its belly, not merely in its claws or on the floor where it was spat out.
        return belly ? own && e.statuses?.has("restrained") : own || e.statuses?.has("grappled");
      }),
    // An effect it carries does the same already.
    suffers = actor =>
      activeEffects(actor)
        .map(effectSource)
        .some(src => src.item === c.item?.uuid && src.rules?.some(r => /^otherTurn/.test(r.when) && r.do.damageSelf));
  return othersOf(c.actor)
    .filter(t => !t.actor.statuses?.has("dead"))
    .filter(t => who !== "foes" || t.disposition !== mine.disposition)
    .filter(t => who !== "held" || (inGrip(t.actor) && !suffers(t.actor)))
    .filter(t => !around || distance(mine, t) <= around)
    .map(t => t.actor);
}
/** The use happens on the client of an owner, so slots and effects work as if it were clicked on the sheet. */
export async function useAsOwner(actor, request) {
  if (actor.isOwner) return runUse(request);
  return game.users.activeGM?.query(`${ID}.use`, request, { timeout: 60000 }).catch(() => null);
}
export async function runUse({ activity: uuid, targets, free = false, scaling = 0, ...how }) {
  const activity = docOf(uuid);
  if (!activity?.item?.isOwner) return false;
  const usage = { arc: { targets, reaction: true, ...how }, create: { measuredTemplate: false } };
  // The same spell once more, as Chromatic Orb leaps: nothing is paid again.
  if (free) {
    const slot = `spell${(activity.item.system.level ?? 0) + scaling}`;
    Object.assign(usage, { consume: false, scaling, spell: { slot }, concentration: { begin: false, end: false } });
  }
  const results = await activity.use(usage, { configure: false }, {});
  await results?.arc;
  return !!results;
}

/* Damage and what follows it */

const PHYSICAL = ["bludgeoning", "piercing", "slashing"];
/** "taken" as a damage type: the energy that has just hurt the holder. */
const takenType = c => (c.ctx.roll?.types ?? []).find(t => !PHYSICAL.includes(t)) ?? "force";
/** `unresisted`: "this damage ignores Resistance". */
const hurt = (target, c, { formula, type, unresisted }, from, log) => {
  const kind = type === "taken" ? takenType(c) : type,
    ignore = unresisted ? [kind] : undefined;
  return dealDamage(target, formula, kind, log, { data: dataFor(c), from, label: c.name, ignore });
};

export async function dealDamage(
  target,
  formula,
  type,
  log,
  { data = {}, from, multiplier = 1, label = "", properties, ignore } = {}
) {
  const roll = await evaluate(fill(formula, data), {});
  if (roll.total <= 0) return null;
  const entry = { target, amounts: [{ value: roll.total, type, properties }], multiplier };
  const [struck] = await inflict([entry], { source: from ?? null, name: label, ignore }, log, {
    told: (target, done, taken) => tellDamage(target, done, taken, log, label),
    follow: afterDamage
  });
  return struck?.done ?? null;
}
export function tellDamage(target, done, taken, log, label) {
  tell(target, Math.max(0, -((done?.value ?? 0) + (done?.temp ?? 0))), taken, log, label);
  tellRefused(target, done, log);
}

/** Damage that should have got through and did not: no GM, or another module said no. */
function tellRefused(target, done, log) {
  if (done && !done.why) return;
  const text = `The Hit Points of ${nameOf(target)} did not change. ${BECAUSE.REFUSED} Check them by hand.`;
  log.missed("REFUSED", text);
}

/**
 * Everything that follows damage: dropping to 0 HP, kills, reactions and effects that end.
 * `past`: what of it has happened already, for a use that is finished after a reload.
 */
export async function afterDamage(target, source, log, done, about = {}) {
  const { activity = null, types = [], reactions = true, critical = false, past = [] } = about,
    lost = -((done?.value ?? 0) + (done?.temp ?? 0)),
    over = Math.max(0, (done?.full ?? 0) - Math.max(0, lost));
  const first = step => !past.includes(step) && !!past.push(step);
  if (done?.now === 0 && done.value === 0 && first("down")) await hurtWhileDown(target, over, critical, log);
  if (!done || lost <= 0) return;
  const event = { other: source, activity, roll: { damage: lost, types, critical }, over },
    bySomeoneElse = !!source && source !== target;
  // Marked afterwards: it waits for answers, and until then nothing has changed.
  if (done.now === 0 && done.value < 0 && !past.includes("falls")) {
    if (!(await staysUp(target, event, log))) await drops(target, event, bySomeoneElse, log);
    past.push("falls");
  }
  // Thorns against thorns: each rule answers once in a chain of answers.
  const keyOf = c => `${target.uuid}|${c.identifier}|${JSON.stringify(c.rule.do)}`,
    allow = c => {
      const again = log.answering.has(keyOf(c)) || log.answering.size >= DEEPEST;
      if (again) log.dropped(target)?.(c, "damagedBy", "CHAIN");
      return !again;
    };
  const choose = reactions && bySomeoneElse;
  for (const c of await gather({ self: target, ...event }, "damagedBy", log, { choose, allow })) {
    if (!first(keyOf(c))) continue;
    log.answering.add(keyOf(c));
    try {
      await perform(c, { target: source, log, activity });
    } finally {
      log.answering.delete(keyOf(c));
    }
  }
}
/** How many answers may hang on one another. */
const DEEPEST = 12;
/** Conditions that a creature can fight its way out of. */
const HOLDS = ["grappled", "restrained"];
/** Relentless Endurance, Death Ward, Undead Fortitude; then allies who can help, such as Rage of the Gods. */
async function staysUp(target, event, log) {
  for (const c of await gather({ self: target, ...event }, "dropped", log))
    if (await saved(target, c, event, log)) return true;
  const helpers = alliesOf(target);
  const { turns, close } = gatherTogether(
    helpers.map(self => ({
      when: "allyDropped",
      args: () => ({ self, ...event, other: target }),
      allow: c => guards(self, target, c)
    })),
    log
  );
  try {
    for (const turn of turns) for (const c of await turn()) if (await saved(target, c, event, log)) return true;
  } finally {
    close();
  }
  return false;
}
/** One rule that may keep the target from falling. */
async function saved(target, c, event, log) {
  const { setHp, save, endEffect, note } = c.rule.do;
  if (setHp === undefined) return false;
  if (save) {
    const spent = c.item?.system?.uses?.spent ?? 0,
      dc = Math.floor(await totalFor(c, save.dc, { damage: event.roll.damage, spent }));
    const result = await rollSave({ target, ability: save.ability, dc, source: event.other, log });
    if (result) log.save(target, save.ability, dc, result, ` (${c.name})`);
    if (!result?.success) return false;
  }
  const value = Math.floor(await totalFor(c, setHp));
  log.did(await act("hp", { actor: target.uuid, value }));
  log.note(`${nameOf(target)} stays up with ${value} HP (${c.name})`, "heart-pulse", { mark: [target, c.name, true] });
  if (note) await WORDS.note(note, { ...c, name: nameOf(target) }, { log });
  if (endEffect && c.effect) log.did(await act("removeEffect", { uuid: c.effect.uuid }));
  return true;
}
/** Monsters die at 0 HP, but for those that a rule keeps there; characters fall Unconscious. */
export const diesAtZero = actor =>
  actor.type === "npc" && !applicable(candidates({ self: actor }), "dropped").some(c => c.rule.do.linger);
async function drops(target, event, bySomeoneElse, log) {
  const mortal = diesAtZero(target);
  const who = nameOf(target),
    fell = `${who} drops to 0 HP`;
  let said = false;
  if (setting("markDead")) {
    const status = mortal || tooMuch(target, event.over) ? "dead" : "unconscious";
    const done = log.did(await act("status", { actor: target.uuid, status, active: true, overlay: true }));
    said = done?.op === "status";
    if (said)
      log.note(
        bySomeoneElse ? `${fell} and is ${status}` : `${who} is ${status}`,
        status === "dead" ? "skull" : "bed",
        {
          about: { of: target, fate: status }
        }
      );
  }
  if (!said && bySomeoneElse) log.note(fell, "skull");
  if (mortal)
    for (const c of await gather({ self: target, other: event.other }, "died", log))
      await perform(c, { target: event.other, log });
  if (!bySomeoneElse) return;
  const { other: killer, activity, roll } = event;
  for (const c of await gather(
    { self: killer, other: target, activity, roll, usedItem: activity?.item },
    "kill",
    log
  )) {
    await perform(c, { target, log, activity });
  }
  // Dark One's Blessing: whoever else is near.
  const events = othersOf(target)
    .filter(t => t.actor !== killer)
    .map(({ actor: self }) => ({ when: "dropNearby", args: () => ({ self, other: target, roll }) }));
  for (const turn of gatherTogether(events, log).turns) for (const c of await turn()) await perform(c, { target, log });
}
