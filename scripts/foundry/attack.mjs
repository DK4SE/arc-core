/** One attack against one creature: roll, second thoughts, reactions, damage, and what a hit or a miss brings. */
import { listen } from "../entrance.mjs";
import { ID, book, client, setting, trace } from "../shared.mjs";
import { applicable } from "../engine/rules.mjs";
import { judgeAttack } from "../engine/core-rules.mjs";
import { act, wasUsed } from "./authority.mjs";
import { ammunitionOf } from "./ammunition.mjs";
import { activeEffects, actorOf, distance, tokenOf, itemNamed, evaluate, spellDC, abilityDC } from "./facts.mjs";
import { auras } from "./auras.mjs";
import { candidates, context, guards, alliesOf, othersOf } from "./candidates.mjs";
import { gather, gatherTogether, refund } from "./choices.mjs";
import { formulaFor, totalFor } from "./formulas.mjs";
import { rollSave } from "./saves.mjs";
import { perform, carryOut } from "./perform.mjs";
import { nameOf } from "./log.mjs";
import { show } from "./dice.mjs";
import { ask } from "./prompts.mjs";
import { Hit } from "./demands.mjs";
import { CRITICAL_TABLE, criticalRule, FUMBLES } from "../content/criticals.mjs";
import { coverBetween, coverEffect, ignoresCover } from "./cover.mjs";
import { flanked } from "./flanking.mjs";

/**
 * Every reason that changes an attack against `target`. Used by the roll and by the hit-chance preview.
 * `feet`: judge it from this distance (after walking up). `opportunity`: it is an Opportunity Attack.
 */
export function attackPlan({ activity, target, mode, ability, feet = null, opportunity = false, log = null }) {
  const self = activity.actor,
    shared = { activity, mode, ability, feet, roll: { opportunity } };
  const reading = (actor, facts, when) =>
    applicable(
      candidates({ self: actor, ...facts }),
      when,
      log?.used(actor) ?? (key => wasUsed(actor, key)),
      log?.dropped(actor)
    );
  const mine = reading(self, { other: target, ...shared, usedItem: activity.item }, "attack"),
    theirs = reading(target, { other: self, ...shared }, "attacked");
  // The rules of the game come first in the list of reasons.
  const helped = auras(self, { other: target, ...shared }, "attack"),
    covered = auras(target, { other: self, ...shared }, "attacked");
  const rules = [...mine, ...theirs, ...helped, ...covered].sort(
    (a, b) => (b.identifier === "everyone") - (a.identifier === "everyone")
  );
  const having = key => rules.filter(c => c.rule.do[key]),
    names = key => having(key).map(c => c.name);
  // Not from where it stands now: nobody knows yet which side it will come from.
  const cover = feet === null ? coverBetween(tokenOf(self), tokenOf(target)) : null,
    ignored = having("ignoreCover").length > 0 || ignoresCover(activity.item);
  const ctx = context({ self, other: target, ...shared }),
    // The house rule. Like the cover, not for a place it has yet to walk to.
    flank = feet === null && ctx.activity?.melee && flanked(self, target) ? setting("flanking") : null;
  return {
    cover: cover && coverEffect(cover, target, ignored),
    ctx,
    adv: having("noAdvantage").length ? [] : [...names("advantage"), ...(flank === "advantage" ? ["Flanking"] : [])],
    noAdvantage: having("noAdvantage").length > 0,
    dis: names("disadvantage"),
    autoCrit: having("criticalHit").length > 0,
    noCrit: names("noCritical"),
    lowest: Math.max(0, ...having("minD20").map(c => c.rule.do.minD20)),
    bonus: [
      ...having("bonus").map(c => ({ name: c.name, formula: formulaFor(c, c.rule.do.bonus) })),
      ...(flank === "bonus" ? [{ name: "Flanking", formula: "2" }] : [])
    ],
    used: having("consume")
      .filter(c => c.effect)
      .map(c => c.effect.uuid)
  };
}

