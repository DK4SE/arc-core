/**
 * Conditions: every "if" a rule can use. Pure functions over a plain context, so they run in tests without Foundry.
 *
 * Context: { self, other, origin, activity, roll, combat, distance, allies, sees }
 *   self   the creature that holds the rule; other = the creature on the other side of the event (may be null)
 *   holder the creature an aura comes from (only for auras)
 *   allies allies of `self` on the scene: [{ uuid, toSelf, toOther, incapacitated }]
 */
export const SIZES = ["tiny", "sm", "med", "lg", "huge", "grg"];
/** These bring a creature's Speed to 0. */
export const HELD = ["grappled", "restrained", "paralyzed", "petrified", "unconscious"];
/** A creature with one of these takes no actions or Reactions. */
export const CANNOT_ACT = ["incapacitated", "unconscious", "dead", "paralyzed", "stunned", "petrified"];
/** Paralyzed, Stunned and the like are Incapacitated too, also where an effect names only the first. */
const statusesOf = who => {
  const all = [...(who?.statuses ?? [])];
  return all.some(s => CANNOT_ACT.includes(s)) ? [...all, "incapacitated"] : all;
};
const ABILITIES = {
  str: "strength",
  dex: "dexterity",
  con: "constitution",
  int: "intelligence",
  wis: "wisdom",
  cha: "charisma"
};
const list = v => (Array.isArray(v) ? v : [v]);
const some = (wanted, have) => list(wanted).some(v => (have?.has ? have.has(v) : have?.includes?.(v)));
const has = (text, part) => (text ?? "").toLowerCase().includes(String(part).toLowerCase());
const flag = fn => ({ type: "boolean", test: (v, c) => !!fn(c) === !!v });
const oneOf = (type, fn) => ({ type, test: (v, c) => some(v, fn(c) ?? []) });
const feet = fn => ({
  type: "number",
  test: (v, c) => {
    const d = fn(c);
    return Number.isFinite(d) && d <= v;
  }
});
const near = (c, key, range) =>
  (c.allies ?? []).some(a => !a.incapacitated && a.uuid !== c.other?.uuid && a[key] <= range);
const effect = (who, c, id) => (c[who]?.effects ?? []).filter(e => list(id).includes(e.identifier));

