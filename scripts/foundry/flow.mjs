/**
 * One use of an activity, stage by stage: pay → target → cast → roll → react → land → damage → apply → effect → follow → close.
 * The stages, and who may come in at them, are in engine/executor.mjs. Attacks are in attack.mjs.
 */
import { listen } from "../entrance.mjs";
import {
  choosesWhom,
  savesIfUnwilling,
  filled,
  onSaveOf,
  passes,
  saidType,
  savesOf,
  saysWhom,
  spellTime,
  rolledTime,
  turnSaid
} from "./traits.mjs";
import { ID, client, executor, setting, trace } from "../shared.mjs";
import { applicable } from "../engine/rules.mjs";
import { saveMultiplier, reduceParts, spread, shareOut } from "../engine/core-rules.mjs";
import { statusOf } from "../engine/trace.mjs";
import { strip } from "../engine/reader.mjs";
import { act, giveBack, markUsed, payStrikeBack, wasUsed } from "./authority.mjs";
import { spend } from "./legality.mjs";
import { settled } from "./gate.mjs";
import { takeBackCharge } from "./economy.mjs";
import { shareHealing } from "./bonds.mjs";
import { gather, gatherTogether, spendUses } from "./choices.mjs";
import { ask } from "./prompts.mjs";
import {
  inside,
  docOf,
  actorOf,
  tokenOf,
  itemNamed,
  identifierOf,
  spellDC,
  castLevel,
  isMagic,
  distance,
  hasArea,
  reachesAround,
  strayEffect,
  takesHold,
  forItself,
  castFrom,
  breedOf,
  creature,
  evaluate
} from "./facts.mjs";
import { mayNeed, rangeOf } from "./aim.mjs";
import { wardedFrom } from "./auras.mjs";
import { candidates, rulesFor } from "./candidates.mjs";
import { damageParts, parts, totalFor, formulaFor, resolveType } from "./formulas.mjs";
import { rollSave, bestSave, saveBonus } from "./saves.mjs";
import { perform, afterDamage, tellDamage } from "./perform.mjs";
import { giveEffect, setStatus } from "./effects.mjs";
import { mend, wake } from "./healing.mjs";
import { leftFor } from "./judged.mjs";
import { created, gained, statusIcon } from "./effects.mjs";
import { Attack } from "./attack.mjs";
import { Log, nameOf, post } from "./log.mjs";
import { show, lowDice, rerollLow } from "./dice.mjs";
import { inflict } from "./harm.mjs";
import { apart } from "./planes.mjs";
import { coverBetween, coverFromArea, coverEffect, ignoresCover } from "./cover.mjs";
import { fireOver } from "./environment.mjs";
import { holdsOf } from "./grips.mjs";
import {
  doubtDC,
  otherwiseHurt,
  savedHow,
  sleepsInstead,
  endsWithItsHolder,
  textOf,
  unsaid,
  byText,
  plainly,
  saidBetter,
  rally
} from "./demands.mjs";
import { planOf } from "./plans.mjs";
import { raysOf } from "./drawn-rays.mjs";
import { Progress } from "./progress.mjs";
import { castRays } from "./rays.mjs";
import { unveil } from "./veil.mjs";

export const HANDLED = ["attack", "save", "damage", "heal", "utility"];
const HARMLESS = ["heal", "utility"],
  AREA_STAYS = 1500;
/** Do two dice of the roll show the same face? */
const swallowsHeld = item => /\bswallows\b[^.]*\bgrappl/i.test(strip(filled(item)));
const sameFace = roll => {
  const shown = new Set();
  return !!roll.dice?.[0]?.results?.some(die => die.active !== false && shown.size === shown.add(die.result).size);
};
/** Up to half its maximum: Preserve Life. */
const roomTo = (actor, part) => {
  const { value = 0, effectiveMax, max = 0 } = actor.system.attributes?.hp ?? {};
  return Math.max(0, Math.floor((effectiveMax ?? max) * part) - value);
};
const hpOf = actor => actor.system.attributes?.hp?.value;
const byType = amounts => {
  const sums = {};
  for (const { value, type } of amounts) sums[type] = (sums[type] ?? 0) + value;
  return sums;
};
/** What gets through of a part of the damage by itself, after the Resistances of the sheet. */
function takenBy(target, amounts, multiplier, ignore) {
  const options = { multiplier, isDelta: true, ...(ignore.length ? { ignore: { resistance: new Set(ignore) } } : {}) },
    taken = {};
  for (const { value, type, properties = [] } of amounts) {
    const one = target.calculateDamage?.([{ value, type, properties: new Set(properties) }], options);
    taken[type] = (taken[type] ?? 0) + Math.max(0, Math.floor(one?.amount ?? value * multiplier));
  }
  return taken;
}
/**
 * One amount for everybody, instead of that much each.
 *   "half"  healing up to half their maximum; "full": healing up to all of it; "even": the same for each
 */
function divided(how, amounts, targets) {
  if (!how) return null;
  const total = amounts.reduce((n, p) => n + p.value, 0);
  if (how !== "even")
    return shareOut(
      total,
      targets.map(t => roomTo(t, how === "full" ? 1 : 0.5))
    );
  const each = Math.floor(total / targets.length),
    over = total - each * targets.length;
  return targets.map((_, i) => each + (i < over ? 1 : 0));
}

/** "One Humanoid": a rule that looks at what sort of creature the target is. */
const aboutKind = ({ holder, if: when = {} }) => holder === "everyone" && !!(when.selfType ?? when.not?.selfType);

export class Flow {
  constructor(activity, { usage = {}, results = {}, action = null } = {}) {
    /** What the executor carries out. It may have begun before dnd5e took the cost. */
    this.action = action ?? executor.start("use");
    // dnd5e hands over a scaled copy; it carries the slot level.
    this.activity = activity;
    this.item = activity.item;
    this.actor = activity.actor;
    this.usage = usage;
    this.results = results;
    this.message = results.message?.id ? results.message : null;
    this.scaling = Number(usage.scaling) || 0;
    this.log = new Log();
    /** What each creature took of each type, for "an amount equal to the Necrotic damage taken": uuid → { type: number }. */
    this.taken = new Map();
    /** The Hit Points each creature had before this use hurt it: "if the target has 100 Hit Points or fewer". */
    this.before = new Map();
    /** Choices made while casting: Metamagic, Overchannel. */
    this.meta = [];
    /** Rules that attack again once the damage is dealt: Chromatic Orb. */
    this.leaps = [];
    /** Targets the spell cannot affect. They seem to have saved, so that nobody learns what they are. */
    this.unfit = new Set();
    /** Types of extra damage the attacker chose: identifier → type. */
    this.picked = new Map();
    this.targets = [];
    /** An action of the game that the item stands for: (log) => Promise. */
    this.deed = null;
  }
  get args() {
    return { self: this.actor, activity: this.activity, usedItem: this.item };
  }
  /** What the card remembers, to show the item and to repeat the use. */
  get about() {
    const { activity, item, targets, scaling } = this,
      own = docOf(activity.uuid);
    return {
      title: item.name,
      item: own?.item.uuid ?? item.uuid,
      activity: activity.uuid,
      targets: targets.map(t => t.actor.uuid),
      scaling,
      ...(this.rolledFormula ? { rolledFormula: true } : {})
    };
  }
  /** Values for the formulas of this use: levels above the spell's own, and its level. */
  get levels() {
    return { above: this.scaling, spellLevel: this.item.system.level ?? 0 };
  }