/** The log of the use that is rolling its attack right now, so that the trace hears which rules did not count. */
const LOGS = new WeakMap();
/** Called by the attack-roll hook, for automated and hand-clicked attacks alike. */
export function prepareAttack(config) {
  const activity = config.subject,
    [roll] = config.rolls ?? [];
  if (!activity?.actor || !roll) return;
  const targeted = game.user.targets.size === 1 ? game.user.targets.first().actor : null;
  const target = config.arc?.target ? actorOf(config.arc.target) : targeted;
  if (!target) return;
  const { attackMode: mode, ability } = config,
    log = LOGS.get(activity) ?? null,
    plan = attackPlan({ activity, target, mode, ability, opportunity: !!config.arc?.opportunity, log });
  // What the attacker decided for this one attack: Brutal Strike, Feinting Attack.
  const { forgo, gained = [], lost = [], added = [] } = config.arc?.stance ?? {};
  if (forgo) Object.assign(plan, { adv: [], noAdvantage: true });
  else if (!plan.noAdvantage) plan.adv.push(...gained);
  plan.dis.push(...lost);
  plan.bonus.push(...added);
  if (config.arc?.toHit) plan.bonus.push(config.arc.toHit);
  roll.options ??= {};
  if (plan.noAdvantage) roll.options.advantage = false;
  if (plan.adv.length) roll.options.advantage = true;
  if (plan.dis.length) roll.options.disadvantage = true;
  if (plan.bonus.length) roll.parts = [...(roll.parts ?? []), ...plan.bonus.map(b => b.formula)];
  config.arc = { ...config.arc, ...plan };
}

/** What rules do to a roll that is on the table, in this order. */
const SECOND_THOUGHTS = {
  /** If the item's own effect already raised the AC (Shield), do not count it twice. */
  use: async (spec, c, a) => {
    const before = a.ac;
    await perform(c, a.sceneFor(a.attacker), ["use"]);
    a.raisedByUse = a.ac > before;
  },
  ac: async (formula, c, a) => {
    if (!a.raisedByUse) a.raised += await totalFor(c, formula);
    a.judge();
  },
  reroll: (spec, c, a) => a.reroll(spec, c),
  bonus: async (formula, c, a) => {
    a.total += await totalFor(c, formula);
    a.judge();
  },
  turnToHit: (yes, c, a) => {
    a.result = { ...a.result, hit: true };
  },
  turnToMiss: (yes, c, a) => a.turnToMiss(),
  /** Unbreakable Majesty: the attacker saves, or misses. */
  saveOrMiss: async (ability, c, a) => {
    const dc = spellDC(c.actor),
      save = await rollSave({ target: a.attacker, ability, dc, source: c.actor, log: a.log });
    if (save) a.log.save(a.attacker, ability, dc, save, ` (${c.name})`);
    if (save && !save.success) a.turnToMiss();
  },
  /** Redirect Attack: a smaller ally beside it takes its place, and the blow. */
  decoy: (spec, c, a) => a.redirected(spec, c),
  /** Projected Ward: someone else's ward takes the damage. */
  projectWard: (yes, c, a) => void a.wards.push({ ...c, item: itemNamed(c.actor, "arcane-ward") }),
  images: async (count, c, a) => {
    if (!c.effect || !(await a.hitsImage(c, count))) return;
    a.turnToMiss();
    a.log.note(`The attack hits an image (${c.name})`, "clone", {
      mark: [a.target, "An image", true, null, "defence"]
    });
  },
  halveDamage: (yes, c, a) => {
    a.halve = true;
  },
  reduceDamage: async (formula, c, a) => {
    a.reduce += Math.max(0, await totalFor(c, formula));
  },
  halfDamage: (yes, c, a) => {
    a.halfOnMiss = true;
  }
};
const reconsider = async (c, attack) => {
  attack.raisedByUse = false;
  for (const [word, run] of Object.entries(SECOND_THOUGHTS))
    if (c.rule.do[word]) await carryOut(word, run, c.rule.do[word], c, attack, { quiet: true });
};

export class Attack {
  raised = 0;
  reduce = 0;
  halve = false;
  halfOnMiss = false;
  /** Choices made before the roll, and what waits until the attack is over. */
  stance = [];
  later = [];
  /** Wards of allies that will take the damage. */
  wards = [];

