/** What an activity needs as targets, and how good a target is. No drawing and no mouse here. */
import { setting } from "../shared.mjs";
import { apart } from "./planes.mjs";
import { applicable } from "../engine/rules.mjs";
import { hitChance, critChance, average } from "../engine/path.mjs";
import { CREATURES, distance, forItself, hasArea, handPicked, tokenOf, sees, rollData, takesHold } from "./facts.mjs";
import { candidates } from "./candidates.mjs";
import { canPay } from "./choices.mjs";
import { attackPlan } from "./attack.mjs";
import { totalFor } from "./formulas.mjs";
import { walled } from "./sight.mjs";
import { coverBetween, coverEffect, ignoresCover } from "./cover.mjs";
import { bestSave, saveBonus } from "./saves.mjs";
import { onlyWords } from "./demands.mjs";
import { filled, savesOf, saysWhom } from "./traits.mjs";
import { onlyFor } from "../engine/plans.mjs";
import { strip } from "../engine/reader.mjs";

const AIMED = ["attack", "save", "damage", "heal"];

/** Could this use need targets? An area chooses its own; a utility that names no creature has nothing to aim at. */
export function mayNeed(activity) {
  const { type, target, range } = activity,
    affects = target?.affects?.type;
  if (takesHold(activity)) return true;
  const said = saysWhom(activity);
  if (said) return !(said.around || said.held);
  if (hasArea(activity) || forItself(activity) || (range?.units === "self" && !handPicked(activity))) return false;
  return AIMED.includes(type) || (type === "utility" && (CREATURES.includes(affects) || !!onlyWords(activity)));
}
/**
 * How many targets does it need?
 * @returns {Promise<{count, repeat}|null>}  `repeat`: the same creature can be picked again (beams, darts)
 */
export async function need(activity, levels = {}) {
  if (!mayNeed(activity)) return null;
  const rules = candidates({ self: activity.actor, activity, usedItem: activity.item });
  const beams = applicable(rules, "used").find(c => c.rule.do.projectiles);
  if (beams) return { count: await totalFor(beams, beams.rule.do.projectiles, levels), repeat: true };
  // Healing that is shared out: as many as the caster wants.
  if (applicable(rules, "damage").some(c => c.rule.do.share)) return { count: 12, repeat: false };
  const { template, affects } = activity.target ?? {},
    several = saysWhom(activity)?.count ?? (template?.type ? 12 : 1);
  return { count: activity.type === "attack" ? 1 : Number(affects?.count) || several, repeat: false };
}

/** { near, far, melee } in feet. Touch and unknown ranges count as reach. */
export function rangeOf(activity, mode) {
  const range = plainRange(activity, mode);
  if (activity.item.type !== "spell" || !Number.isFinite(range.near) || !distant(activity)) return range;
  return { ...range, far: activity.range?.units === "touch" ? 30 : range.far * 2 };
}
/** Distant Spell, while there is a point left for it. */
const distant = activity =>
  applicable(candidates({ self: activity.actor, activity }), "measuring").some(c => c.rule.do.distant && canPay(c));
function plainRange(activity, mode) {
  const { item } = activity,
    own = activity.range ?? {},
    weapon = item.system.range ?? {},
    units = own.units ?? weapon.units;
  const feet = value => (Number(value) || 0) / (["m", "meter"].includes(units) ? 0.3 : 1);
  if (mode?.startsWith("thrown") && weapon.value) {
    return { near: feet(weapon.value), far: feet(weapon.long || weapon.value), melee: false };
  }
  if (activity.attack?.type?.value === "melee" || own.units === "touch") {
    const reach = feet(weapon.reach || own.reach) || 5;
    return { near: reach, far: reach, melee: true };
  }
  const said = saysWhom(activity);
  if (said) {
    const near = said.feet ?? said.around ?? Infinity;
    return { near, far: near, melee: false };
  }
  if (own.units === "self" && handPicked(activity)) {
    const { size, units: scale } = activity.target.template,
      near = (Number(size) || 5) / (["m", "meter"].includes(scale) ? 0.3 : 1);
    return { near, far: near, melee: false };
  }
  if (["any", "spec", ""].includes(own.units ?? "") && !weapon.value)
    return { near: Infinity, far: Infinity, melee: false };
  const isWeapon = item.type === "weapon",
    near = (feet((isWeapon && weapon.value) || own.value) || 5) + farther(activity, feet(own.value));
  return { near, far: Math.max(near, isWeapon ? feet(weapon.long) : 0), melee: false };
}