  /** Attacks, saves, damage, healing and effects. */
  async run() {
    // Read at once: what the user has selected can change while others are asked.
    this.targets = this.findTargets(this.usage.arc?.targets);
    return this.through(() => this.resolve());
  }
  /** Teleports, summons and the like: dnd5e does the work, `first` helps it. The rules that wait for a use still follow. */
  aside(first) {
    return this.through(async () => {
      await first?.();
      // Maze is a check in dnd5e, but it falls on somebody else.
      const { type, target } = this.activity,
        others = type === "check" && target?.affects?.type === "creature";
      if (others) this.targets = this.findTargets(this.usage.arc?.targets).filter(t => t.actor !== this.actor);
      await this.log.step("follow", {}, async () => {
        for (const other of others ? this.targets.map(t => t.actor) : [this.actor]) await this.follow(other);
      });
      if (others && !this.targets.length) this.log.note(this.whyNobody(), "crosshairs");
    });
  }
  /** Give the work to the executor. The card is written whatever happens, so that Undo has something to take back. */
  async through(work) {
    const { action, activity, item, actor, log } = this,
      { zone, extra, reaction, granted, opportunity, readied, drawn } = this.usage.arc ?? {};
    Object.assign(action, { activity, item, actor, log, use: this });
    log.action = action;
    // What the creature already bore: a rule that ends an effect at the next use does not mean the use that brings it.
    this.bore = new Set([...(actor.effects ?? [])].map(e => e.uuid));
    this.progress = new Progress({ log, actor, message: this.message, about: () => this.about });
    const all = async () => {
      await log.step("pay", {}, async () => {
        if (zone || extra) return;
        // The Reaction that lets it strike now is on its own card, so that Undo gives it back.
        if (opportunity) log.paid(await payStrikeBack(actor));
        if (readied) log.paid(await markUsed(actor, "reaction"));
        try {
          this.paid = await spend(activity, log, { outside: !!(reaction || granted) });
        } finally {
          if (!reaction && !granted) settled(actor);
        }
        // Two-Weapon Fighting gives the other hand its modifier back.
        if (this.paid?.noModifier && !itemNamed(actor, "two-weapon-fighting"))
          this.usage = { ...this.usage, arc: { ...this.usage.arc, noModifier: true } };
      });
      if (drawn) {
        log.note(drawn.text, "dice-d10");
        log.did(await markUsed(actor, drawn.key));
      }
      await work();
      this.leaves();
    };
    await executor.run(action, all, () => this.finish());
    return log;
  }

  /** What the text says and nobody carried out goes under "Why?". The gravest of it is on the card already. */
  leaves() {
    const { item, log } = this;
    for (const text of leftFor(item))
      if (!log.lines.some(l => l.text?.includes(text.slice(0, 60)))) log.because(`For the table: ${text}`);
  }
  async resolve() {
    const { activity, log } = this,
      arc = this.usage.arc ?? {};
    await log.step("target", { targets: this.targets }, ({ targets }) => {
      this.targets = targets.filter(t => t?.actor);
    });
    // The rules said no, and the user went on.
    if (Array.isArray(arc.allowed))
      log.note(`Rule set aside: ${arc.allowed.join(" ")}`, "triangle-exclamation", {
        mark: [this.actor, "Forced", null]
      });
    trace("targets", this.targets.map(t => nameOf(t.actor)).join(", ") || "none");
    if (this.actor.isOwner && isMagic(this.item) && !arc.zone && (await log.step("cast", {}, () => this.lost(arc))))
      return;
    const aimed = this.targets.length;
    // "Choose up to six creatures in a 30-foot-radius Sphere": nobody chooses to heal an enemy.
    if (this.sweeps && HARMLESS.includes(activity.type) && choosesWhom(activity))
      this.targets = this.targets.filter(t => !this.isFoe(t.actor));
    this.targets = this.targets.filter(t => this.getsThrough(t.actor));
    if (aimed && !this.targets.length) return;
    if (
      !this.targets.length &&
      (activity.type !== "utility" || this.swallows || this.leavesCorpse || saysWhom(activity))
    )
      return void log.note(this.whyNobody(), "crosshairs");
    await this[BY_TYPE[activity.type]]();
    const [first] = this.targets;
    await log.step("follow", {}, async () => {
      for (const c of this.leaps)
        await perform(c, { target: first.actor, log, activity, extra: arc.extra }, ["strike"]);
      await this.follow(first?.actor);
    });
  }
  /** Rules that wait for the use to be over. */
  async follow(other) {
    const { log, activity } = this,
      { extra } = this.usage.arc ?? {};
    for (const c of await gather({ ...this.args, other }, "used", log)) {
      if (c.effect && c.actor === this.actor && !this.bore.has(c.effect.uuid)) continue;
      if (c.rule.do.projectiles || c.rule.do.areaOnly || c.rule.do.noDamage || c.rule.do.rays) continue;
      await perform(c, { target: other ?? this.actor, targets: this.targets, log, activity, extra });
    }
  }
  /** Is the spell lost to a Counterspell? */
  async lost(arc) {
    await this.casting(arc);
    try {
      return !this.shaped("subtle") && (await this.countered());
    } finally {
      await unveil(this.message);
    }
  }
  /** Globe of Invulnerability, Antimagic Field: some things never reach a creature. */
  getsThrough(target) {
    if (apart(this.actor, target)) {
      this.log.note(`${nameOf(target)} is on another plane`, "ghost", { mark: [target, "On another plane", true] });
      return false;
    }
    // The Fear of a Ring of Animal Influence.
    if (/\bbeasts only\b/i.test(castFrom(this.activity)?.name) && creature(target).type !== "beast") {
      this.log.note(`${nameOf(target)} is not affected (only Beasts)`, "shield", {
        mark: [target, "Not affected", true]
      });
      return false;
    }
    const about = { self: target, other: this.actor, activity: this.activity };
    const c = applicable(candidates(about), "reached").find(c => c.rule.do.turnToMiss);
    if (c && aboutKind(c.rule) && this.hidesKinds) {
      this.unfit.add(target);
      this.log.note(
        `${nameOf(target)} is not a valid target (${c.name}). The players see a successful save.`,
        "eye-slash",
        {
          gm: true
        }
      );
      return true;
    }
    if (c)
      this.log.note(`${nameOf(target)} is not affected (${c.name})`, "shield", {
        mark: [target, "Not affected", true]
      });
    return !c;
  }

