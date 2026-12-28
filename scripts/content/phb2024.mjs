/**
 * Player's Handbook 2024: what each class, feat and spell does beyond the tables sorted by mechanic.
 * An identifier may also have rules in another table; they add up.
 */
import { lasting } from "./blocks.mjs";

const RAGING = { selfEffect: "rage" };
const HIT = { any: [{ weapon: true }, { unarmed: true }] };
const react = (when, rule) => ({ when, ask: true, cost: "reaction", ...rule });
/** The same Reaction for oneself and for an ally. */
const guard = (rule, allyIf = {}) => [
  react("hitBy", rule),
  react("allyHitBy", { ...rule, if: { ...rule.if, ...allyIf } })
];
const slowed = (feet, name) => ({
  name,
  source: "mastery-slow",
  until: "sourceStart",
  changes: [{ key: "system.attributes.movement.bonus", type: "add", value: `-${feet}` }]
});

/** Brutal Strike: give up Advantage on one Reckless attack for a die and an effect. */
const brutal = (label, act, cond = {}) => ({
  when: "aiming",
  ask: true,
  limit: "ownTurn",
  group: "brutal",
  label: `Brutal Strike: ${label}`,
  if: { selfEffect: "reckless-attack", usesAbility: ["str"], ownTurn: true, ...cond },
  do: { forgoAdvantage: true, addDamage: { formula: "(@sw.brutal)d10", type: "weapon", once: "brutal" }, ...act }
});

/** Metamagic: one option for each spell. Offered only when it could change something. */
const meta = (points, rule) => ({
  when: "casting",
  ask: true,
  group: "metamagic",
  spend: { item: "font-of-magic", amount: points },
  ...rule,
  // One option for each spell: beyond its range, Distant Spell is that one.
  if: {
    spell: true,
    ...rule.if,
    not: rule.if?.not ? { any: [{ beyondRange: true }, rule.if.not] } : { beyondRange: true }
  }
});
const adept = type => ({
  when: "damage",
  if: { spell: true, damageType: [type] },
  do: { minimumDie: 2, ignoreResistance: [type] }
});

const BARBARIAN = {
  // It lasts until the end of the next turn, unless kept up. The turn it starts counts.
  rage: [
    { when: "used", holder: "use", do: { mark: "raged" } },
    {
      when: "used",
      if: { ...RAGING, hostile: true, any: [{ attack: true }, { forcesSave: true }] },
      do: { mark: "raged" }
    },
    {
      when: "turnEnd",
      holder: "effect",
      if: { inCombat: true, not: [{ spentLastTurn: ["raged"] }, { selfHas: ["persistent-rage"] }] },
      do: { endUnless: "Keep raging (Bonus Action)" }
    },
    // A persistent one goes on until its barbarian is Unconscious.
    lasting(
      "unable",
      { endEffect: true },
      { any: [{ not: { selfHas: ["persistent-rage"] } }, { selfStatus: ["unconscious"] }] }
    )
  ],
  "mindless-rage": [
    { when: "afflicted", if: RAGING, do: { immune: ["charmed", "frightened"] } },
    { when: "used", if: { item: ["rage"], selfStatus: ["charmed"] }, do: { endStatus: ["charmed"] } },
    { when: "used", if: { item: ["rage"], selfStatus: ["frightened"] }, do: { endStatus: ["frightened"] } }
  ],
  "relentless-rage": {
    when: "dropped",
    if: RAGING,
    spend: { uses: true },
    do: { setHp: "2 * @classes.barbarian.levels", save: { ability: "con", dc: "10 + 5 * max(0, @spent - 1)" } }
  },
  "vitality-of-the-tree": { when: "used", if: { item: ["rage"] }, do: { tempHp: "@classes.barbarian.levels" } },
  "brutal-strike": [
    { when: "choosing", if: { classLevel: { barbarian: 17 } }, do: { pickMore: { group: "brutal", count: 2 } } },
    brutal("Forceful Blow (push 15 ft)", { push: 15 }),
    brutal("Hamstring Blow (Speed −15 ft)", { effect: slowed(15, "Hamstrung") }),
    brutal(
      "Staggering Blow (next save, no Opportunity Attacks)",
      { effect: { source: "brutal-stagger", name: "Staggered", until: "sourceStart" } },
      { classLevel: { barbarian: 13 } }
    ),
    brutal(
      "Sundering Blow (next ally's attack +5)",
      { effect: { source: "brutal-sunder", name: "Sundered", until: "sourceStart" } },
      { classLevel: { barbarian: 13 } }
    )
  ],
  "brutal-stagger": [
    { when: "save", holder: "effect", do: { disadvantage: true, consume: true } },
    { when: "opportunity", holder: "effect", do: { forbid: "It is staggered." } }
  ],
  "brutal-sunder": {
    when: "attacked",
    holder: "effect",
    if: { not: { otherIsOrigin: true } },
    do: { bonus: "5", consume: true }
  }
};

