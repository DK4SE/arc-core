/** Which rules act at a moment: the automatic ones, plus the choices their owner makes and pays for. */
import { ID, book, setting } from "../shared.mjs";
import { clash, compatible, inOrder } from "../engine/agenda.mjs";
import { applicable, limitKey } from "../engine/rules.mjs";
import { act, wasUsed, markUsed, reactionReady, bonusReady } from "./authority.mjs";
import { askTogether } from "./prompts.mjs";
import { slots, itemNamed } from "./facts.mjs";
import { candidates } from "./candidates.mjs";
import { nameOf } from "./log.mjs";

const TITLES = {
  hit: "Hit!",
  miss: "Missed",
  hitBy: "You are hit",
  allyHitBy: "An ally is hit",
  missedBy: "They missed",
  damagedBy: "You took damage",
  selfSaveFailed: "Failed save",
  cast: "A spell is being cast",
  initiative: "Combat starts",
  casting: "Casting",
  aiming: "Before the attack",
  facing: "You are attacked",
  bracing: "Before you roll",
  damageRolled: "Damage rolled",
  allySaveFailed: "An ally failed a save",
  allyMissed: "An ally missed",
  allyDropped: "An ally goes down",
  attackNearby: "An attack nearby",
  saveNearby: "A save nearby",
  targetedBy: "A spell targets you",
  deflected: "Deflected!",
  otherTurnStart: "Start of another turn",
  otherTurnEnd: "End of another turn",
  turnStart: "Your turn",
  turnEnd: "End of your turn",
  used: "And then?",
  approached: "In reach",
  falling: "You fall",
  allyFalling: "An ally falls",
  kill: "Down they go",
  selfSaveMade: "Save made",
  checkFailed: "Failed check"
};
const TEXTS = {
  hit: name => `You hit ${name}. Add anything?`,
  miss: (name, roll) => `You missed ${name}${roll?.margin < 0 ? ` by ${-roll.margin}` : ""}.`,
  // Not with how much: whether a Reaction will help is part of the choice.
  hitBy: name => `${name} hits you. React?`,
  allyHitBy: name => `${name} hits your ally. React?`,
  missedBy: name => `${name} missed you.`,
  facing: name => `${name} is about to attack you.`,
  damageRolled: (name, roll) => `${roll?.damage ?? "?"} damage, with ${roll?.low ?? 0} low dice.`,
  allySaveFailed: () => "React?",
  allyMissed: (name, roll) => `Your ally missed ${name}${roll?.margin < 0 ? ` by ${-roll.margin}` : ""}. Help?`,
  approached: name => `${name} comes within your reach. React?`,
  allyFalling: name => `${name} is falling. React?`,
  allyDropped: () => "Your ally drops to 0 Hit Points. React?",
  attackNearby: name => `${name} made an attack. React?`,
  saveNearby: name => `${name} made its save. React?`,
  targetedBy: name => `${name} casts a spell on you. React?`,
  deflected: name => `The attack by ${name} deals no damage. Send it back?`,
  otherTurnStart: name => `${name} starts its turn.`,
  otherTurnEnd: name => `${name} ends its turn.`,
  selfSaveMade: () => "React?",
  checkFailed: (name, roll) => `Rolled ${roll?.total ?? "?"}, which is ${-(roll?.margin ?? 0)} short.`,
  damagedBy: name => `${name} damaged you.`,
  cast: name => `${name} is casting a spell.`
};
const COSTS = { reaction: "Reaction", bonus: "Bonus Action" };

export async function gather(args, when, log, { choose = true, allow } = {}) {
  const [turn] = gatherTogether([{ when, args: () => args, choose, allow }], log).turns;
  return turn();
}

/**
 * The same for several creatures at one moment. Everyone is asked at once; `turns` then settles them one by one, in order.
 * What an earlier creature did may have changed the facts, so each choice is checked again before it is paid for.
 * Call `close` when the rest no longer matters: open windows go away, and nothing is spent.
 * @param {Array<{when, args: Function, choose?: boolean, allow?: Function}>} events  `args` is read again at each step
 */