  /** "If the spell normally has no effect on a target that succeeds on a save, the invalid target appears to have succeeded." */
  get hidesKinds() {
    const { activity, item } = this;
    return (
      item.type === "spell" &&
      activity.type === "save" &&
      (!activity.damage?.parts?.length || onSaveOf(activity) === "none")
    );
  }
  /** What the caster does to the spell before anything is rolled. */
  async casting({ reaction }) {
    if (reaction || this.item.type !== "spell") return;
    const { level = 0 } = this.item.system,
      roll = { slotLevel: level > 0 ? level + this.scaling : 0, beyond: this.beyond() };
    this.meta = await gather({ ...this.args, roll }, "casting", this.log);
    const scene = { target: this.actor, log: this.log, activity: this.activity };
    for (const c of this.meta) {
      // Quickened Spell: the action it was about to take comes back, and nothing more.
      if (c.rule.do.refresh === "action" && this.paid) await takeBackCharge(this.actor, this.paid, this.log);
      await perform(c, scene, [...(this.paid ? [] : ["refresh"]), "damageSelf", "count", "note"]);
      if (c.rule.do.moreTargets) await this.aimMore(c.rule.do.moreTargets);
    }
  }
  /** Is a target outside the spell's own range? Outside combat nobody measures. */
  beyond() {
    const me = tokenOf(this.actor);
    if (!game.combat?.started || !me || hasArea(this.activity)) return false;
    const { near } = rangeOf(this.activity);
    return this.targets.some(t => t.token !== me && distance(me, t.token) > near);
  }
  /** Twinned Spell and extra beams: let the user aim at more creatures. */
  async aimMore(count) {
    const { aimed, pickMore } = this.usage.arc ?? {},
      more = aimed ? await pickMore?.(this.activity, count) : null;
    if (!more?.length) return void this.log.note(`Choose ${count} more target yourself.`, "crosshairs");
    this.targets.push(...more.map(token => ({ actor: token.actor, token })));
  }
  shaped(word) {
    return this.meta.find(c => c.rule.do[word]);
  }
  isFoe(actor) {
    return tokenOf(actor)?.disposition !== tokenOf(this.actor)?.disposition;
  }

  /* Targets */

  /** Targets: given, inside the placed area, chosen by the user, or oneself. */
  findTargets(given) {
    const a = this.activity,
      affects = a.target?.affects?.type,
      harmless = HARMLESS.includes(a.type),
      mine = tokenOf(this.actor);
    if (given)
      return given
        .map(uuid => actorOf(uuid))
        .filter(Boolean)
        .map(actor => ({ actor, token: tokenOf(actor) }));
    const oneself = [{ actor: this.actor, token: mine }];
    // "The frog swallows a target it is grappling": whoever it holds.
    if (this.swallows) return holdsOf(this.actor).map(({ token, target }) => ({ token, actor: target }));
    if (takesHold(a) || this.leavesCorpse)
      return [...game.user.targets].flatMap(({ document: token }) => ({ token, actor: token.actor }));
    // Boots that say nothing about whom they are for are for whoever wears them, not for the enemy that is targeted.
    if (!affects && !a.range?.units && harmless && !hasArea(a) && this.item.type === "equipment") return oneself;
    const said = saysWhom(a);
    if (said?.held) return holdsOf(this.actor).map(({ token, target }) => ({ token, actor: target }));
    // With targets chosen on the map, a use that asked for nobody is for its owner. Somebody may still be targeted.
    if (!said && client("aimMode") && harmless && !hasArea(a) && !mayNeed(a)) return oneself;
    if (forItself(a) || (!said && a.range?.units === "self" && !a.target?.template?.type && harmless)) return oneself;

    const areas = this.areas;
    const around = !areas.length && mine ? reachesAround(a) || (said?.around ?? 0) : 0;
    this.sweeps = areas.length > 0 || around > 0;
    let tokens = areas.length
      ? this.tokensInside(areas, mine)
      : around
        ? [...(canvas.scene?.tokens ?? [])].filter(
            t => t.actor && t !== mine && !t.hidden && distance(mine, t) <= around
          )
        : [...game.user.targets].map(t => t.document).filter(t => t.actor);
    if (mine && affects === "ally") tokens = tokens.filter(t => t.disposition === mine.disposition);
    if (mine && (affects === "enemy" || said?.foes)) tokens = tokens.filter(t => t.disposition !== mine.disposition);
    if (!tokens.length && harmless && !said && !hasArea(a)) return oneself;
    return tokens.filter(t => harmless || !t.actor.statuses?.has("dead")).map(token => ({ token, actor: token.actor }));
  }
  get areas() {
    return (this.results.templates ?? []).filter(Boolean);
  }
  tokensInside(areas, mine) {
    const tokens = [...(canvas.scene?.tokens ?? [])].filter(
      t => t.actor && !t.hidden && areas.some(area => inside(t, area))
    );
    // An emanation, a cone and a line spare whoever they come from.
    const { type, target } = this.activity,
      starts = ["cone", "line"].includes(target?.template?.type) || areas.some(r => r.attachment?.token),
      spares = ["save", "damage"].includes(type) && starts;
    return spares ? tokens.filter(t => t !== mine) : tokens;
  }
  /** "The frog swallows a target it is grappling." What comes out of its corpse is another use. */
  get swallows() {
    const { type, activation } = this.activity;
    return type === "utility" && activation?.type === "action" && swallowsHeld(this.item);
  }
  /** "It can escape from the corpse, exiting Prone": about whoever was inside, not about the dead monster. */
  get leavesCorpse() {
    const { type, name } = this.activity;
    return type === "utility" && /\bcorpse\b/i.test(name ?? "");
  }
  whyNobody() {
    if (this.leavesCorpse) return "Target the creature that gets out of the corpse.";
    if (this.swallows) return `${nameOf(this.actor)} holds nobody.`;
    if (saysWhom(this.activity)?.held) return `${nameOf(this.actor)} holds nobody.`;
    if (saysWhom(this.activity)?.around) return "No creature is near enough.";
    if (!hasArea(this.activity)) return "No target selected: use the buttons above to roll by hand.";
    return this.areas.length || reachesAround(this.activity)
      ? "No creature is inside the area."
      : "No area was placed.";
  }

  /**
   * Counterspell, offered at once to every enemy that has it.
   * @param {object} [rider]  a spell cast at a hit, such as Divine Smite, in place of the spell of this use
   */
  async countered(rider = null) {
    const mine = tokenOf(this.actor),
      item = rider?.item ?? this.item,
      activity = rider ? { type: "utility", isSpell: true, actor: this.actor, item } : this.activity;
    if (!mine?.parent || !game.combat?.started || !isMagic(item)) return false;
    const enemies = [...mine.parent.tokens].filter(t => t.actor && t.disposition !== mine.disposition);
    const events = enemies.map(token => ({
      when: "cast",
      allow: c => !rider || !!c.rule.do.counter,
      args: () => ({ self: token.actor, other: this.actor, activity })
    }));
    const { turns, close } = gatherTogether(events, this.log);
    try {
      for (const [i, turn] of turns.entries())
        for (const c of await turn()) {
          if (c.rule.do.cancel) return await this.canceledBy(enemies[i], c);
          if (c.rule.do.counter && (await this.counteredBy(enemies[i], rider))) return true;
        }
      return false;
    } finally {
      close();
    }
  }
  /** An Ioun Stone of Absorption: no save, and the slot is lost. One use is already paid. */
  async canceledBy(token, { name, item }) {
    const level = (this.item.system.level ?? 0) + (this.scaling ?? 0);
    if (level > 1) await spendUses(item, level - 1, this.log);
    this.log.note(`${this.item.name} has no effect: ${token.name} uses ${name}. The slot is spent.`, "ban", {
      mark: [this.actor, "No effect", false]
    });
    return true;
  }
  /** The caster makes a Constitution save, or loses the spell. */
  async counteredBy(token, rider = null) {
    const dc = token.actor.system.attributes?.spell?.dc ?? 10;
    const save = await rollSave({ target: this.actor, ability: "con", dc, source: token.actor, log: this.log });
    this.log.note(`${token.name} casts Counterspell: CON save ${save?.total ?? "?"} vs DC ${dc}`, "ban", {
      mark: [token.actor, "Counterspell", true, null, "reaction"]
    });
    if (!save || save.success) return false;
    if (rider) {
      this.log.note(`${rider.name} is countered.${rider.slot ? " The slot is not spent." : ""}`, "ban", {
        mark: [this.actor, "Countered", false]
      });
      const { uuid } = this.actor;
      if (rider.slot) {
        this.log.did(await act("slot", { actor: uuid, key: rider.slot.key, delta: 1 }));
        this.log.did(await act("mark", { actor: uuid, key: "slot", stamp: null }));
      }
      return true;
    }
    // A scroll is used up all the same: only a slot comes back.
    const slot = this.item.type === "spell";
    this.log.note(`${this.item.name} is countered. The ${slot ? "slot is not spent" : "scroll is used up"}.`, "ban", {
      mark: [this.actor, "Countered", false]
    });
    await this.takeBack(slot);
    return true;
  }
  /** Cover helps Dexterity saves: against an area from where it starts, against anything else from its user. */
  shelter(target, ability) {
    const { areas, item, actor, usage } = this,
      token = tokenOf(target);
    if (ability !== "dex" || usage.arc?.zone || !token || target === actor) return [];
    const area = areas.find(r => inside(token, r)),
      cover = hasArea(this.activity) ? coverFromArea(area, token) : coverBetween(tokenOf(actor), token),
      effect = coverEffect(cover, target, ignoresCover(item));
    return effect ? [{ name: effect.name, by: effect.by, formula: String(effect.bonus) }] : [];
  }
  /** Give back what dnd5e took, and leave nothing behind. */
  async takeBack(paid = true) {
    await giveBack(this.message, this.activity.uuid, { paid });
    for (const area of this.areas) await area.delete?.();
  }