export const CONDITIONS = {
  // The roll
  advantage: flag(c => c.roll?.advantage && !c.roll?.disadvantage),
  disadvantage: flag(c => c.roll?.disadvantage && !c.roll?.advantage),
  critical: flag(c => c.roll?.critical),
  /** "When you roll a 20 on the d20": not every Critical Hit is one. */
  natural20: flag(c => c.roll?.natural20),
  missedByAtMost: {
    type: "number",
    test: (v, c) => Number.isFinite(c.roll?.margin) && c.roll.margin < 0 && -c.roll.margin <= v
  },
  hitByAtMost: {
    type: "number",
    test: (v, c) => !c.roll?.critical && Number.isFinite(c.roll?.margin) && c.roll.margin < v
  },
  matchingDice: flag(c => c.roll?.match),
  saved: flag(c => c.roll?.success),
  opportunityAttack: flag(c => c.roll?.opportunity),
  /** Is a target farther away than the spell reaches by itself? */
  beyondRange: flag(c => c.roll?.beyond),
  /** The mastery of the weapon in use, when its wielder may use it. */
  mastery: oneOf("list", c => (c.roll?.mastery ? [c.roll.mastery] : [])),
  usesMastery: flag(c => c.roll?.mastery),
  proficient: flag(c => c.roll?.proficient),
  /** The skill of the check, as dnd5e shortens it: "ste", "prc". */
  skill: oneOf("list", c => (c.roll?.skill ? [c.roll.skill] : [])),
  lowDice: flag(c => c.roll?.low > 0),
  slotAtMost: { type: "number", test: (v, c) => c.roll?.slotLevel > 0 && c.roll.slotLevel <= v },
  takenType: oneOf("list", c => c.roll?.types),
  saveAbility: oneOf("list", c => (c.roll?.ability ? [c.roll.ability] : [])),
  againstStatus: oneOf("statuses", c => c.roll?.statuses),
  againstSpell: flag(c => c.activity?.spell || c.roll?.magic),
  // What is being used
  attack: flag(c => c.activity?.type === "attack"),
  forcesSave: flag(c => c.activity?.type === "save"),
  /** A successful save against it still means half the damage. */
  halvesOnSave: flag(c => c.activity?.halves),
  dealsDamage: flag(c => c.activity?.damageTypes?.length),
  /** An enchantment on the item in use: the poison on a Dagger of Venom. */
  enchanted: { type: "text", test: (v, c) => (c.activity?.enchanted ?? []).some(name => has(name, v)) },
  activityName: { type: "text", test: (v, c) => has(c.activity?.activityName, v) },
  itemName: { type: "text", test: (v, c) => has(c.activity?.name, v) },
  weapon: flag(c => c.activity?.weapon),
  unarmed: flag(c => c.activity?.unarmed),
  spell: flag(c => c.activity?.spell),
  cantrip: flag(c => c.activity?.spell && c.activity.level === 0),
  melee: flag(c => c.activity?.melee),
  ranged: flag(c => c.activity?.ranged),
  property: oneOf("list", c => c.activity?.properties),
  usesAbility: oneOf("list", c => (c.activity?.ability ? [c.activity.ability] : [])),
  damageType: oneOf("list", c => c.activity?.damageTypes),
  item: oneOf("identifier", c => (c.activity?.identifier ? [c.activity.identifier] : [])),
  spellClass: oneOf("list", c => (c.activity?.spellClass ? [c.activity.spellClass] : [])),
  school: oneOf("list", c => (c.activity?.school ? [c.activity.school] : [])),
  thrown: flag(c => c.activity?.thrown),
  twoHanded: flag(c => c.activity?.twoHanded),
  healing: flag(c => c.activity?.type === "heal"),
  longRange: flag(c => c.activity?.range && c.distance > c.activity.range),
  lowScore: flag(c => c.activity?.lowScore),
  slotSpell: flag(c => c.activity?.slotSpell),
  /** Its use costs uses or points of something. */
  paysUses: flag(c => c.activity?.pays),
  /** Its damage formula has an ability modifier of its own. */
  addsAbility: flag(c => c.activity?.addsAbility),
  /** The level it is cast at, cantrips included. */
  spellAtMost: { type: "number", test: (v, c) => !!c.activity?.spell && c.activity.level + c.activity.scaling <= v },
  /** Charges or slot levels spent beyond the first. */
  spentBeyond: { type: "number", test: (v, c) => (c.activity?.scaling ?? 0) >= v },
  cost: oneOf("list", c => (c.activity?.cost ? [c.activity.cost] : [])),
  // The holder
  effectName: { type: "text", test: (v, c) => (c.effectName ?? "").toLowerCase().includes(String(v).toLowerCase()) },
  originHas: oneOf("identifier", c => c.originFeatures),
  /** Does the effect name the damage it is about, as in "Fire Protection"? */
  effectNamesType: flag(c => (c.roll?.types ?? []).some(t => has(c.effectName, t))),
  /** Does the effect name the ability of the save at hand, as in "Hexed Strength"? */
  effectNamesAbility: flag(c => has(c.effectName, ABILITIES[c.roll?.ability] ?? "?")),
  bareEffect: flag(c => c.bareEffect),
  holderEffect: oneOf("identifier", c => c.holder?.effects?.flatMap(e => [e.identifier, e.name])),
  selfIsHolder: flag(c => c.holder && c.self?.uuid === c.holder.uuid),
  otherIsHolder: flag(c => c.holder && c.other?.uuid === c.holder.uuid),
  /** Does the activity being used apply an effect of its own? Then a rule need not make one. */
  bringsEffect: flag(c => c.activity?.brings),
  concentratingOn: oneOf("identifier", c => c.self?.concentrating),
  carriesEffect: flag(c => c.carriesEffect),
  /** What was picked with the item, or its name says: the damage type of Elemental Affinity. */
  chose: oneOf("list", c => c.chosen),
  /** Has the item itself been used since its uses last came back? */
  usesSpent: flag(c => c.usesSpent),
  selfHas: oneOf("identifier", c => c.self?.features),
  /** Wears it, attuned if it asks for that. */
  selfWears: oneOf("identifier", c => c.self?.wears),
  /** Something clings to it. */
  clungTo: flag(c => c.self?.effects?.some(e => e.part === "attached")),
  /** It holds somebody who takes half of its damage. */
  sharesDamage: flag(c => c.self?.shares),
  selfStatus: oneOf("statuses", c => statusesOf(c.self)),
  selfEffect: { type: "identifier", test: (v, c) => effect("self", c, v).length > 0 },
  /** The light it stands in: "bright", "dim", "dark", "magical", or "sun" on a scene that the GM marked. */
  selfLight: oneOf("list", c => (c.self?.light ? [c.self.light] : [])),
  selfWounded: flag(c => c.self?.hp < c.self?.maxHp),
  selfDown: flag(c => c.self?.hp <= 0),
  selfBloodied: flag(c => c.self?.hp <= c.self?.maxHp / 2),
  selfResists: oneOf("list", c => c.self?.shrugs),
  selfArmor: oneOf("list", c => [c.self?.armor ?? "none"]),
  unarmored: flag(c => c.self && !c.self.armor && !c.self.shield),
  /** Wears armor it has no training with. */
  untrainedArmor: flag(c => c.self?.untrainedArmor),
  emptyHanded: flag(c => c.self && !c.self.weapons && !c.self.shield),
  oneWeapon: flag(c => c.self?.weapons === 1),
  selfShield: flag(c => c.self?.shield),
  selfUnderwater: flag(c => c.self?.underwater),
  selfSwims: flag(c => c.self?.swims),
  selfTempHp: flag(c => c.self?.tempHp > 0),
  classLevel: { type: "object", test: (v, c) => Object.entries(v).every(([k, n]) => (c.self?.classes?.[k] ?? 0) >= n) },
  spent: oneOf("list", c => c.spent),
  spentLastTurn: oneOf("list", c => c.spentBefore),
  enemyInMelee: flag(c => c.enemyInMelee),
  enemyGrappled: flag(c => c.enemyGrappled),
  ownTurn: flag(c => c.combat?.ownTurn),
  firstRound: flag(c => c.combat?.round === 1),
  inCombat: flag(c => c.combat?.active),
  // The other creature
  otherType: oneOf("list", c => (c.other?.type ? [c.other.type] : [])),
  selfType: oneOf("list", c => (c.self?.type ? [c.self.type] : [])),
  otherStatus: oneOf("statuses", c => statusesOf(c.other)),
  /** Its Speed is 0. */
  selfStill: flag(c => c.self?.still),
  otherStill: flag(c => c.other?.still),
  otherUnderwater: flag(c => c.other?.underwater),
  /** Resistance or Immunity to one of these. */
  otherShrugs: oneOf("list", c => c.other?.shrugs),
  /** The same for everything the attack itself deals. */
  otherShrugsIt: flag(
    c => c.activity?.damageTypes?.length && c.activity.damageTypes.every(t => c.other?.shrugs?.includes(t))
  ),
  otherEffect: { type: "identifier", test: (v, c) => effect("other", c, v).length > 0 },
  otherEffectMine: { type: "identifier", test: (v, c) => effect("other", c, v).some(e => e.origin === c.self?.uuid) },
  /** The same the other way round: this one has it from the other creature. */
  selfEffectTheirs: { type: "identifier", test: (v, c) => effect("self", c, v).some(e => e.origin === c.other?.uuid) },
  /** The one whose aura it is has already failed to harm it, or another of its kind has: "immune to this ghast's Stench". */
  sparedByHolder: {
    type: "identifier",
    test: (v, c) =>
      effect("self", c, v).some(e => e.origin === c.holder?.uuid || (e.part && e.part === c.holder?.breed))
  },
  /** A condition that comes from an effect of the holder's own. */
  otherStatusMine: oneOf("statuses", c =>
    (c.other?.effects ?? []).filter(e => e.origin === c.self?.uuid).flatMap(e => e.statuses ?? [])
  ),
  otherMaxSize: { type: "size", test: (v, c) => (c.other?.size ?? 2) <= SIZES.indexOf(v) },
  otherSizeAbove: { type: "number", test: (v, c) => (c.other?.size ?? 2) - (c.self?.size ?? 2) <= v },
  otherNamed: { type: "text", test: (v, c) => list(v).some(name => has(c.other?.name, name)) },
  otherWounded: flag(c => c.other && c.other.hp < c.other.maxHp),
  otherBloodied: flag(c => c.other && c.other.hp <= c.other.maxHp / 2),
  otherMaxHp: { type: "number", test: (v, c) => (c.other?.hp ?? Infinity) <= v },
  otherNotActed: flag(c => c.combat?.active && c.combat.otherActed === false),
  otherIsOrigin: flag(c => c.origin && c.other?.uuid === c.origin),
  otherOnOriginSide: flag(c => c.other && c.other.side === c.originSide),
  /** The one it has attached itself to: a darkmantle, a stirge. */
  clingsToOther: flag(c => c.other?.effects?.some(e => e.part === "attached" && e.origin === c.self?.uuid)),
  otherIsSelf: flag(c => c.other?.uuid === c.self?.uuid),
  hostile: flag(c => c.other && c.other.side !== c.self?.side),
  // Space
  otherWithin: feet(c => c.distance),
  otherInReach: flag(c => c.distance <= (c.self?.reach ?? 5)),
  otherBeyond: { type: "number", test: (v, c) => c.distance > v },
  allyNearOther: { type: "number", test: (v, c) => near(c, "toOther", v) },
  allyNearSelf: { type: "number", test: (v, c) => near(c, "toSelf", v) },
  /** The creature that gave the effect is still this near. */
  originWithin: feet(c => (c.allies ?? []).find(a => a.uuid === c.origin)?.toSelf),
  /** A wall stands between it and the creature that gave the effect: no line of sight. */
  originOutOfSight: flag(c => c.outOfSight?.()),
  sees: flag(c => c.sees !== false),
  seen: flag(c => c.seenByOther !== false),
  /** The other one perceives it with Blindsight or Truesight, which illusions do not fool. */
  pierced: flag(c => c.pierced)
};

/** Is every condition of `cond` met? Unknown keys never pass: a rule that is not fully understood must not apply. */
export function check(cond, ctx) {
  if (!cond) return true;
  return Object.entries(cond).every(([key, value]) => {
    if (key === "any") return value.some(c => check(c, ctx));
    if (key === "all") return value.every(c => check(c, ctx));
    if (key === "not") return list(value).every(c => !check(c, ctx));
    return CONDITIONS[key]?.test(value, ctx) ?? false;
  });
}

/** The conditions that fail, for the "Why?" panel. */
export function failures(cond, ctx) {
  return Object.entries(cond ?? {})
    .filter(([k, v]) => !check({ [k]: v }, ctx))
    .map(([k, v]) => ({ key: k, value: v }));
}

export function unknownConditions(cond) {
  return Object.entries(cond ?? {}).flatMap(([k, v]) =>
    ["any", "all", "not"].includes(k) ? list(v).flatMap(unknownConditions) : k in CONDITIONS ? [] : [k]
  );
}