  constructor(flow, target) {
    this.flow = flow;
    this.target = target;
    this.activity = flow.activity;
    this.attacker = flow.actor;
    this.log = flow.log;
  }

  async resolve() {
    if (await this.warded()) return;
    const { target, attacker } = this,
      about = { target, attacker, attack: this };
    const asked = { kind: "attack", ...about, advantage: [], disadvantage: [], bonus: [] };
    if (!(await this.log.step("roll", asked, data => this.tryToHit(data))))
      return void trace("the attack roll was cancelled");
    if (this.result.hit) await this.log.step("react", { kind: "attack", ...about }, () => this.reactions());
    const { hit, critical } = this.result,
      outcome = critical ? "critical hit" : hit ? "hit" : "miss";
    // A plain hit needs no word, only the roll: the damage says the rest.
    const mark = [this.target, critical ? "Critical!" : hit ? "" : "Miss", !hit, this.total, "attack"];
    this.log.note(
      `${nameOf(this.target)}: ${this.total}, ${outcome}`,
      critical ? "burst" : hit ? "bullseye" : "xmark",
      {
        mark
      }
    );
    await this.log.step("land", { ...about, hit, critical }, () => (hit ? this.landed() : this.missed()));
    for (const job of this.later) await job();
    await this.witnessed();
  }

  /* The roll */

  /** The roll and every second thought about it. False when there was no roll. `asked`: what listeners add to it. */
  async tryToHit(asked) {
    if (!this.extra) this.stance = await gather(this.args, "aiming", this.log);
    const { attacker: other, target: self, activity } = this,
      answers = await gather({ self, other, activity }, "facing", this.log);
    asked.disadvantage.push(...answers.filter(c => c.rule.do.disadvantage).map(c => c.name));
    if (!(await this.roll(asked))) return false;
    if (!this.result.hit) await this.tryAgain();
    if (!this.result.hit) await this.alliesTryAgain();
    return true;
  }
  get ac() {
    if (this.target.statuses?.has("coverTotal")) return Infinity;
    return (this.target.system.attributes?.ac?.value ?? 10) + (this.plan?.cover?.bonus ?? 0) + this.raised;
  }
  /** What conditions such as `hitByAtMost` and `advantage` look at. */
  get facts() {
    const mode = this.dice.options.advantageMode;
    return {
      total: this.total,
      ac: this.ac,
      margin: this.total - this.ac,
      critical: this.result.critical,
      natural20: this.twenty,
      mastery: setting("masteries") ? this.dice.options.mastery : null,
      opportunity: !!this.flow.usage?.arc?.opportunity,
      advantage: mode === 1,
      disadvantage: mode === -1
    };
  }
  /** Is this attack itself the gift of a rule, such as Cleave or Riposte? */
  get extra() {
    return this.flow.usage?.arc?.extra;
  }
  /** The attacker's side of the event, for its rules. */
  get args() {
    return { ...this.flow.args, other: this.target, mode: this.mode, ability: this.ability };
  }
  sceneFor(target) {
    return { target, log: this.log, activity: this.activity, extra: this.extra };
  }

  judge(natural = this.natural) {
    this.natural = natural;
    const { isCritical: natural20, isFumble: natural1 } = natural,
      face = natural.face ?? natural.d20?.total ?? natural.dice?.[0]?.total;
    this.twenty = Number.isFinite(face) ? face === 20 : !!natural20;
    const { autoCrit } = this.plan,
      wide = Number(setting("critMargin")) || 0;
    this.result = judgeAttack({ total: this.total, ac: this.ac, natural20, natural1, autoCrit, wide });
    if (this.result.critical && this.plan.noCrit?.length) {
      this.result.critical = false;
      this.log.because(`A normal hit instead of a critical one: ${this.plan.noCrit.join(", ")}`);
    }
  }
  turnToMiss() {
    this.result = { hit: false, critical: false };
  }