  /* One method for each kind of activity */

  async attacks() {
    const count = await this.projectiles(),
      stillUp = () => this.targets.some(t => hpOf(t.actor) > 0);
    for (const { actor } of spread(this.targets, count)) {
      if (count > 1 && hpOf(actor) === 0 && stillUp()) continue;
      await new Attack(this, actor).resolve();
    }
  }
  /** A higher slot can bring more beams than were aimed: ask for the rest. */
  /** A rule of what is used that is only a yes. */
  says(word) {
    return applicable(candidates(this.args), "used").some(c => c.rule.do[word]);
  }
  /** Prismatic Spray: what strikes a creature is drawn for each one. */
  rays() {
    // Its later saves, against Indigo and Violet, draw nothing.
    if (!this.activity.damage?.parts?.length) return null;
    const c = applicable(candidates(this.args), "used").find(c => c.rule.do.rays);
    return c ? { strike: (flow, results, again) => castRays(flow, c.rule.do.rays, results, again) } : null;
  }
  async projectiles() {
    const rule = applicable(candidates(this.args), "used").find(c => c.rule.do.projectiles);
    const count = rule ? await totalFor(rule, rule.rule.do.projectiles, this.levels) : this.targets.length;
    const { aimed, pickMore } = this.usage.arc ?? {};
    if (aimed && count > this.targets.length) {
      const more = await pickMore?.(this.activity, count - this.targets.length);
      this.targets.push(...(more ?? []).map(token => ({ actor: token.actor, token })));
    }
    return count;
  }