export function gatherTogether(events, log) {
  const matching = ({ when, args, allow = () => true }) => {
    const now = args(),
      dropped = log.dropped(now.self);
    const unready = dropped && (c => c.rule.when === when && dropped(c, when, "ITEM_NOT_READY"));
    return applicable(candidates({ ...now, unready }), when, log.used(now.self), dropped).filter(allow);
  };
  const asked = events.map(event => {
    const { self, other, roll } = event.args(),
      { when, choose = true } = event,
      found = matching(event);
    const asks = choose && mayChoose(self),
      options = asks ? found.filter(c => c.rule.ask && canPay(c)).flatMap(expand) : [];
    const why = !choose ? "NOT_ASKED" : asks ? "CANNOT_PAY" : "CHOICES_OFF",
      dropped = log.dropped(self);
    if (dropped) for (const c of found.filter(c => c.rule.ask && !(asks && canPay(c)))) dropped(c, when, why);
    options.forEach((o, i) => {
      o.id = String(i);
    });
    const title = `${nameOf(self)}: ${TITLES[when] ?? "Choose"}`,
      text = other ? (TEXTS[when]?.(nameOf(other), roll) ?? "") : "";
    return { event, actor: self, title, text, options, found };
  });
  const { answers, close } = askTogether(asked);
  timed(asked, answers, log.trace);
  const turns = asked.map(({ event, actor, options, found: first }, i) => async () => {
    // Alone and with nothing to wait for, nothing can have changed.
    const picked = await answers[i],
      found = options.length || events.length > 1 ? matching(event) : first,
      still = new Set(found.map(sameRule));
    const chosen = options.filter(o => picked.includes(o.id)),
      wanted = chosen.filter(o => still.has(sameRule(o))),
      dropped = log.dropped(actor);
    if (dropped)
      for (const o of options.filter(o => !wanted.includes(o)))
        dropped(o, event.when, chosen.includes(o) ? "NO_LONGER_VALID" : "DECLINED");
    return settle(actor, found, wanted, log);
  });
  return { turns, close };
}
/** How long the slowest answer took: that is how long the action waited for people. */
function timed(asked, answers, trace) {
  if (!trace) return;
  const began = performance.now();
  let slowest = 0;
  for (const [i, { options }] of asked.entries())
    if (options.length)
      answers[i].then(() => {
        const ms = performance.now() - began;
        trace.waited += ms - slowest;
        slowest = ms;
      });
}
const sameRule = c => [c.identifier, c.item?.uuid, c.effect?.uuid, JSON.stringify(c.rule)].join("|");

/** Pay for the choices, add the automatic rules, and remember both. */
async function settle(self, found, wanted, log) {
  const auto = found.filter(c => !c.rule.ask && (!c.rule.spend || canPay(c))),
    chosen = await payFor(wanted, auto, log),
    dropped = log.dropped(self);
  // Choices first: Cunning Strike must take its dice before Sneak Attack rolls.
  const together = compatible([...chosen, ...auto], (c, code, detail) => dropped?.(c, c.rule.when, code, detail), {
    decided: true
  });
  for (const c of together) if (!c.rule.ask && c.rule.spend) await pay(c, log);
  const active = inOrder(together);
  for (const c of active) {
    await log.remember(self, c);
    log.because(book.cite(c.name, c.identifier), nameOf(self));
  }
  return active;
}

function mayChoose(actor) {
  const mode = setting("reactions");
  return mode === "all" || (mode === "players" && actor.hasPlayerOwner);
}

async function payFor(wanted, auto, log) {
  const chosen = [],
    taken = {};
  for (const option of wanted) {
    if (!canPay(option) || chosen.some(other => clash(option, other))) continue;
    // Nothing is paid for something that could not act.
    const needs = [option.rule.requires ?? []].flat();
    if (!needs.every(id => [...wanted, ...auto].some(c => c.identifier === id))) continue;
    const keys = exclusive(option);
    if (keys.some(k => (taken[k] ?? 0) >= (k === option.rule.group ? picksOf(option) : 1))) continue;
    for (const k of keys) taken[k] = (taken[k] ?? 0) + 1;
    if (await pay(option, log)) chosen.push(option);
  }
  return chosen;
}
/** How many options of its group a creature may take together: one, unless a feature says more. */
const picksOf = ({ actor, rule }) =>
  Math.max(
    1,
    ...applicable(candidates({ self: actor }), "choosing")
      .map(c => c.rule.do.pickMore)
      .filter(more => more?.group === rule.group)
      .map(more => more.count)
  );
/** One Reaction, one Bonus Action, one maneuver, one of each group, one slot level per rule. */
const exclusive = ({ rule, slot, die, identifier }) =>
  [
    rule.cost,
    rule.group,
    rule.spend?.item === "combat-superiority" ? "maneuver" : null,
    slot || die ? identifier : null
  ].filter(Boolean);

/* Paying */

/** Where an item keeps its uses: on itself, or on one of its activities (`named`, when several have their own). */
export function pool(item, named) {
  if (named) {
    const own = item?.system?.activities?.find?.(a => a.name === named && Number(a.uses?.max) > 0);
    return own ? { left: own.uses.value, path: `system.activities.${own.id}.uses.spent` } : null;
  }
  const uses = item?.system?.uses;
  if (Number(uses?.max) > 0) return { left: uses.value, path: "system.uses.spent" };
  const activity = item?.system?.activities?.find?.(a => Number(a.uses?.max) > 0);
  return activity ? { left: activity.uses.value, path: `system.activities.${activity.id}.uses.spent` } : null;
}