  /** The arrow for this shot. No answer in time: the one chosen on the weapon. */
  async load() {
    const { activity } = this,
      ammo = ammunitionOf(activity),
      left = ammo?.list.filter(o => o.quantity > 0) ?? [];
    // dnd5e's window asks for it as well, and whoever wants none of them has said so.
    if (left.length < 2 || ammo.none || client("ammo") !== "ask" || setting("rollDialog")) return ammo?.chosen;
    const first = o => o.item.id === ammo.chosen;
    const [picked] = await ask(activity.actor, {
      title: activity.item.name,
      text: "Which ammunition?",
      one: true,
      options: left
        .sort((a, b) => first(b) - first(a))
        .map(({ item, quantity }) => ({ id: item.id, label: item.name, img: item.img, hint: `${quantity} left` }))
    });
    return picked ?? ammo.chosen;
  }
  async roll({ advantage = [], disadvantage = [], bonus = [] } = {}) {
    const { activity, log } = this,
      chosen = this.flow.usage.arc?.mode,
      loaded = await this.load();
    const having = key => this.stance.filter(c => c.rule.do[key]).map(c => c.name),
      stance = {
        forgo: having("forgoAdvantage").length > 0,
        gained: [...having("advantage"), ...advantage],
        lost: disadvantage,
        added: bonus.map(b => ({ name: b.name, formula: String(b.formula) }))
      };
    const { opportunity, toHit } = this.flow.usage.arc ?? {};
    const config = {
      arc: { target: this.target.uuid, stance, opportunity, toHit },
      ...(chosen ? { attackMode: chosen } : {}),
      // dnd5e would shoot nothing at all once the stack it remembers is gone.
      ...(loaded ? { ammunition: loaded } : {})
    };
    // prepareAttack puts the reasons on this configuration, and dnd5e hands it back here.
    let final = {};
    const hook = listen("dnd5e.postAttackRollConfiguration", (rolls, c) => {
      if (c.subject === activity) final = c;
    });
    // Read before dnd5e takes it away.
    let shot = null;
    const quiver = listen("dnd5e.rollAttack", (dice, { subject, ammoUpdate }) => {
      const item = subject === activity && ammoUpdate ? activity.actor.items.get(ammoUpdate.id) : null;
      if (!item) return;
      const { quantity, destroy } = ammoUpdate;
      shot = destroy
        ? { op: "restore", parent: activity.actor.uuid, type: "Item", data: item.toObject() }
        : { op: "quantity", uuid: item.uuid, delta: quantity - (item.system.quantity ?? 0) };
    });
    let rolls;
    LOGS.set(activity, log);
    try {
      rolls = await activity.rollAttack(config, { configure: setting("rollDialog") }, { create: false });
    } finally {
      LOGS.delete(activity);
      hook();
      quiver();
    }
    if (shot) this.log.paid(shot);
    const dice = rolls?.[0];
    if (!dice) return false;
    await show(dice);

    this.dice = dice;
    this.total = dice.total;
    this.plan = { adv: [], dis: [], bonus: [], used: [], ...final.arc };
    this.mode = dice.options.attackMode ?? final.attackMode;
    this.ability = dice.options.ability ?? final.ability ?? activity.ability;
    this.judge(dice);
    this.fixDie(dice);

    log.group("Advantage", this.plan.adv);
    log.group("Disadvantage", this.plan.dis);
    for (const b of this.plan.bonus) log.because(`${b.formula}: ${b.name}`);
    const { cover } = this.plan;
    // What cancels out is not worth a word.
    const edge = Math.sign(this.plan.adv.length) - Math.sign(this.plan.dis.length);
    if (edge) log.word(this.attacker, edge > 0 ? "Advantage" : "Disadvantage", edge > 0, null, "attack");
    if (cover?.bonus > 0) log.word(this.target, `${cover.name} +${cover.bonus}`, true, null, "defence");
    if (cover) log.because(`Armor Class ${cover.bonus > 0 ? "+" : ""}${cover.bonus}: ${cover.label}`);
    for (const uuid of this.plan.used) log.did(await act("removeEffect", { uuid }));
    return true;
  }