  async saves() {
    if (!this.usage.arc?.zone && this.areas.length && this.says("areaOnly"))
      return void this.log.note(
        "The area is there. Whoever enters it, or has a turn in it, saves then.",
        "hourglass-half"
      );
    const { activity: a, log } = this,
      dc = a.save.dc.value,
      results = [];
    const effects = (await this.profiles()).map(p => p.effect),
      statuses = effects.flatMap(e => [...(e.statuses ?? [])]),
      abilities = savesOf(a);
    doubtDC(this, dc);
    const spare = this.sparing(),
      onlyUnwilling = savesIfUnwilling(this.item);
    let heighten = !!this.shaped("heighten"),
      foretold = this.shaped("setDie")?.die;
    for (const { actor: target } of this.targets) {
      if (await spare(target)) continue;
      if (this.immune(target)) continue;
      if (await this.escapes(target)) continue;
      const ability = bestSave(target, abilities),
        foe = this.isFoe(target);
      if (this.unfit.has(target)) {
        const { total } = await evaluate(`1d20 + ${saveBonus(target, ability)}`, {}),
          seems = { success: true, total: Math.max(total, dc) };
        log.save(target, ability, dc, seems);
        results.push({ target, success: true, margin: seems.total - dc, rules: [], multiplier: 0 });
        continue;
      }
      const willing = onlyUnwilling && !foe;
      if (willing) log.note(`${nameOf(target)} is willing: no save`, "handshake");
      const advantage = Math.sign(this.favours(target) - (foe && (heighten || this.shaped("burden")) ? 1 : 0)),
        die = foe ? foretold : undefined;
      if (foe) [heighten, foretold] = [false, undefined];
      const about = {
        source: this.actor,
        activity: a,
        statuses,
        advantage,
        die,
        log,
        bonus: this.shelter(target, ability)
      };
      const save =
        willing || this.dooms(target)
          ? { success: false, total: null, evasion: false }
          : passes(this.item, target)
            ? { success: true, total: null, evasion: false }
            : await rollSave({ target, ability, dc, ...about });
      if (!save) continue;
      if (!willing) log.save(target, ability, dc, save);
      const roll = { ability, total: save.total, margin: (save.total ?? 0) - (save.dc ?? dc) },
        when = save.success ? "saveMade" : "saveFailed";
      const rules =
        (await log.step("react", { kind: "save", target, save }, () =>
          gather({ ...this.args, other: target, roll }, when, log)
        )) ?? [];
      const onSave = rules.some(c => c.rule.do.halfDamage) ? "half" : onSaveOf(a);
      const multiplier = saveMultiplier({ ...save, ability, onSave });
      results.push({ target, success: save.success, margin: roll.margin, rules, multiplier });
    }
    const rays = results.length ? this.rays() : null;
    if (rays)
      return rays.strike(this, results, async target => {
        const ability = bestSave(target, abilities),
          save = await rollSave({ target, ability, dc, source: this.actor, activity: a, statuses, log });
        if (!save) return null;
        log.save(target, ability, dc, save);
        return { success: save.success, multiplier: saveMultiplier({ ...save, ability, onSave: onSaveOf(a) }) };
      });
    const hurt = results.filter(r => r.success || !sleepsInstead(this, r.target));
    if (a.damage?.parts?.length && hurt.length && !this.says("noDamage") && !this.drainsByText()) {
      await this.damage(
        hurt.map(r => r.target),
        { multipliers: hurt.map(r => r.multiplier) }
      );
    }
    await otherwiseHurt(this, results);
    for (const { target, success, margin, rules } of results) {
      await this.applyEffects([{ actor: target }], {
        success,
        how: savedHow(this, effects, { success, margin, target })
      });
      for (const c of rules) await perform(c, { target, log, activity: a, taken: this.taken.get(target.uuid) });
      if (!this.afterHit) await unsaid(this, target, { success, margin, dc });
      const { immune } = textOf(this.item);
      if (success && immune) await this.neverAgain(target, immune);
    }
    return results;
  }
  /** "Its maximum is reduced by the damage taken": dnd5e asks the user for that number, the hit before it knows. */
  drainsByText() {
    const parts = [...(this.activity.damage?.parts ?? [])];
    return (
      !!this.afterHit &&
      parts.every(p => [...(p.types ?? [])].join() === "maximum") &&
      textOf(this.item).stages.some(s => s.clauses.some(c => c.marks?.maximum))
    );
  }
  /** A length with dice in it is rolled once, and is the same for everybody. */
  async rolledSeconds(duration) {
    const said = rolledTime(this.item, duration);
    if (!said) return undefined;
    if (!this.lasts) {
      this.lasts = await new Roll(said.dice).evaluate();
      await show(this.lasts);
    }
    return this.lasts.total * said.unit;
  }
  /** "Immune to this monster's gaze for 24 hours", or to that of all its kind. */
  immune(target) {
    const source = `immune-${identifierOf(this.item)}`,
      mine = [...(target.effects ?? [])].find(e => {
        const f = e.flags?.[ID]?.effect;
        return f?.source === source && (f.origin === this.actor.uuid || f.part === breedOf(this.actor));
      });
    if (mine)
      this.log.note(`${nameOf(target)} is still immune to ${this.item.name}`, "shield", {
        mark: [target, "Immune", true]
      });
    return !!mine;
  }
  async neverAgain(target, { seconds, kin }) {
    const { item, actor, log } = this,
      source = `immune-${identifierOf(item)}`,
      c = { identifier: source, name: item.name, item, actor, rule: { do: {} }, ctx: {} };
    await giveEffect(
      target,
      {
        source,
        name: `Immune: ${item.name}`,
        seconds,
        img: "icons/svg/holy-shield.svg",
        ...(kin ? { part: breedOf(actor) } : {})
      },
      c,
      log
    );
  }
  /** The save a hit asks for, when the item has it as an activity. It writes on the same card. */
  async saveAfterHit(activity, actor) {
    const usage = { arc: { extra: true, reaction: true } },
      flow = new Flow(activity, { usage, action: this.action });
    const targets = [{ actor, token: tokenOf(actor) }];
    Object.assign(flow, {
      log: this.log,
      message: this.message,
      targets,
      afterHit: true,
      taken: this.taken,
      before: this.before
    });
    return (await flow.saves())[0] ?? null;
  }
  /** The same, when only the text speaks of it. */
  async savesAgainst(target, ability, dc) {
    const { actor: source, log } = this,
      save = await rollSave({ target, ability, dc, source, log });
    if (save) log.save(target, ability, dc, save, ` (${this.item.name})`);
    return save;
  }
  /** What the spell itself says about this target's save: Charm Person in a fight, Shatter on a Construct. */
  favours(other) {
    const rules = applicable(candidates({ ...this.args, other }), "targeted"),
      does = key => Number(rules.some(c => c.rule.do[key]));
    return does("advantage") - does("disadvantage");
  }
  /** Mantle of Majesty: whoever it has charmed does not even roll. */
  dooms(other) {
    const c = applicable(candidates({ ...this.args, other }), "targeted").find(c => c.rule.do.autoFail);
    if (c) this.log.because(`${nameOf(other)} fails automatically: ${c.name}`);
    return !!c;
  }
  /** Spell Thief: the target makes the caster save, or is not affected at all. */
  async escapes(target) {
    if (!isMagic(this.item) || !this.isFoe(target)) return false;
    for (const c of await gather(
      { self: target, other: this.actor, activity: this.activity },
      "targetedBy",
      this.log
    )) {
      const ability = c.rule.do.saveOrMiss;
      if (!ability) continue;
      const dc = spellDC(target),
        save = await rollSave({ target: this.actor, ability, dc, source: target, log: this.log });
      if (save) this.log.save(this.actor, ability, dc, save, ` (${c.name})`);
      if (save && !save.success) return true;
    }
    return false;
  }
  /** Sculpt Spells, Careful Spell: some creatures are left out, up to a number. "Creatures of your choice" has no number. */
  sparing() {
    const careful = this.shaped("spare"),
      chosen = this.sweeps && choosesWhom(this.activity);
    let spared = 0;
    return async target => {
      if (chosen && !this.isFoe(target)) {
        this.log.note(`${nameOf(target)} is spared (${this.item.name})`, "shield", { mark: [target, "Spared", true] });
        return true;
      }
      const own = applicable(candidates({ ...this.args, other: target }), "targeted").find(c => c.rule.do.spare),
        c = own ?? (this.isFoe(target) ? null : careful);
      if (!c || spared >= (await totalFor(c, c.rule.do.spare, this.levels))) return false;
      spared++;
      this.log.note(`${nameOf(target)} is spared (${c.name})`, "shield", { mark: [target, "Spared", true] });
      this.log.because(c.name);
      return true;
    };
  }

  /** Damage or healing without a roll to hit. Darts strike together: one roll each, applied creature by creature. */
  async direct() {
    if (this.activity.type === "damage" && !(await this.shieldsUp())) return;
    const count = this.activity.type === "damage" ? await this.projectiles() : this.targets.length;
    if (count > this.targets.length) for (const t of spread(this.targets, count)) await this.damage([t.actor]);
    else if (!this.says("noDamage")) await this.damage(this.targets.map(t => t.actor));
    await this.applyEffects(this.targets, { how: saidBetter(this) });
    if (this.activity.type === "heal") await plainly(this);
  }
  /** Darts do not miss, but Shield stops them: everyone aimed at is asked together. False: nobody is left. */
  async shieldsUp() {
    const aimed = [...new Set(this.targets.map(t => t.actor))],
      events = aimed.map(self => ({ when: "aimedAt", args: () => ({ ...this.args, self, other: this.actor }) })),
      safe = new Set();
    for (const [i, turn] of gatherTogether(events, this.log).turns.entries())
      for (const c of await turn()) {
        this.log.note(`${nameOf(aimed[i])}: ${c.name}`, "shield-halved", {
          mark: [aimed[i], c.name, true, null, "reaction"]
        });
        await perform(c, { target: this.actor, log: this.log, activity: this.activity }, ["use"]);
        if (c.rule.do.turnToMiss) safe.add(aimed[i]);
      }
    this.targets = this.targets.filter(t => !safe.has(t.actor));
    return this.targets.length > 0;
  }
  async utility() {
    await this.spellDice();
    if (await byText(this)) return;
    await rally(this);
    await this.applyEffects(this.targets, { how: saidBetter(this) });
    await plainly(this);
  }
  /** A spell that rolls something of its own, neither damage nor healing: the die is rolled here, not from a button. */
  async spellDice() {
    const { activity, item, log } = this,
      { formula, name } = activity.roll ?? {};
    if (item.type !== "spell" || !formula || rulesFor(item).rules.length) return;
    const [roll] = (await activity.rollFormula?.({}, { configure: false }, { create: false })) ?? [];
    if (!roll) return;
    await show(roll);
    log.note(`${name || "Roll"}: ${roll.total} (${roll.formula})`, "dice");
    this.rolledFormula = true;
  }

  /* Damage */

