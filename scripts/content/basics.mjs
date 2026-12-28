/** Rules every creature follows (2024), in the same blocks as any feature. Their holder is "everyone". */
import { CANNOT_ACT } from "../engine/conditions.mjs";

/** `self` attacks `other`. The label is what the card shows under "Why?". */
const attack = (label, act, cond) => ({ when: "attack", holder: "everyone", label, if: cond, do: { [act]: true } });
const save = (label, act, cond) => ({ when: "save", holder: "everyone", label, if: cond, do: { [act]: true } });
const forbid = (text, cond) => ({ when: "beforeUse", holder: "everyone", label: text, if: cond, do: { forbid: text } });

const againstTarget = status => attack(`target ${status}`, "advantage", { otherStatus: [status] });
const whileSuffering = status => attack(status, "disadvantage", { selfStatus: [status] });

/** "One Humanoid you can see": what does nothing to a creature of any other type. */
const only = (label, selfType, item, more = {}) => ({
  when: "reached",
  holder: "everyone",
  label,
  if: { item, ...more, not: { selfType } },
  do: { turnToMiss: true }
});
const never = (label, selfType, item, more = {}) => ({
  when: "reached",
  holder: "everyone",
  label,
  if: { item, ...more, selfType },
  do: { turnToMiss: true }
});