  /** A die that is not what it shows: Portent puts another in its place, Trance of Order counts 9 or less as 10. */
  fixDie(dice) {
    const face = dice.d20?.total ?? dice.dice?.[0]?.total,
      foretold = this.stance.find(c => c.rule.do.setDie)?.die;
    const now = foretold ?? Math.max(face, this.plan.lowest ?? 0);
    if (!Number.isFinite(face) || now === face) return;
    this.total += now - face;
    this.judge({ face: now, isCritical: now >= (dice.options.criticalSuccess ?? 20), isFumble: now === 1 });
    this.log.because(`The d20 counts as ${now}, not ${face}`);
  }
  /** Advantage and Disadvantage are gone: only the first die counts (Restore Balance). */
  flatten() {
    const results = this.dice.d20?.results ?? this.dice.dice?.[0]?.results ?? [],
      [first] = results,
      used = results.find(r => r.active !== false && !r.discarded) ?? first;
    if (!first) return;
    this.total += first.result - used.result;
    this.judge({
      face: first.result,
      isCritical: first.result >= (this.dice.options.criticalSuccess ?? 20),
      isFumble: first.result === 1
    });
  }

  async reroll(spec, c) {
    if (spec.mode === "flat") return this.flatten();
    const again = await new Roll(this.dice.formula.replace(/^\d*d20\S*/, "1d20")).evaluate();
    await show(again);
    const total = again.total + (spec.bonus ? await totalFor(c, spec.bonus) : 0);
    const better = spec.mode === "higher" ? total > this.total : total < this.total;
    if (spec.mode !== "replace" && !better) return;
    this.total = total;
    const face = again.dice[0]?.total;
    this.judge({ isCritical: face >= (this.dice.options.criticalSuccess ?? 20), isFumble: face === 1 });
  }

  /* Before the damage */

  /** Sanctuary: the attacker saves or loses the attack. */
  async warded() {
    const { target, attacker, activity, log } = this;
    const c = applicable(candidates({ self: target, other: attacker, activity }), "attacked").find(c => c.rule.do.ward);
    if (!c) return false;
    const origin = actorOf(c.ctx.origin),
      dc = c.src?.dc ?? origin?.system.attributes?.spell?.dc ?? 10;
    const save = await rollSave({ target: attacker, ability: c.rule.do.ward, dc, source: origin, log });
    const outcome = save?.success ? "can attack" : "must choose another target or lose the attack";
    log.note(`${c.name}: ${nameOf(attacker)} ${outcome} (${save?.total ?? "?"} vs DC ${dc})`, "hand");
    return !!save && !save.success;
  }

  /** Rules that act on a miss: Lucky, Precision Attack, Graze's cousins. */
  async tryAgain() {
    const roll = { ...this.facts, margin: Math.min(-1, this.facts.margin) };
    for (const c of await gather({ ...this.args, roll }, "miss", this.log)) {
      if (this.result.hit) break;
      const { reroll, bonus, turnToHit } = c.rule.do;
      await reconsider(c, this);
      if (reroll || bonus || turnToHit) {
        this.log.note(`${c.name}: ${this.total}, ${this.result.hit ? "now a hit" : "still a miss"}`, "rotate");
      }
      if (!this.result.hit) await refund(c, this.log);
      await perform(c, this.sceneFor(this.target), ROLL_ALREADY_DONE);
    }
  }

  /** Guided Strike, Bend Luck, Cosmic Omen: allies of the attacker turn a miss around. */
  async alliesTryAgain() {
    const { attacker, target, activity } = this,
      allies = alliesOf(attacker);
    const events = allies.map(self => ({
      when: "allyMissed",
      args: () => ({ self, other: target, activity, roll: { ...this.facts, margin: Math.min(-1, this.facts.margin) } }),
      allow: c => guards(self, attacker, c)
    }));
    const { turns, close } = gatherTogether(events, this.log);
    try {
      for (const [i, turn] of turns.entries())
        for (const c of await turn()) {
          await reconsider(c, this);
          this.log.note(
            `${nameOf(allies[i])}, ${c.name}: ${this.total}, ${this.result.hit ? "now a hit" : "still a miss"}`
          );
          if (this.result.hit) return;
        }
    } finally {
      close();
    }
  }
  /** Whoever answers any attack nearby, once it is over: Soul of Vengeance. */
  async witnessed() {
    if (this.extra || !game.combat?.started) return;
    const { attacker, target, log } = this;
    const events = othersOf(attacker).map(({ actor: self }) => ({
      when: "attackNearby",
      args: () => ({ self, other: attacker, roll: this.facts })
    }));
    for (const turn of gatherTogether(events, log).turns)
      for (const c of await turn()) await perform(c, { target: attacker, victim: target, log });
  }