  /** Power Word Kill: some creatures simply drop. Returns the others. */
  async slain(targets) {
    const rest = [];
    for (const target of targets) {
      const rules = applicable(candidates({ ...this.args, other: target }), "damage"),
        c = rules.find(c => c.rule.do.slay);
      if (!c) {
        rest.push(target);
        continue;
      }
      const left = hpOf(target) ?? 0,
        about = { kind: "slay", target, source: this.actor, amounts: [], multiplier: 1, name: c.name };
      const done = await this.log.step("apply", about, async () =>
        this.log.did(await act("hp", { actor: target.uuid, value: 0 }))
      );
      if (!done) continue;
      this.log.because(`${c.name}: ${nameOf(target)} has ${left} HP`);
      await afterDamage(target, this.actor, this.log, done, { activity: this.activity, reactions: false });
    }
    return rest;
  }
  /** The dead regain no Hit Points, unless the magic is made for that. */
  livingOf(targets) {
    if (this.activity.type !== "heal") return targets;
    const revives = applicable(candidates(this.args), "used").some(c => [c.rule.do.cureAll].flat().includes("dead"));
    return targets.filter(target => {
      const lost = !revives && target.statuses?.has("dead");
      if (lost) this.log.note(`${nameOf(target)} is dead: healing does nothing`, "skull");
      return !lost;
    });
  }
  damage(targets, options = {}) {
    return this.log.step("damage", { targets, options }, data => this.deal(data.targets, data.options));
  }
  /** Roll once and apply to each target with its own multiplier. Returns what was rolled, after reductions. */
  async deal(everyone, options) {
    const targets = await this.slain(this.livingOf(everyone));
    if (!targets.length) return null;
    const {
      riders = [],
      mode,
      ability,
      halve = false,
      reduce = 0,
      multiplier = 1,
      multipliers = null,
      wards
    } = options;
    if (typeof this.activity.rollDamage !== "function") return;
    const { log, actor } = this,
      facts = { ...this.args, other: targets[0], mode, ability };
    const always = applicable(candidates(facts), "damage", log.used(actor), log.dropped(actor));
    const rules = [...riders, ...always.filter(c => !c.rule.ask), ...this.meta];
    this.ignore = rules.flatMap(c => c.rule.do.ignoreResistance ?? []);
    for (const c of rules) if (!riders.includes(c)) await this.remember(c);

    let amounts = await this.rollDamage(rules, { ...options, target: targets[0] });
    if (!amounts) return;
    const left = reduceParts(amounts, reduce);
    const shares = divided(rules.map(c => c.rule.do.share).find(Boolean), amounts, targets);
    const leech = Math.max(0, ...riders.map(c => c.rule.do.leech ?? 0)),
      types = amounts.map(p => p.type),
      kind = types.some(t => ["healing", "temphp"].includes(t)) ? "healing" : "damage",
      about = {
        kind,
        source: actor,
        activity: this.activity,
        name: this.item.name,
        message: this.message?.uuid,
        ignore: this.ignore,
        reduce,
        wards,
        reactions: !this.usage.arc?.reaction,
        critical: !!options.critical
      },
      entries = [];
    for (const [i, target] of targets.entries()) {
      const times = (multipliers?.[i] ?? multiplier) * (halve ? 0.5 : 1);
      if (shares) amounts = [{ value: shares[i], type: amounts[0].type }];
      if (times === 0) {
        this.log.note(`${nameOf(target)} takes no damage`, "shield", {
          about: { of: target, lost: 0 },
          mark: [target, "No damage", true]
        });
        continue;
      }
      entries.push({ target, amounts: amounts.map(p => ({ ...p })), multiplier: times });
      if (!this.before.has(target.uuid)) this.before.set(target.uuid, hpOf(target));
    }
    await inflict(entries, about, log, {
      told: (target, done, taken) => this.told(target, done, taken, { mode, leech }),
      follow: kind === "damage" ? afterDamage : null
    });
    if (types.includes("fire") && hasArea(this.activity)) await fireOver(this.areas, this.log);
    return left.reduce((n, p) => n + p.value, 0);
  }

  /** @returns {Promise<Array<{value, type, properties}>|null>} one amount for each damage type */
  async rollDamage(rules, { critical = false, mode, ability, ammunition, target }) {
    const { activity, log } = this,
      does = key => rules.some(c => c.rule.do[key]);
    const highest = key => Math.max(0, ...rules.map(c => c.rule.do[key] ?? 0)),
      dice = {
        minimum: highest("minimumDie"),
        size: highest("dieSize"),
        ones: does("rerollOnes"),
        replace: this.replacement(rules)
      };
    const config = {
      isCritical: critical,
      attackMode: mode,
      ability,
      ammunition: ammunition ? this.actor.items.get(ammunition) : undefined
    };
    const roll = rolls =>
      withDice(activity, dice, () =>
        activity.rollDamage({ ...config, rolls }, { configure: false }, { create: false })
      );

    await this.pickTypes(rules);
    const extras = damageParts(rules, activity, this.levels);
    let rolls = (await roll(extras)) ?? [];
    if (does("rollTwice") && rolls.length) {
      const [other] = (await roll([])) ?? [];
      if ((other?.total ?? 0) > rolls[0].total) rolls = [other, ...rolls.slice(1)];
    }
    if (!rolls.length) return null;
    for (const r of rolls) await show(r);
    await this.rerolls(rolls, { mode, ability, critical, other: target });
    // dnd5e puts the added parts last, one roll for each.
    this.sheltering = extras.flatMap((extra, i) => {
      const rolled = rolls.at(i - extras.length);
      return extra.shelters && rolled ? [{ c: extra.shelters, value: rolled.total, type: extra.options.type }] : [];
    });
    for (const [i, extra] of extras.entries()) {
      log.because(`${extra.parts[0]} ${extra.options.type}: ${extra.label}`);
      const more = rolls.at(i - extras.length)?.total;
      if (extra.label && more > 0) log.word(this.actor, `${extra.label} +${more}`, true, null, "damage");
    }
    const retype = rules.map(c => c.rule.do.retype).find(Boolean),
      unnamed = activity.type === "heal" ? null : saidType(this.item),
      typeOf = (type = unnamed) => (retype?.from.includes(type) ? retype.to : type);
    return dnd5e.dice.aggregateDamageRolls(rolls, { respectProperties: true }).map(r => ({
      value: does("maximizeDamage") ? r.clone().evaluateSync({ maximize: true }).total : Math.max(0, r.total),
      type: typeOf(r.options.type || undefined),
      properties: [...(r.options.properties ?? [])]
    }));
  }

  /** Extra damage of a type that the attacker chooses: once for each use. The first is taken without an answer. */
  async pickTypes(rules) {
    for (const c of rules) {
      const types = parts(c.rule.do.addDamage).find(p => p.oneOf)?.oneOf;
      if (!types) continue;
      if (!this.picked.has(c.identifier)) {
        const options = types.map(id => ({ id, label: CONFIG.DND5E.damageTypes?.[id]?.label ?? id, img: c.img })),
          request = { title: c.name, text: "Which damage?", one: true, options };
        this.picked.set(c.identifier, (await ask(this.actor, request))[0] ?? types[0]);
      }
      c.picked = this.picked.get(c.identifier);
    }
  }
  /** Damage that takes the place of the activity's own: Lightning Arrow, Pole Strike. */
  replacement(rules) {
    const c = rules.find(c => c.rule.do.replaceDamage);
    if (!c) return null;
    const { formula, type } = c.rule.do.replaceDamage;
    return { formula: formulaFor(c, formula, this.levels), type: resolveType(type, this.activity) };
  }

  /** Empowered Spell, Piercer: offered once the dice are on the table, and only if some came up low. */
  async rerolls(rolls, { critical, ...about }) {
    const roll = {
      damage: rolls.reduce((n, r) => n + r.total, 0),
      low: lowDice(rolls).length,
      match: sameFace(rolls[0]),
      types: rolls.map(r => r.options.type),
      critical
    };
    for (const c of await gather({ ...this.args, ...about, roll }, "damageRolled", this.log)) {
      if (c.rule.do.strike) this.leaps.push(c);
      if (!c.rule.do.rerollDice) continue;
      const changed = await rerollLow(rolls, await totalFor(c, c.rule.do.rerollDice));
      if (changed.length) this.log.note(`${c.name}: ${changed.join(", ")}`, "dice");
    }
  }