const BARD = {
  countercharm: [
    react("selfSaveFailed", {
      if: { againstStatus: ["charmed", "frightened"] },
      do: { reroll: { mode: "replace", advantage: true } }
    }),
    react("allySaveFailed", {
      if: { againstStatus: ["charmed", "frightened"], allyNearSelf: 30 },
      do: { reroll: { mode: "replace", advantage: true } }
    })
  ],
  // Combat Inspiration belongs to the bard, but whoever holds the die uses it.
  "bardic-inspiration": [
    react("hitBy", {
      holder: "effect",
      label: "Combat Inspiration: Defense",
      if: { originHas: ["combat-inspiration"] },
      do: { ac: "1d(@origin.bardic)", consume: true }
    }),
    {
      when: "hit",
      holder: "effect",
      ask: true,
      label: "Combat Inspiration: Offense",
      if: { originHas: ["combat-inspiration"] },
      do: { addDamage: { formula: "1d(@origin.bardic)", type: "weapon" }, consume: true }
    }
  ]
};

const CLERIC = {
  "disciple-of-life": {
    when: "damage",
    if: { healing: true, spell: true, not: { cantrip: true } },
    do: { addDamage: { formula: "2 + @spellLevel + @above", type: "healing" } }
  }
};

const FIGHTER = {
  "action-surge": { when: "used", holder: "use", do: { refresh: "action" } },
  "tactical-shift": {
    when: "used",
    if: { item: ["second-wind"] },
    do: { stride: { half: true, safe: true } }
  },
  "tactical-mind": {
    when: "checkFailed",
    ask: true,
    spend: { item: "second-wind" },
    if: { missedByAtMost: 10 },
    do: { bonus: "1d10", refund: true }
  },
  "tactical-master": ["push", "sap", "slow"].map(mastery => ({
    when: "hit",
    ask: true,
    group: "tactical-master",
    label: `Tactical Master: ${mastery} instead`,
    if: { weapon: true, usesMastery: true, not: { mastery: [mastery] } },
    do: { mastery }
  })),
  // A human wakes up inspired.
  resourceful: { when: "rested", do: { inspire: true } },
  "heroic-warrior": { when: "turnStart", if: { inCombat: true }, do: { inspire: true } },
  "eldritch-strike": [
    {
      when: "hit",
      if: { weapon: true },
      do: { effect: { source: "eldritch-strike", name: "Eldritch Strike", until: "sourceEnd" } }
    },
    {
      when: "save",
      holder: "effect",
      if: { againstSpell: true, otherIsOrigin: true },
      do: { disadvantage: true, consume: true }
    }
  ],
  "feinting-attack": {
    when: "aiming",
    ask: true,
    cost: "bonus",
    spend: { item: "combat-superiority" },
    if: { ...HIT, otherWithin: 5, ownTurn: true },
    do: { advantage: true, addDamage: { formula: "1d(@sw.superiority)", type: "weapon" } }
  },
  "sweeping-attack": {
    when: "hit",
    ask: true,
    spend: { item: "combat-superiority" },
    if: { melee: true, any: [{ weapon: true }, { unarmed: true }] },
    do: { splash: { formula: "1d(@sw.superiority)", type: "weapon", within: 5, sameRoll: true } }
  }
};

const FLURRY = {
  strike: { with: "unarmed", times: "2 + min(1, floor(@classes.monk.levels / 10))" },
  mark: "flurry"
};
const ATTUNED = { unarmed: true, selfEffect: "elemental-attunement" };
const MONK = {
  "monks-focus": [
    { when: "used", holder: "use", if: { activityName: "flurry" }, do: FLURRY },
    { when: "used", holder: "use", if: { activityName: "step of the wind" }, do: { dash: true } },
    { when: "used", holder: "use", if: { activityName: "step of the wind (" }, do: { mark: "disengage" } },
    { when: "used", holder: "use", if: { activityName: "patient defense" }, do: { mark: "disengage" } }
  ],
  "flurry-of-blows": { when: "used", holder: "use", do: FLURRY },
  "open-hand-technique": {
    when: "hit",
    ask: true,
    label: "Open Hand: Addle (Flurry of Blows)",
    if: { unarmed: true },
    do: { effect: { source: "addled", name: "Addled", until: "targetStart" } }
  },
  addled: { when: "opportunity", holder: "effect", do: { forbid: "It is addled." } },
  "elemental-attunement": [
    ...["Push", "Pull"].map(way => ({
      when: "hit",
      ask: true,
      group: "elemental-strike",
      label: `Elemental Strikes: ${way} 10 ft`,
      if: ATTUNED,
      do: { save: { ability: "str", dcBest: ["wis"], push: way === "Push" ? 10 : -10 } }
    })),
    ...["acid", "cold", "fire", "lightning", "thunder"].map(type => ({
      when: "hit",
      ask: true,
      group: "elemental-type",
      label: `Elemental Strikes: ${type} damage`,
      if: ATTUNED,
      do: { retype: { from: ["bludgeoning", "force"], to: type } }
    }))
  ],
  "elemental-epitome": {
    when: "hit",
    limit: "ownTurn",
    if: { unarmed: true, selfEffect: "elemental-attunement" },
    do: { addDamage: { formula: "1d(@sw.martial)", type: "weapon" } }
  }
};