  /** The target and its allies are asked together. The target's Reactions count first, then those of its allies. */
  async reactions() {
    const { target } = this;
    const helpers = alliesOf(target).filter(ally => ally !== this.attacker),
      everyone = [[target, "hitBy"], ...helpers.map(ally => [ally, "allyHitBy"])];
    const events = everyone.map(([self, when]) => ({
      when,
      args: () => this.argsAgainst(self),
      allow: c => when !== "allyHitBy" || guards(self, target, c)
    }));
    const { turns, close } = gatherTogether(events, this.log);
    try {
      for (const [i, turn] of turns.entries()) {
        await this.react(everyone[i][0], await turn());
        if (!this.result.hit) return;
      }
    } finally {
      close();
    }
  }
  async react(self, rules) {
    for (const c of rules) {
      await reconsider(c, this);
      if (c.rule.ask) {
        const less = c.rule.do.reduceDamage ? ` (−${this.reduce})` : "";
        this.log.note(`${nameOf(self)}: ${c.name}${less}`, "shield-halved", {
          mark: [self, c.name, true, null, "reaction"]
        });
      }
      await perform(c, { ...this.sceneFor(this.attacker), victim: this.target }, AFTER_REACTING);
      const { strike } = c.rule.do;
      if (strike)
        this.later.push(() => {
          // Glorious Defense strikes back only if the attack failed.
          if (!strike.onMiss || !this.result.hit) return perform(c, this.sceneFor(this.attacker), ["strike"]);
        });
      if (!this.result.hit) return;
    }
  }
  /** The event as the creature that may react sees it, with the roll as it stands now. */
  argsAgainst(self) {
    const { attacker, activity, mode, ability } = this;
    return { self, other: attacker, activity, roll: this.facts, mode, ability };
  }

  async redirected({ sizes, within = 5 }, c) {
    const { target, attacker, log } = this,
      mine = tokenOf(target),
      beside = alliesOf(target).filter(
        ally =>
          ally !== attacker &&
          sizes.includes(ally.system.traits?.size) &&
          distance(mine, tokenOf(ally)) <= within &&
          !ally.statuses?.has("dead")
      );
    if (!beside.length) return log.note(`${c.name}: nobody beside ${nameOf(target)} can take its place.`, "hand");
    const options = beside.map((ally, i) => ({ id: String(i), label: nameOf(ally), img: ally.img })),
      [picked] =
        beside.length > 1 ? await ask(target, { title: c.name, text: "Who takes the attack?", options }) : ["0"];
    const ally = beside[Number(picked ?? 0)],
      theirs = tokenOf(ally),
      [here, there] = [mine, theirs].map(({ x, y, elevation = 0 }) => ({ x, y, elevation }));
    log.did(await act("place", { token: mine.uuid, ...there }));
    log.did(await act("place", { token: theirs.uuid, ...here }));
    this.target = ally;
    this.raised = 0;
    this.judge();
    log.note(`${nameOf(target)} and ${nameOf(ally)} swap places (${c.name})`, "right-left", {
      mark: [target, "Swapped places"]
    });
  }
  /** Mirror Image: a d6 for each image left; any 3 or higher means an image is hit and destroyed. */
  async hitsImage(c, start) {
    // dnd5e makes one effect for each duplicate; an older or imported one stands for all of them.
    const each = /duplicate/i.test(c.effect.name ?? "");
    if (each && this.fooled) return false;
    this.fooled = each;
    const all = activeEffects(this.target).filter(e => /duplicate/i.test(e.name ?? "") && e.parent === c.effect.parent),
      left = each ? all.length : (c.effect.flags?.[ID]?.images ?? start),
      roll = await evaluate(`${left}d6`, {});
    if (!roll.dice[0]?.results?.some(die => die.result >= 3)) return false;
    const { uuid } = c.effect;
    this.log.did(await (each ? act("removeEffect", { uuid }) : act("charges", { uuid, key: "images", start })));
    return true;
  }