/** Feet that a feature adds to the range of a spell: Eldritch Spear. Only where it is 10 feet or more. */
function farther(activity, now) {
  if (activity.item.type !== "spell" || now < 10) return 0;
  return applicable(candidates({ self: activity.actor, activity }), "measuring").reduce((sum, c) => {
    const formula = Roll.replaceFormulaData(String(c.rule.do.farther ?? 0), rollData(c.actor, c.item), {
      missing: "0"
    });
    return sum + (Number(Roll.safeEval(formula)) || 0);
  }, 0);
}

/**
 * Everything the preview shows about one target. `feet`: judge it from this distance, as if already there.
 * `free`: outside combat the range stops nobody.
 */
export function judge(activity, target, { feet: from = null, mode, free = false } = {}) {
  const me = tokenOf(activity.actor),
    range = rangeOf(activity, mode),
    feet = from ?? distance(me, target);
  const plan = activity.type === "attack" ? attackPlan({ activity, target: target.actor, feet: from, mode }) : null;
  const reason = whyNot(activity, me, target, { feet, far: free ? Infinity : range.far, there: from !== null }),
    unseen = plan?.ctx.sees === false;
  return {
    feet: Math.round(feet),
    reason,
    melee: range.melee,
    state: reason ? "blocked" : unseen ? "unseen" : feet > range.near ? "far" : "clear",
    chance: null,
    crit: null,
    ac: null,
    ...(plan
      ? attackOdds(activity, target.actor, plan)
      : activity.type === "save"
        ? saveOdds(activity, target.actor, from === null ? coverBetween(me, target) : null)
        : {})
  };
}
function whyNot(activity, me, target, { feet, far, there }) {
  if (activity.type === "attack" && me === target) return "Not yourself";
  if (feet > far) return "Out of range";
  if (apart(activity.actor, target.actor)) return "On another plane";
  // Whoever walks up to it first goes around the wall.
  if (!there && walled(me, target)) return "Behind a wall";
  if (mustSee(activity) && me !== target && !sees(me, target)) return "It cannot see the target";
  return wrongKind(activity, me, target);
}
/** Many spells say "a creature that you can see". An attack roll works without: it has Disadvantage. */
const mustSee = ({ type, isSpell, item }) =>
  isSpell &&
  type !== "attack" &&
  /(?:creatures?|targets?|humanoids?|beasts?|one)\b[^.]{0,40}? (?:that )?you can see/i.test(
    String(item.system.description?.value ?? "").replace(/<[^>]+>/g, "")
  );