const aura = (when, act) => ({ when, holder: "aura", radius: "@sw.aura", do: act });
const PALADIN = {
  "aura-of-courage": aura("afflicted", { immune: ["frightened"] }),
  "aura-of-devotion": aura("afflicted", { immune: ["charmed"] }),
  "aura-of-warding": aura("hurting", { resist: ["necrotic", "psychic", "radiant"] }),
  "undying-sentinel": {
    when: "dropped",
    spend: { uses: true },
    do: { setHp: "1 + 3 * @classes.paladin.levels" }
  },
  "glorious-defense": guard(
    {
      spend: { uses: true },
      do: {
        ac: "max(1, @abilities.cha.mod)",
        strike: { onMiss: true }
      }
    },
    { allyNearSelf: 10 }
  ),
  "elder-champion": { when: "turnStart", holder: "effect", do: { heal: "10" } },
  "crusaders-mantle": [
    // Its form gives the same 1d4 a second time, and lets it go on far from the aura.
    { when: "effects", holder: "use", do: { effectNamed: "none" } },
    {
      when: "hit",
      holder: "aura",
      radius: 30,
      if: HIT,
      do: { addDamage: { formula: "1d4", type: "radiant" } }
    }
  ]
};

const RANGER = {
  "horde-breaker": {
    when: "hit",
    limit: "ownTurn",
    if: { weapon: true },
    do: { strike: { target: "near", within: 5, ask: true } }
  },
  "colossus-slayer": {
    when: "hit",
    limit: "turn",
    if: { weapon: true, otherWounded: true, not: { selfHas: ["hunters-prey"] } },
    do: { addDamage: { formula: "1d8", type: "weapon" } }
  },
  "superior-hunters-prey": {
    when: "hit",
    limit: "turn",
    if: { otherEffectMine: "hunters-mark" },
    do: { splash: { formula: "1d6", type: "force", within: 30 } }
  }
};

const ROGUE = {
  "homing-strikes": {
    when: "miss",
    ask: true,
    spend: { item: "psionic-power" },
    if: { itemName: "psychic blade", missedByAtMost: 12 },
    do: { bonus: "1d(@sw.psionic)", refund: true }
  },
  // The Fighter's dice of the same name have rules of their own.
  "psionic-power": {
    when: "checkFailed",
    ask: true,
    label: "Psi-Bolstered Knack",
    spend: { uses: true },
    if: { selfHas: ["psychic-blades"], proficient: true, missedByAtMost: 12 },
    do: { bonus: "1d(@sw.psionic)", refund: true }
  }
};

const SORCERER = {
  "careful-spell": meta(1, { if: { forcesSave: true }, do: { spare: "max(1, @abilities.cha.mod)" } }),
  "heightened-spell": meta(2, { if: { forcesSave: true }, do: { heighten: true } }),
  "subtle-spell": meta(1, {
    if: { inCombat: true },
    do: { subtle: true, note: "no Verbal, Somatic or free Material components." }
  }),
  // Twice the range in the picture of the targets, and the point is spent only when a target needs it.
  "distant-spell": [
    { when: "measuring", if: { spell: true }, spend: { item: "font-of-magic" }, do: { distant: true } },
    {
      when: "casting",
      if: { spell: true, beyondRange: true },
      spend: { item: "font-of-magic" },
      do: { note: "the spell reaches twice as far, or 30 ft instead of Touch." }
    }
  ],
  "quickened-spell": meta(2, {
    cost: "bonus",
    if: { ownTurn: true, cost: ["action"] },
    do: { refresh: "action", note: "cast as a Bonus Action." }
  }),
  "empowered-spell": {
    when: "damageRolled",
    ask: true,
    group: "metamagic",
    spend: { item: "font-of-magic" },
    if: { spell: true, lowDice: true },
    do: { rerollDice: "max(1, @abilities.cha.mod)" }
  },
  "bend-luck": [
    ...guard({ spend: { item: "font-of-magic" }, if: { otherWithin: 120, sees: true }, do: { bonus: "-1d4" } }),
    react("allySaveFailed", {
      spend: { item: "font-of-magic" },
      if: { missedByAtMost: 4, allyNearSelf: 120 },
      do: { bonus: "1d4" }
    })
  ],
  "tides-of-chaos": [
    { when: "aiming", ask: true, spend: { uses: true }, do: { advantage: true } },
    {
      when: "used",
      if: { usesSpent: true, slotSpell: true },
      do: { regain: { item: "tides-of-chaos" }, note: "Wild Magic Surge! Roll on the table." }
    }
  ]
};