  /* After it */

  async landed() {
    const { target, log, mode, ability, result, halve, reduce } = this;
    const hit = new Hit(this),
      riders = [
        ...this.stance,
        ...this.gifts(),
        ...(await hit.riders()),
        ...(await gather({ ...this.args, roll: this.facts }, "hit", log)),
        ...this.shared()
      ];
    // Divine Smite and its like are spells of their own, cast at the hit.
    for (const c of riders.filter(c => c.rule.ask && c.item?.type === "spell"))
      if (await this.flow.countered?.(c)) riders.splice(riders.indexOf(c), 1);
    const table = result.critical ? await this.criticalTable() : null;
    if (table) riders.push(table);
    // Tactical Master: another mastery for this one attack.
    this.changed = riders.map(c => c.rule.do.mastery).find(Boolean);
    const { ammunition } = this.dice.options,
      // dnd5e leaves the ability modifier out of an off-hand attack's damage.
      hand = this.flow.usage?.arc?.noModifier ? "offhand" : mode;
    const { wards } = this,
      multiplier = await this.doubled(riders);
    const how = {
      critical: result.critical && !table,
      riders,
      mode: hand,
      ability,
      ammunition,
      halve,
      reduce,
      wards,
      multiplier
    };
    const dealt = (await hit.spares()) ? null : await this.flow.damage([target], how);
    if (reduce > 0 && dealt === 0) await this.sentBack();
    await hit.brings();
    await this.mastery("hit");
    for (const c of riders) await perform(c, this.sceneFor(target));
  }
  /** The house rule: a line of the table in place of double dice. Another module may bring its own through the hook. */
  async criticalTable() {
    const { attacker: actor, target, log, flow } = this,
      event = { actor, target, item: flow.item, rule: null };
    Hooks.callAll(`${ID}.criticalHit`, event);
    let { rule } = event;
    if (!rule) {
      const when = setting("critTable");
      if (when === "never") return null;
      if (when === "ask") {
        const options = [{ id: "table", label: "Roll on the critical hit table", img: flow.item.img }],
          text = "In place of double dice. No answer keeps the double dice.";
        if (!(await ask(actor, { title: `Critical hit: ${nameOf(target)}`, text, options })).length) return null;
      }
      const roll = await evaluate(`1d${CRITICAL_TABLE.length}`, {});
      await show(roll);
      rule = criticalRule(roll.total);
    }
    log.note(rule.label ?? "Critical hit table", "skull");
    const ctx = context({ ...this.args, roll: this.facts });
    return { identifier: "critical-table", name: rule.label ?? "Critical hit", rule, actor, item: flow.item, ctx };
  }
  /** Death Strike: the target saves, or takes double damage. */
  async doubled(riders) {
    const c = riders.find(c => c.rule.do.saveOrDouble);
    if (!c) return 1;
    const { target, log } = this,
      { ability, dcBest } = c.rule.do.saveOrDouble,
      dc = abilityDC(c.actor, dcBest);
    const save = await rollSave({ target, ability, dc, source: c.actor, log });
    if (save) log.save(target, ability, dc, save, ` (${c.name})`);
    return save && !save.success ? 2 : 1;
  }
  /** Deflect Attacks: nothing got through, so the target may turn it on someone. */
  async sentBack() {
    for (const c of await gather(this.argsAgainst(this.target), "deflected", this.log))
      await perform(c, this.sceneFor(this.attacker));
  }
  /** What the rule that granted this attack changes in it: the extra die of Riposte, the d4 of Pole Strike. */
  gifts() {
    const { add, replace } = this.flow.usage?.arc ?? {},
      changes = {};
    if (add) changes.addDamage = { formula: add.formula, type: "weapon" };
    if (replace) changes.replaceDamage = replace;
    if (!add && !replace) return [];
    const { attacker: actor, flow } = this,
      rule = { when: "hit", do: changes };
    return [
      { identifier: "extra", name: add?.label ?? flow.item.name, rule, actor, item: flow.item, ctx: context(this.args) }
    ];
  }
  /** Rules on a hit that come from an ally's aura: Crusader's Mantle. */
  shared() {
    const { self, ...about } = { ...this.args, roll: this.facts };
    return auras(self, about, "hit");
  }
  async missed() {
    const { target, attacker, activity, log, mode, ability } = this;
    if (this.halfOnMiss) await this.flow.damage([target], { multiplier: 0.5, mode, ability });
    await this.mastery("miss");
    const args = { self: target, other: attacker, activity, roll: this.facts, mode };
    for (const c of await gather(args, "missedBy", log)) await perform(c, this.sceneFor(attacker));
    await this.fumbled();
  }
  /** The other house rule: a natural 1 brings trouble to whoever rolled it. */
  async fumbled() {
    const { attacker: actor, log, flow } = this,
      who = setting("fumble");
    if (!this.natural?.isFumble || (who !== "all" && !(who === "characters" && actor.type === "character"))) return;
    const roll = await evaluate(`1d${FUMBLES.length}`, {});
    await show(roll);
    const { label, do: act } = FUMBLES[roll.total - 1] ?? FUMBLES[0];
    log.note(`Natural 1. ${label}`, "face-dizzy", { mark: [actor, label.split(":")[0], false, null, "attack"] });
    if (!act) return;
    const ctx = context({ ...this.args, roll: this.facts }),
      rule = { when: "hit", label, do: act };
    await perform({ identifier: "fumble-table", name: label, rule, actor, item: flow.item, ctx }, this.sceneFor(actor));
  }