/** Dice rolled after the last Long Rest and still unused (Portent). */
const storedDice = item => item?.flags?.[ID]?.dice ?? [];
/** A feature that pays this once: Relentless, Arcane Apotheosis. */
const waiver = ({ rule, actor }) =>
  rule.spend?.item
    ? applicable(candidates({ self: actor }), "paying", key => wasUsed(actor, key)).find(
        ({
          item,
          rule: {
            spend,
            do: { waive }
          }
        }) =>
          !(spend?.uses && !(pool(item)?.left > 0)) &&
          (waive?.group ? waive.group === rule.group : [rule.spend.item].flat().includes(waive?.item))
      )
    : null;

/** Has it what the rule costs? */
export function canPay(c) {
  const { rule, item, actor } = c;
  if (rule.cost === "reaction" && !reactionReady(actor)) return false;
  if (rule.cost === "bonus" && !bonusReady(actor)) return false;
  const price = rule.spend;
  if (!price || (price.unlessPaid && c.ctx.activity?.pays)) return true;
  if (price.die) return storedDice(item).length > 0;
  if (price.slot) return slots(actor, price.slot, price).length > 0;
  if (price.inspiration) return !!actor.system.attributes?.inspiration;
  if (price.spell) return true; // castable() already checked it
  const holder = price.item ? itemNamed(actor, price.item) : item;
  if (!holder) return false;
  const uses = pool(holder, price.activity);
  return uses ? uses.left >= Math.max(1, price.amount ?? 1) || !!waiver(c) : !price.item;
}

/** One option for each way to pay: a rule that spends a slot is offered once per slot level. */
function expand(c) {
  const price = c.rule.spend;
  if (price?.slot)
    return slots(c.actor, price.slot, price)
      .slice(0, 5)
      .map(slot => ({ ...c, slot, label: `${c.name} (level ${slot.level} slot)`, hint: `${slot.value} left` }));
  if (price?.die) return storedDice(c.item).map(die => ({ ...c, die, label: `${c.name}: ${die}` }));
  const holder = price?.item ? itemNamed(c.actor, price.item) : price?.uses || price?.activity ? c.item : null,
    uses = pool(holder, price?.activity);
  const hint = [
    COSTS[c.rule.cost],
    price?.amount > 1 ? `costs ${price.amount}` : null,
    uses ? `${uses.left} left` : null,
    price?.spell && c.item.system.level ? "uses a spell slot" : null
  ];
  return [{ ...c, label: c.name, hint: hint.filter(Boolean).join(", ") }];
}

async function pay(c, log) {
  const { rule, actor, item } = c,
    price = rule.spend;
  if (rule.cost) log.did(await markUsed(actor, rule.cost));
  // `use` pays by using the item itself.
  if (!price || rule.do.use || (price.unlessPaid && c.ctx.activity?.pays)) return true;
  if (price.die) return payDie(c, log);
  const free = waiver(c);
  if (free) {
    log.did(await markUsed(actor, limitKey(free.identifier, free.rule, free.ctx)));
    if (free.rule.spend?.uses) await spendUses(free.item, 1, log);
    log.because(`${c.name} is free: ${free.name}`);
    c.freeDie = free.rule.do.waive.die;
    return true;
  }
  if (price.inspiration) return !!log.did(await act("inspiration", { actor: actor.uuid }));
  if (price.slot || price.spell) return paySpell(c, log);
  const holder = price.item ? itemNamed(actor, price.item) : item;
  if (isStale(await spendUses(holder, price.amount ?? 1, log, price.activity))) return false;
  c.paid = { holder, amount: price.amount ?? 1, activity: price.activity };
  return true;
}
/** Some dice are only gone when they turned the failure around: Peerless Skill, Tactical Mind. */
export async function refund(c, log) {
  if (!c.rule.do.refund || !c.paid) return;
  await spendUses(c.paid.holder, -c.paid.amount, log, c.paid.activity);
  log.note(`${c.name} was not enough, so it is not spent`, "rotate-left");
  c.paid = null;
}
async function payDie({ item, die }, log) {
  const left = [...storedDice(item)],
    at = left.indexOf(die);
  if (at < 0) return false;
  left.splice(at, 1);
  const done = log.did(await act("dice", { uuid: item.uuid, dice: left, expect: storedDice(item) }));
  return !!done && !isStale(done);
}
async function paySpell(c, log) {
  const { actor, item } = c;
  const free = c.rule.spend.spell && (item.system.level === 0 || pool(item)?.left > 0);
  if (free) {
    return !isStale(await spendUses(item, 1, log));
  }
  c.slot ??= slots(actor, item.system.level)[0];
  log.did(await markUsed(actor, "slot"));
  return !!log.did(await act("slot", { actor: actor.uuid, key: c.slot?.key }));
}
/** Somebody else was faster, and used the last one. */
const isStale = done => done?.why === "STALE";
export async function spendUses(item, amount, log, named) {
  const uses = pool(item, named);
  return uses ? log.did(await act("item", { uuid: item.uuid, path: uses.path, delta: amount })) : null;
}