  /** A creature has taken its share. Not `done`: it could not be applied. */
  async told(target, done, taken, { mode, leech }) {
    const { log } = this;
    this.taken.set(target.uuid, byType(taken.amounts));
    if (this.knocksOut(done, mode)) {
      log.did(await act("hp", { actor: target.uuid, value: 1 }));
      done.now = 1;
      await setStatus(target, "unconscious", log);
      log.note(`${nameOf(target)} is knocked out with 1 HP`, "bed", { mark: [target, "Knocked out", false] });
    }
    const change = (done?.value ?? 0) + (done?.temp ?? 0);
    if (change > 0) await this.healed(target, done);
    else if (taken.kind === "damage") tellDamage(target, done, taken, log);
    if (leech && change < 0) await mend(this.actor, Math.floor(-change * leech), { source: this.actor }, log);
    if (change < 0)
      for (const { c, value, type } of this.sheltering ?? []) {
        const [kept] = Object.values(takenBy(target, [{ value, type }], taken.scale, this.ignore ?? []));
        const gift = { ...c, rule: { ...c.rule, do: { tempHp: String(kept) } } };
        if (kept > 0) await perform(gift, { target, log, activity: this.activity });
      }
  }
  /** A melee attack may leave the creature with 1 HP instead. The attacker turns this on in the settings. */
  knocksOut(done, mode) {
    const a = this.activity,
      melee = a.type === "attack" && a.attack?.type?.value === "melee" && !mode?.startsWith("thrown");
    return done?.now === 0 && done.value < 0 && melee && setting("knockOut");
  }
  async healed(target, done) {
    const { value, temp } = done;
    await shareHealing(target, value, this, this.log);
    await wake(target, done, this.log);
    this.log.note(`${nameOf(target)} regains ${value ? `${value} HP` : `${temp} temporary HP`}`, "heart");
  }
  /** Count a rule that works once per turn. */
  async remember(c) {
    await this.log.remember(this.actor, c);
  }

  /* Effects */

  /** The effects this activity applies at its level, with their documents loaded. */
  async profiles(from = this.activity) {
    const list = await Promise.all(
      (from.applicableEffects ?? []).map(async p => ({ onSave: p.onSave, effect: await p.getEffect?.() }))
    );
    const found = list.filter(p => p.effect);
    if (found.length === list.length && list.length) return found;
    const effect = strayEffect(from.item ?? this.item, from);
    return effect ? [...found, { onSave: !!list.find(p => !p.effect)?.onSave, effect }] : found;
  }

  /** `how(effect)`: null leaves an effect out, an object changes it (see applyEffect). `from`: another activity's effects. */
  async applyEffects(targets, { success = false, how = () => ({}), from } = {}) {
    const list = await this.profiles(from);
    for (const { actor } of targets)
      for (const effect of await this.effectsFor(actor, list, success)) {
        const more = effect.type === "enchantment" ? null : await how(effect),
          // Of the Darkmantle that holds on, not of its victim.
          whose = /^self:/i.test(effect.name) ? this.actor : actor;
        if (more) await this.applyEffect(whose, effect, more);
      }
  }
  /**
   * Divine Word goes by Hit Points, Bestow Curse by what the caster wants. A utility with several effects, Enhance Ability
   * for one, lists alternatives. Everything else gives all it has.
   */
  async effectsFor(other, list, success) {
    const rules = applicable(candidates({ ...this.args, other, roll: { success } }), "effects"),
      named = rules.find(c => c.rule.do.effectNamed);
    // A rule knows better than the item's data what a successful save leaves.
    if (named) return list.map(p => p.effect).filter(e => e.name === named.rule.do.effectNamed);
    const effects = list.filter(p => !success || p.onSave).map(p => p.effect),
      says = word => rules.some(c => c.rule.do[word]),
      choose = says("oneEffect") || (this.activity.type === "utility" && !says("allEffects"));
    if (effects.length < 2 || !choose) return effects;
    return (this.chosen ??= await this.pickEffects(effects));
  }
  async pickEffects(effects) {
    const options = effects.map((e, i) => ({ id: String(i), label: e.name, img: e.img }));
    const picked = await ask(this.actor, { title: this.item.name, text: "Choose what to apply.", options });
    if (!picked.length)
      this.log.note(`${this.item.name}: no effect chosen. Apply one from the card above.`, "hand-pointer");
    return effects.filter((e, i) => picked.includes(String(i)));
  }
  /**
   * Linked to concentration the way dnd5e's effect tray does it, and marked so its rules can be found again.
   * @param {object} more  what the text knows better than the item's data: { statuses, until, seconds, dc, ability },
   *                       and `worse`, the effect that takes its place when the save is failed again
   */
  async applyEffect(target, effect, { until, seconds, dc, escape, ability, worse, endless, along, ...more } = {}) {
    const { activity: a, item, actor, message, log } = this,
      level = item.system.level,
      statuses = more.statuses ?? conditionsOf(effect);
    const ward = wardedFrom(target, statuses, item);
    if (ward) return log.missed("PROTECTED", `${nameOf(target)} is protected from ${effect.name} (${ward})`);
    // A level of Exhaustion is no effect to put on, but one more of them.
    if (statuses.length === 1 && statuses[0] === "exhaustion" && !(effect.system?.changes ?? effect.changes)?.length) {
      const c = { identifier: identifierOf(item), name: item.name, item, actor, rule: { do: { exhaust: 1 } }, ctx: {} };
      return perform(c, { target, log }, ["exhaust"]);
    }
    const concentration = message?.system.concentration
      ? actor.effects.get(message.system.concentration)?.uuid
      : undefined;
    const changes = a.getAppliedEffectChanges?.(effect, { chatMessage: message, target }) ?? {};
    const { _id, ...data } = foundry.utils.mergeObject(
      { ...effect.toObject(), disabled: false, transfer: false },
      changes
    );
    const memory = {
      source: identifierOf(item),
      origin: actor.uuid,
      item: docOf(a.uuid)?.item.uuid ?? item.uuid,
      activity: a.uuid,
      // The level it was cast at, not the spell's own: Phantasmal Killer hurts more from a higher slot.
      level: castLevel(item, this.scaling),
      ...(isMagic(item) ? { spell: item.name } : {}),
      part: effect.id,
      dc: dc ?? a.save?.dc?.value ?? null,
      ability: ability ?? (a.save ? savesOf(a)[0] : null),
      ...(escape ? { escape } : {}),
      ...(endsWithItsHolder(item, statuses) ? { whileAble: true } : {}),
      ...(along ? { along: along.name } : {}),
      ...(worse ? { worse, repeat: "turnEnd" } : {})
    };
    // Imported items often ask for an icon only while a duration runs: a grapple has none, and would stay unseen.
    data.showIcon = CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS;
    if (data.img === item.img) data.img = statusIcon(statuses, item) ?? data.img;
    data.statuses = statuses;
    if (!until && !seconds) seconds = await this.rolledSeconds(data.duration);
    data.duration = lasting(spellTime(item, data.duration), {
      until: until ?? (seconds ? null : turnSaid(item, data.duration)),
      seconds,
      endless: worse || (endless && !timed(data.duration))
    });
    foundry.utils.mergeObject(data, {
      _stats: { duplicateSource: effect.uuid },
      flags: {
        dnd5e: { dependentOn: along?.uuid ?? concentration, scaling: this.scaling, spellLevel: level },
        [ID]: { effect: memory }
      },
      system: { origin: { actor: actor.uuid, activity: a.uuid, effect: concentration, message: message?.uuid } }
    });
    if (this.shaped("extend") && data.duration?.value) data.duration.value *= 2;
    if (data.system?.changes)
      data.system.changes = await ActiveEffect.implementation.forApplication(data.system.changes, a, target);
    const about = { kind: "effect", target, source: actor, statuses, data };
    const made = await log.step(
      "effect",
      about,
      async given => log.did(await act("effect", { actor: target.uuid, data: given.data })) ?? { why: "REFUSED" }
    );
    const ok = created(made, target, effect.name, log),
      miss = ok ? null : log.misses.at(-1);
    log.trace?.add({
      rule: identifierOf(item),
      name: effect.name,
      when: "effect",
      who: nameOf(actor),
      word: "effect",
      executor: "effect",
      target: nameOf(target),
      status: ok || !miss ? "applied" : statusOf(miss.code),
      ...(miss ? { reason: miss.code } : {})
    });
    if (ok) gained(target, data, item, log);
  }