  async wants(name) {
    const options = [{ id: "yes", label: name, img: this.flow.item.img }],
      asked = { title: `Hit: ${nameOf(this.target)}`, text: "Use the weapon's mastery?", options };
    return (await ask(this.attacker, asked)).length > 0;
  }
  /** The weapon's mastery is a rule like any other: "mastery-" and dnd5e's name for it. */
  async mastery(when) {
    const id = setting("masteries") && (this.changed ?? this.dice.options.mastery);
    if (!id) return;
    const identifier = `mastery-${id}`,
      name = CONFIG.DND5E.weaponMasteries?.[id]?.label ?? id;
    const ctx = context({ ...this.args, roll: this.facts }),
      mod = this.attacker.system.abilities?.[this.ability]?.mod ?? 0;
    const rules = book
      .get(identifier)
      .filter(rule => rule.holder === "mastery")
      .map(rule => ({ identifier, name, rule, ctx, mod, item: this.flow.item, actor: this.attacker }));
    const down = this.target.system.attributes?.hp?.value === 0;
    for (const c of applicable(rules, when, this.log.used(this.attacker), this.log.dropped(this.attacker))) {
      // Whoever just fell cannot be pushed or toppled, but Cleave goes on to the next.
      if (c.rule.do.strike ? this.extra : down) continue;
      if (OPTIONAL.includes(id) && setting("askMasteries") && !(await this.wants(name))) continue;
      await this.flow.remember(c);
      this.log.because(`Mastery: ${name}`);
      await perform(c, this.sceneFor(this.target));
    }
  }
}
/** Masteries that somebody may have a reason not to use. */
const OPTIONAL = ["push", "topple"];
/** A rule that already changed the roll still has these to do. */
const ROLL_ALREADY_DONE = ["consume", "effect", "damageOther", "burst", "mark", "note"];
/** What a reaction to a hit does beyond the roll. Extra attacks wait until this one is over. */
const AFTER_REACTING = [
  "effect",
  "status",
  "save",
  "damageOther",
  "tempHpOther",
  "mark",
  "consume",
  "useCharge",
  "teleport",
  "stride",
  "burst",
  "note"
];