function attackOdds(activity, target, { adv, dis, bonus, autoCrit, cover }) {
  const ac = (target.system.attributes?.ac?.value ?? 10) + (cover?.bonus ?? 0),
    base = average(activity.labels?.modifier);
  if (!Number.isFinite(base)) return { ac, adv, dis, cover };
  const total = bonus.reduce((n, b) => n + (average(b.formula) ?? 0), base);
  const wide = Number(setting("critMargin")) || 0,
    natural = activity.criticalThreshold ?? 20,
    // The house rule: the die that beats the Armor Class by that much.
    critical = wide ? Math.max(2, Math.min(natural, ac + wide - total)) : natural;
  const odds = { advantage: adv.length > 0, disadvantage: dis.length > 0, critical: natural };
  const chance = hitChance({ ...odds, bonus: total, ac });
  return { ac, adv, dis, cover, chance, crit: critChance({ ...odds, critical, always: autoCrit, hit: chance }) };
}
/** The chance that the target fails. */
function saveOdds(activity, target, behind) {
  const { save, item } = activity;
  const ability = bestSave(target, savesOf(activity)),
    cover = behind && ability === "dex" ? coverEffect(behind, target, ignoresCover(item)) : null,
    best = saveBonus(target, ability) + (cover?.bonus ?? 0);
  return save.dc?.value ? { cover, chance: Math.min(100, Math.max(0, (save.dc.value - best - 1) * 5)) } : {};
}
function wrongKind(activity, me, target) {
  const type = activity.target?.affects?.type;
  if (type === "ally" && me && target.disposition !== me.disposition) return "Allies only";
  if (type === "enemy" && me && target.disposition === me.disposition) return "Enemies only";
  return me === target ? null : wrongState(activity, me, target);
}
/** "One creature Grappled by the chuul." The text of a monster says it, its data does not. */
function wrongState({ type, item, actor }, me, target) {
  if (type !== "save" || item?.type !== "feat" || actor?.type !== "npc" || !setting("textReader")) return null;
  const asks = onlyFor(strip(filled(item)));
  if (!asks) return null;
  const { system, statuses } = target.actor;
  if (asks.down) return system.attributes?.hp?.value > 0 ? "It still has Hit Points" : null;
  if (asks.statuses.some(s => statuses?.has(s)) || (asks.willing && target.disposition === me?.disposition))
    return null;
  return `It is not ${asks.statuses.map(s => s[0].toUpperCase() + s.slice(1)).join(" or ")}`;
}
const activitiesOf = item => [...(item.system.activities ?? [])];
const attacksOf = item => activitiesOf(item).filter(a => a.type === "attack");
const inHand = item => item.type === "weapon" && item.system.equipped !== false && item.system.quantity !== 0;
const weaponsOf = actor => [...(actor?.items ?? [])].filter(inHand);

export const unarmedAttack = actor =>
  [...(actor?.items ?? [])].flatMap(attacksOf).find(a => a.attack?.type?.classification === "unarmed") ?? null;

/** The attack a click makes: the last weapon used, else the equipped one that suits the distance, else an unarmed strike. */
export function basicAttack(actor, target) {
  const list = weaponsOf(actor)
    .map(item => attacksOf(item)[0])
    .filter(Boolean);
  if (!list.length) return unarmedAttack(actor);
  const last = lastUsed.get(actor.uuid),
    feet = target ? distance(tokenOf(actor), target) : 5;
  const near = list.filter(a => rangeOf(a).near >= feet),
    melee = a => rangeOf(a).melee;
  return list.find(a => a.item.id === last) ?? near.find(melee) ?? list.find(melee) ?? near[0] ?? list[0];
}
/** Every weapon attack a creature can make now, thrown ones apart. [{ activity, mode, kind, name }] */
export function weaponAttacks(actor) {
  return weaponsOf(actor).flatMap(item =>
    attacksOf(item).flatMap((activity, i, all) => {
      const name = all.length > 1 && activity.name ? `${item.name} (${activity.name})` : item.name;
      if (activity.attack?.type?.value === "ranged") return [{ activity, kind: "shoot", name }];
      const thrown = item.system.properties?.has?.("thr") ? [{ activity, mode: "thrown", kind: "throw", name }] : [];
      return [{ activity, kind: "attack", name }, ...thrown];
    })
  );
}
const lastUsed = new Map();
export function remember({ type, item, actor }) {
  if (type === "attack" && item.type === "weapon") lastUsed.set(actor.uuid, item.id);
}

export function isEnemy(me, other) {
  const actor = other?.actor;
  if (!actor || other === me || other.disposition === me.disposition || actor.statuses?.has("dead")) return false;
  return (actor.system.attributes?.hp?.value ?? 1) > 0 || actor.type === "character";
}