  /* The end */

  async finish() {
    await this.progress?.close();
    this.clearAreas();
    const { log, actor, activity, action } = this,
      { status, reason, refund, undo } = action,
      loud = ["attack", "save"].includes(activity.type) && (status !== "cancelled" || action.passed("roll"));
    if (status === "cancelled") {
      if (refund) await this.takeBack();
      log.note(reason, "ban");
    }
    // Nobody pays for something that never came to anything.
    const inVain = status === "failed" && log.journal.every(e => e.cost || e.op === "mark");
    if (status === "failed")
      log.note(
        inVain
          ? "An error stopped this before anything happened, so what it cost is given back."
          : "An error stopped this halfway. Undo takes back what was done.",
        "triangle-exclamation"
      );
    trace("result", log.lines.map(l => l.text).join(" | "));
    // Stealth Attack and Skulker keep it hidden.
    if (loud && actor.statuses?.has("hiding") && !wasUsed(actor, "stays-hidden"))
      log.did(await act("status", { actor: actor.uuid, status: "hiding", active: false }));
    if (this.deed && !["cancelled", "failed"].includes(status)) await this.deed(log);
    this.placed();
    const message = await post(this.message, actor, log, this.about);
    if (status === "cancelled" && undo && message) await act("undo", { message: message.uuid, keepCost: !refund });
    if (inVain && message) await act("undo", { message: message.uuid });
    const { item, targets } = this,
      lines = log.lines.map(l => l.text);
    Hooks.callAll(`${ID}.resolved`, { actor, item, activity, targets: targets.map(t => t.actor), lines, status });
  }
  /** What dnd5e put on the map goes again with Undo. A card that says nothing yet needs a line for that button. */
  placed() {
    const { log, areas } = this,
      { deltas, concentration } = this.message?.system ?? {},
      came = (this.results.summoned ?? []).filter(Boolean),
      took = !!concentration || Object.values(deltas ?? {}).some(v => !!v && Object.keys(v).length > 0);
    for (const { uuid } of areas) log.did({ op: "area", uuid });
    for (const { uuid } of came) log.did({ op: "summon", uuid });
    if (log.lines.length) return;
    const plan = planOf(this.item) && client("multiattack") !== "never",
      follows = (plan || raysOf(this.item)) && !this.usage.arc?.granted;
    if (follows) log.note("What it brings follows, one after the other", "hand-fist");
    else if (came.length) log.note(`Summoned: ${[...new Set(came.map(t => t.name))].join(", ")}`, "paw");
    else if (took || log.journal.length) {
      const text = areas.length ? "The area is there" : "Nothing more to carry out now";
      log.note(rulesFor(this.item).rules.length ? text : "The rest is for the table to play", "hand");
    }
  }
  /** An instantaneous area has done its work. It stays a moment so everyone sees where it was. */
  clearAreas() {
    const { activity: a, areas } = this;
    if (!setting("clearAreas") || !areas.length || a.duration?.units !== "inst" || a.type === "utility") return;
    if (rulesFor(this.item).rules.some(rule => rule.holder === "zone")) return;
    // Marks left by earlier uses of the same item go too.
    const item = docOf(a.uuid)?.item?.uuid,
      mine = r => areas.includes(r) || (item && r.flags?.dnd5e?.item === item);
    const over = [...(canvas.scene?.regions ?? [])].filter(r => mine(r) && !r.behaviors?.size).map(r => r.uuid);
    if (!over.length) return;
    setTimeout(
      () => act("clearAreas", { areas: over }).catch(err => trace("ERROR clearing the area", err)),
      AREA_STAYS
    );
  }
}
/**
 * "One turn" or "one round" in the item's data ends with the attacker's next turn, whatever the text says: then the text
 * counts.
 * What waits for a second save is ended by that save.
 */
/** Minutes and more in the item's data count, when its text only says that a save can end it. */
const timed = ({ value, units } = {}) =>
  Number(value) >= 60 || (Number(value) > 0 && /^(?:minute|hour|day)/.test(units ?? ""));
function lasting(duration = {}, { until, seconds, endless }) {
  if (endless) return { ...duration, value: null, expiry: null };
  const { value = null, units } = duration,
    vague = value === null || units === "turns" || (units === "rounds" && Number(value) === 1 && !!until),
    said = ["sourceStart", "sourceEnd", "targetStart", "targetEnd"].includes(duration.expiry);
  if (!vague || said || !(until || seconds)) return duration;
  return until ? { ...duration, value: null, expiry: until } : { ...duration, value: seconds, units: "seconds" };
}
/** "Blinded, Deafened": a few effects of dnd5e are called after conditions that they do not hold. */
function conditionsOf(effect) {
  const held = [...(effect.statuses ?? [])];
  if (held.length || [...(effect.system?.changes ?? effect.changes ?? [])].length) return held;
  const words = String(effect.name ?? "")
      .toLowerCase()
      .split(/, | and /),
    known = CONFIG.DND5E.conditionTypes ?? {};
  return words.every(w => Object.hasOwn(known, w)) ? words : held;
}
const BY_TYPE = { attack: "attacks", save: "saves", damage: "direct", heal: "direct", utility: "utility" };

/** Great Weapon Fighting: dice below the minimum count as the minimum. Toll the Dead: bigger dice. */
async function withDice(activity, { minimum, size, ones, replace }, roll) {
  if (!minimum && !size && !ones && !replace) return roll();
  const hook = listen("dnd5e.preRollDamage", config => {
    const [first] = config.rolls ?? [];
    if (config.subject !== activity || !first) return;
    first.options ??= {};
    if (replace) {
      first.parts = [replace.formula];
      first.options.type = replace.type;
    }
    if (size) first.parts = (first.parts ?? []).map(part => String(part).replace(/d\d+/g, `d${size}`));
    const wanted = [ones ? "r1" : null, minimum ? `min${minimum}` : null].filter(Boolean);
    if (wanted.length) first.options.modifiers = new Set([...(first.options.modifiers ?? []), ...wanted]);
  });
  try {
    return await roll();
  } finally {
    hook();
  }
}