export const BASICS = {
  "basic-kinds": [
    only(
      "only Humanoids",
      ["humanoid"],
      ["hold-person", "charm-person", "dominate-person", "calm-emotions", "possession"]
    ),
    only("only Beasts", ["beast"], ["animal-friendship", "dominate-beast", "animal-messenger"]),
    only("only Beasts and Plants", ["beast", "plant"], ["awaken"]),
    only("only Elementals", ["elemental"], ["ring-of-elemental-command"]),
    only("only Elementals", ["elemental"], ["dust-of-dryness"], { activityName: "elemental" }),
    only("only Undead", ["undead"], ["channel-divinity"], { activityName: "undead" }),
    only("only Fiends and Undead", ["fiend", "undead"], ["holy-water"]),
    only("only Celestials, Elementals, Fey and Fiends", ["celestial", "elemental", "fey", "fiend"], ["planar-binding"]),
    only("only Humanoids and Giants", ["humanoid", "giant"], ["luring-song"]),
    only("only Beasts and Humanoids", ["beast", "humanoid"], ["vile-appearance"]),
    {
      when: "reached",
      holder: "everyone",
      label: "no vibrations in it",
      if: { item: ["quivering-palm"], not: { selfEffectTheirs: "quivering-palm" } },
      do: { turnToMiss: true }
    },
    never("not on Undead", ["undead"], ["horrific-visage", "disrupt-life"]),
    never("not on Constructs or Undead", ["construct", "undead"], ["deathly-wail"])
  ],
  "basic-conditions": [
    ...["blinded", "paralyzed", "petrified", "restrained", "stunned", "unconscious"].map(againstTarget),
    ...["blinded", "poisoned", "prone", "restrained", "frightened"].map(whileSuffering),
    attack("target prone", "advantage", { otherStatus: ["prone"], not: { otherBeyond: 5 } }),
    attack("target prone", "disadvantage", { otherStatus: ["prone"], otherBeyond: 5 }),
    attack("target dodging", "disadvantage", {
      otherStatus: ["dodging"],
      // Only against an attacker it can see.
      seen: true,
      not: [{ otherStatus: CANNOT_ACT }, { otherStill: true }]
    }),
    attack("helpless target", "criticalHit", { otherStatus: ["paralyzed", "unconscious"], not: { otherBeyond: 5 } })
  ],
  "basic-sight": [
    attack("target unseen", "disadvantage", { sees: false }),
    attack("attacker unseen", "advantage", { seen: false })
  ],
  "basic-range": [
    attack("enemy within 5 ft", "disadvantage", {
      ranged: true,
      enemyInMelee: true,
      // Each feat covers its own kind of attack only.
      not: [
        { selfHas: ["sharpshooter"], weapon: true },
        { selfHas: ["crossbow-expert"], itemName: "crossbow" },
        { selfHas: ["spell-sniper"], spell: true }
      ]
    }),
    attack("long range", "disadvantage", {
      ranged: true,
      longRange: true,
      not: { selfHas: ["sharpshooter"], weapon: true }
    }),
    attack("Heavy weapon, low score", "disadvantage", { property: ["hvy"], lowScore: true })
  ],
  "basic-saves": [
    save("helpless", "autoFail", {
      saveAbility: ["str", "dex"],
      selfStatus: ["paralyzed", "petrified", "stunned", "unconscious"]
    }),
    save("restrained", "disadvantage", { saveAbility: ["dex"], selfStatus: ["restrained"] }),
    save("dodging", "advantage", {
      saveAbility: ["dex"],
      selfStatus: ["dodging"],
      not: [{ selfStatus: CANNOT_ACT }, { selfStill: true }]
    })
  ],
  "basic-armor": [
    attack("no training with its armor", "disadvantage", { untrainedArmor: true, usesAbility: ["str", "dex"] }),
    save("no training with its armor", "disadvantage", { untrainedArmor: true, saveAbility: ["str", "dex"] }),
    forbid("It has no training with the armor it wears.", { spell: true, untrainedArmor: true })
  ],
  "basic-fire": {
    when: "turnStart",
    holder: "everyone",
    label: "Burning",
    if: { selfStatus: ["burning"] },
    do: { damageSelf: { formula: "1d4", type: "fire" } }
  },
  "basic-water": [
    attack("underwater, without a Swim Speed", "disadvantage", {
      weapon: true,
      melee: true,
      selfUnderwater: true,
      not: [{ selfSwims: true }, { damageType: ["piercing"] }]
    }),
    attack("underwater", "disadvantage", { weapon: true, ranged: true, selfUnderwater: true }),
    {
      when: "reached",
      holder: "everyone",
      label: "underwater, beyond normal range",
      if: { otherUnderwater: true, weapon: true, ranged: true, longRange: true },
      do: { turnToMiss: true }
    },
    {
      when: "hurting",
      holder: "everyone",
      label: "underwater",
      if: { selfUnderwater: true, takenType: ["fire"] },
      do: { resist: ["fire"] }
    }
  ],
  "basic-shelter": [
    {
      when: "reached",
      holder: "everyone",
      label: "Globe of Invulnerability",
      if: { selfStatus: ["spell-globe"], spellAtMost: 5, not: { otherStatus: ["spell-globe"] } },
      do: { turnToMiss: true }
    },
    {
      when: "reached",
      holder: "everyone",
      label: "Antimagic Field",
      if: { selfStatus: ["antimagic"], spell: true, not: { item: ["antimagic-field"] } },
      do: { turnToMiss: true }
    }
  ],
  // A cloaker, or a rug of smothering, with somebody in its folds.
  "basic-held": [
    { when: "hurting", holder: "everyone", label: "what it holds", if: { sharesDamage: true }, do: { halves: true } },
    {
      when: "damagedBy",
      holder: "everyone",
      label: "what it holds",
      if: { sharesDamage: true },
      do: { damageHeld: true }
    }
  ],
  // The effects of the actions Grapple and Ready.
  grapple: {
    when: "attack",
    holder: "effect",
    if: { not: { otherIsOrigin: true } },
    do: { disadvantage: true }
  },
  ready: [
    {
      when: "approached",
      holder: "effect",
      ask: true,
      cost: "reaction",
      if: { sees: true },
      do: { strike: {}, consume: true }
    },
    {
      when: "otherTurnEnd",
      holder: "effect",
      ask: true,
      cost: "reaction",
      // Whoever stands beside it already. It is not asked about everybody else on the map.
      if: { hostile: true, sees: true, otherInReach: true },
      do: { strike: { with: "basic" }, consume: true }
    }
  ],
  "basic-legality": [
    forbid("It is Incapacitated.", { selfStatus: CANNOT_ACT }),
    forbid("Magic does not work in an antimagic area.", { spell: true, selfStatus: ["antimagic"] }),
    forbid("The spell needs a Verbal component, and it is silenced.", {
      spell: true,
      property: ["vocal"],
      selfStatus: ["silenced"]
    }),
    forbid("It cannot cast spells while raging.", { spell: true, selfEffect: ["rage"] }),
    forbid("Its Reaction is already spent.", { inCombat: true, cost: ["reaction"], spent: ["reaction"] }),
    forbid("It can't take Reactions.", { cost: ["reaction"], selfEffect: ["no-reactions", "slow", "confusion"] }),
    forbid("It is confused: no Bonus Actions.", { cost: ["bonus"], selfEffect: ["confusion"] }),
    forbid("Its Bonus Action is already spent.", { inCombat: true, cost: ["bonus"], spent: ["bonus"] }),
    forbid("It is not its turn.", { inCombat: true, cost: ["bonus"], not: { ownTurn: true } }),
    forbid("Slowed: an action or a Bonus Action, not both.", {
      inCombat: true,
      cost: ["bonus"],
      selfEffect: ["slow"],
      spent: ["action"]
    }),
    forbid("Legendary Actions are taken on the turns of others.", {
      inCombat: true,
      cost: ["legendary"],
      ownTurn: true
    }),
    forbid("It takes longer than a turn.", { inCombat: true, cost: ["minute", "hour", "day"] }),
    forbid("It already cast a spell with a slot this turn.", { inCombat: true, slotSpell: true, spent: ["slot"] })
  ]
};