const WIZARD = {
  overchannel: {
    when: "casting",
    ask: true,
    if: { spell: true, dealsDamage: true, slotAtMost: 5 },
    do: {
      maximizeDamage: true,
      // Free once; then 2d12 for each level of the slot, and one more die each time.
      damageSelf: {
        formula: "((@castLevel + @above) * min(1, @counts.overchannel) * (1 + @counts.overchannel))d12",
        type: "necrotic"
      },
      count: "overchannel"
    }
  },
  "arcane-ward": [
    { when: "hurting", do: { absorb: true } },
    {
      when: "used",
      if: { slotSpell: true, school: ["abj"] },
      do: { regain: { item: "arcane-ward", by: "2 * (@castLevel + @above)" } }
    }
  ]
};

const FEATS = {
  ...Object.fromEntries(["acid", "cold", "fire", "lightning", "thunder"].map(t => [`elemental-adept-${t}`, adept(t)])),
  piercer: [
    {
      when: "damageRolled",
      ask: true,
      limit: "turn",
      if: { attack: true, damageType: ["piercing"], lowDice: true },
      do: { rerollDice: "1" }
    },
    {
      when: "hit",
      if: { weapon: true, damageType: ["piercing"], critical: true },
      do: { damageOther: { formula: "1d(@weaponDie)", type: "weapon" } }
    }
  ],
  // Skipped when the item brings its own passive effect: dnd5e already counts it.
  dueling: {
    when: "hit",
    if: { weapon: true, melee: true, oneWeapon: true, not: [{ twoHanded: true }, { carriesEffect: true }] },
    do: { addDamage: { formula: "2", type: "weapon" } }
  },
  "heavy-armor-master": {
    when: "hitBy",
    if: {
      selfArmor: ["heavy"],
      damageType: ["bludgeoning", "piercing", "slashing"],
      not: { carriesEffect: true }
    },
    do: { reduceDamage: "@prof" }
  },
  grappler: {
    when: "hit",
    ask: true,
    label: "Punch and Grab",
    limit: "ownTurn",
    if: { unarmed: true, ownTurn: true, otherSizeAbove: 1, not: { otherStatus: ["grappled"] } },
    do: {
      save: {
        ability: ["str", "dex"],
        dc: "8 + @abilities.str.mod + @prof",
        status: ["grappled"],
        note: "Escape DC {dc} (Athletics or Acrobatics)"
      }
    }
  },
  sentinel: react("allyHitBy", {
    label: "Sentinel: Guardian",
    if: { otherWithin: 5, not: { selfStatus: ["grappled"] } },
    do: { strike: {} }
  })
};

const SPELLS = {
  "chill-touch": { when: "healing", holder: "effect", do: { noHealing: true } },
  "shocking-grasp": { when: "opportunity", holder: "effect", do: { forbid: "It is shocked." } },
  "toll-the-dead": { when: "damage", holder: "use", if: { otherWounded: true }, do: { dieSize: 12 } },
  "ice-knife": {
    when: "used",
    holder: "use",
    if: { attack: true },
    do: { burst: { ability: "dex", formula: "(2 + @above)d6", type: "cold", within: 5, none: true } }
  },
  "hail-of-thorns": {
    when: "hit",
    ask: true,
    cost: "bonus",
    spend: { slot: 1 },
    if: { weapon: true, ranged: true },
    do: { burst: { ability: "dex", formula: "(@slot)d10", type: "piercing", within: 5 } }
  },
  // "On each of your turns", those of the caster.
  "phantasmal-force": {
    when: "otherTurnStart",
    holder: "effect",
    if: { otherIsOrigin: true },
    do: { damageSelf: { formula: "2d8", type: "psychic" } }
  }
};

export const PHB = {
  ...BARBARIAN,
  ...BARD,
  ...CLERIC,
  ...FIGHTER,
  ...MONK,
  ...PALADIN,
  ...RANGER,
  ...ROGUE,
  ...SORCERER,
  ...WIZARD,
  ...FEATS,
  ...SPELLS
};
