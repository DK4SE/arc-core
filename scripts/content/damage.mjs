/** Extra damage and riders on a hit. Sorted by mechanic; a new class feature should be one line here. */
const dmg = (formula, type = "weapon", more = {}) => ({ addDamage: { formula, type, ...more } });
const SNEAK = {
  weapon: true,
  all: [
    { any: [{ property: ["fin"] }, { ranged: true }] },
    { any: [{ advantage: true }, { allyNearOther: 5, not: { disadvantage: true } }] }
  ]
};
const MELEE = { any: [{ weapon: true, melee: true }, { unarmed: true }] };
const smite = (level, die, type, bonusDice, extra = {}) => ({
  when: "hit",
  ask: true,
  cost: "bonus",
  spend: { slot: level },
  if: MELEE,
  do: { addDamage: { formula: `(@slot + ${bonusDice})d${die}`, type }, ...extra }
});
const maneuver = (extra = {}, cond = {}) => ({
  when: "hit",
  ask: true,
  spend: { item: "combat-superiority" },
  if: { any: [{ weapon: true }, { unarmed: true }], ...cond },
  do: { ...dmg("1d(@sw.superiority)"), ...extra }
});
/** The Soulknife has a feature of the same name, with other uses. */
const PSI_WARRIOR = { fighter: 3 };
const MANEUVER_DC = { dcBest: ["str", "dex"] };
const cunning = (dice, extra, cond = {}) => ({
  when: "hit",
  ask: true,
  limit: "turn",
  group: "cunning",
  if: { ...SNEAK, selfHas: "sneak-attack", ...cond },
  do: { spendDice: dice, ...extra }
});
const perSpellType = type => ({
  when: "damage",
  limit: "turn",
  // dnd5e's own item adds it by itself.
  if: { spell: true, damageType: [type], not: { carriesEffect: true } },
  do: dmg("@abilities.cha.mod", type)
});

/** Divine Strike and Primal Strike let their owner choose the type: the first one the target does not shrug off. */
const shrugsAll = types => ({ all: types.map(type => ({ otherShrugs: [type] })) });
const bestOf = (formula, types) => ({
  addDamage: types.map((type, n) => {
    const works = { not: { otherShrugs: [type] } };
    // Against something that shrugs off all of them, the first is as good as any.
    return {
      formula,
      type,
      if: n ? { ...shrugsAll(types.slice(0, n)), ...works } : { any: [works, shrugsAll(types)] }
    };
  })
});
const DIVINE = bestOf("(@sw.divineStrike)d8", ["radiant", "necrotic"]);
const PRIMAL = bestOf("(@sw.primalStrike)d8", ["cold", "fire", "lightning", "thunder"]);

export const DAMAGE = {
  // Automatic
  "sneak-attack": { when: "hit", limit: "turn", if: SNEAK, do: dmg("(@sw.sneak - @spentDice)d6") },
  assassinate: [
    { when: "attack", if: { firstRound: true, otherNotActed: true }, do: { advantage: true } },
    { when: "hit", limit: "turn", if: { ...SNEAK, firstRound: true }, do: dmg("@classes.rogue.levels") }
  ],
  hex: { when: "hit", holder: "mark", do: dmg("1d6", "necrotic") },
  "hunters-mark": { when: "hit", holder: "mark", if: { not: { selfHas: "foe-slayer" } }, do: dmg("1d6", "force") },
  "foe-slayer": { when: "hit", if: { otherEffectMine: "hunters-mark" }, do: dmg("1d10", "force") },
  "hunters-prey": { when: "hit", limit: "turn", if: { weapon: true, otherWounded: true }, do: dmg("1d8") },
  "dreadful-strikes": {
    when: "hit",
    limit: "target",
    if: { weapon: true },
    do: dmg("1d(4 + 2 * floor(min(@classes.ranger.levels, 11) / 11))", "psychic")
  },
  "divine-strike": { when: "hit", limit: "ownTurn", if: { weapon: true }, do: DIVINE },
  "blessed-strikes-divine-strike": { when: "hit", limit: "ownTurn", if: { weapon: true }, do: DIVINE },
  "blessed-strikes": {
    when: "hit",
    limit: "ownTurn",
    if: {
      weapon: true,
      not: {
        selfHas: [
          "divine-strike",
          "potent-spellcasting",
          "blessed-strikes-divine-strike",
          "blessed-strikes-potent-spellcasting"
        ]
      }
    },
    do: DIVINE
  },
  "elemental-fury": {
    when: "hit",
    limit: "ownTurn",
    if: {
      weapon: true,
      not: {
        selfHas: [
          "primal-strike",
          "potent-spellcasting",
          "elemental-fury-primal-strike",
          "elemental-fury-potent-spellcasting"
        ]
      }
    },
    do: PRIMAL
  },
  "blessed-strikes-potent-spellcasting": { when: "damage", if: { cantrip: true }, do: dmg("@abilities.wis.mod") },
  "elemental-fury-potent-spellcasting": { when: "damage", if: { cantrip: true }, do: dmg("@abilities.wis.mod") },
  "thrown-weapon-fighting": { when: "hit", if: { weapon: true, thrown: true }, do: dmg("2") },
  "vampiric-touch": { when: "hit", holder: "use", do: { leech: 0.5 } },
  "celestial-revelation": [
    { when: "hit", holder: "effect", limit: "ownTurn", if: { effectName: "necrotic" }, do: dmg("@prof", "necrotic") },
    {
      when: "hit",
      holder: "effect",
      limit: "ownTurn",
      if: { not: { effectName: "necrotic" } },
      do: dmg("@prof", "radiant")
    }
  ],
  "primal-strike": { when: "hit", limit: "ownTurn", if: { weapon: true }, do: PRIMAL },
  "elemental-fury-primal-strike": { when: "hit", limit: "ownTurn", if: { weapon: true }, do: PRIMAL },
  frenzy: {
    when: "hit",
    limit: "ownTurn",
    if: { selfEffect: "rage", usesAbility: ["str"], all: [{ selfEffect: "reckless-attack" }] },
    do: dmg("(@sw.rage)d6")
  },
  "divine-fury": {
    when: "hit",
    limit: "ownTurn",
    if: { selfEffect: "rage", any: [{ weapon: true }, { unarmed: true }] },
    do: dmg("1d6 + floor(@classes.barbarian.levels / 2)", "radiant")
  },
  "great-weapon-master": [
    { when: "hit", if: { weapon: true, property: ["hvy"], ownTurn: true }, do: dmg("@prof") },
    {
      when: "kill",
      ask: true,
      label: "Hew",
      cost: "bonus",
      if: { weapon: true, melee: true, ownTurn: true },
      do: { strike: { target: "near" } }
    },
    {
      when: "hit",
      ask: true,
      label: "Hew",
      cost: "bonus",
      if: { weapon: true, melee: true, ownTurn: true, critical: true },
      do: { strike: { orNear: true } }
    }
  ],
  lifedrinker: { when: "hit", limit: "turn", if: { weapon: true }, do: dmg("1d6", "necrotic") },
  "conjure-minor-elementals": {
    when: "hit",
    holder: "concentration",
    if: { otherWithin: 15 },
    do: {
      addDamage: {
        formula: "(2 + max(0, @spellLevel - 4))d8",
        // Without an answer: Fire.
        type: "fire",
        oneOf: ["fire", "acid", "cold", "lightning"]
      }
    }
  },
  "lunar-form": { when: "hit", limit: "turn", if: { selfStatus: ["transformed"] }, do: dmg("2d10", "radiant") },
  "boon-of-irresistible-offense": [
    { when: "hit", if: { natural20: true }, do: dmg("max(@abilities.str.value, @abilities.dex.value)") },
    { when: "damage", do: { ignoreResistance: ["bludgeoning", "piercing", "slashing"] } }
  ],
  "radiant-soul": {
    when: "damage",
    limit: "turn",
    if: { spell: true, damageType: ["radiant", "fire"] },
    do: dmg("@abilities.cha.mod", "radiant")
  },
  "empowered-evocation": {
    when: "damage",
    limit: "turn",
    if: { spell: true, school: ["evo"] },
    do: dmg("@abilities.int.mod")
  },
  ...Object.fromEntries(
    ["acid", "cold", "fire", "lightning", "poison"].map(t => [`elemental-affinity-${t}`, perSpellType(t)])
  ),
  "supreme-healing": {
    when: "damage",
    if: {
      healing: true,
      any: [{ spell: true }, { item: ["preserve-life", "channel-divinity", "channel-divinity-cleric"] }]
    },
    do: { maximizeDamage: true }
  },
  "savage-attacker": { when: "hit", limit: "turn", if: { weapon: true }, do: { rollTwice: true } },
  "great-weapon-fighting": { when: "hit", if: { weapon: true, melee: true, twoHanded: true }, do: { minimumDie: 3 } },
  crusher: [
    { when: "hit", limit: "turn", if: { damageType: ["bludgeoning"], otherSizeAbove: 1 }, do: { push: 5 } },
    {
      when: "hit",
      if: { damageType: ["bludgeoning"], critical: true },
      do: { effect: { source: "crusher-critical", name: "Crushed", until: "sourceStart" } }
    }
  ],
  slasher: [
    {
      when: "hit",
      limit: "turn",
      if: { damageType: ["slashing"] },
      do: {
        effect: {
          source: "mastery-slow",
          name: "Hamstrung",
          until: "sourceStart",
          changes: [{ key: "system.attributes.movement.bonus", type: "add", value: "-10" }]
        }
      }
    },
    {
      when: "hit",
      if: { damageType: ["slashing"], critical: true },
      do: { effect: { source: "slasher-critical", name: "Grievous Wound", until: "sourceStart" } }
    }
  ],
  "tavern-brawler": [
    { when: "hit", limit: "ownTurn", if: { unarmed: true }, do: { push: 5 } },
    {
      when: "damage",
      if: { unarmed: true, not: [{ carriesEffect: true }, { selfHas: ["martial-arts", "unarmed-fighting"] }] },
      do: { replaceDamage: { formula: "1d4 + @abilities.str.mod", type: "bludgeoning" } }
    },
    { when: "damage", if: { unarmed: true }, do: { rerollOnes: true } }
  ],

  // A choice: it spends a slot, a use, or the dice of another feature
  "divine-smite": {
    ...smite(1, 8, "radiant", 1),
    do: {
      addDamage: [
        { formula: "(1 + @slot)d8", type: "radiant" },
        { formula: "1d8", type: "radiant", if: { otherType: ["fiend", "undead"] } }
      ],
      mark: "smited"
    }
  },
  "searing-smite": [
    smite(1, 6, "fire", 0, {
      effect: { source: "searing-smite", name: "Searing Smite", seconds: 60, save: { ability: "con" } }
    }),
    {
      when: "turnStart",
      holder: "effect",
      do: { damageSelf: { formula: "(@spellLevel)d6", type: "fire" }, repeatSave: {} }
    }
  ],
  "thunderous-smite": smite(1, 6, "thunder", 1, { save: { ability: "str", status: ["prone"], push: 10 } }),
  "wrathful-smite": smite(1, 6, "necrotic", 0, {
    save: { ability: "wis", status: ["frightened"], seconds: 60, repeat: "turnEnd" }
  }),
  "shining-smite": [
    smite(2, 6, "radiant", 0, { effect: { source: "shining-smite", name: "Shining Smite", seconds: 60 } }),
    { when: "attacked", holder: "effect", do: { advantage: true } }
  ],
  "blinding-smite": smite(3, 8, "radiant", 0, {
    effect: {
      source: "blinding-smite",
      name: "Blinding Smite",
      status: ["blinded"],
      seconds: 60,
      save: { ability: "con" },
      repeat: "turnEnd"
    }
  }),
  "staggering-smite": smite(4, 6, "psychic", 0, { save: { ability: "wis", status: ["stunned"], until: "sourceEnd" } }),
  "banishing-smite": {
    ...smite(5, 10, "force", 0),
    do: {
      addDamage: { formula: "(@slot)d10", type: "force" },
      save: {
        ability: "cha",
        status: ["incapacitated"],
        seconds: 60,
        maxHp: 50,
        note: "Banished to a harmless demiplane."
      }
    }
  },
  "ensnaring-strike": [
    {
      when: "hit",
      ask: true,
      cost: "bonus",
      spend: { slot: 1 },
      if: { weapon: true },
      do: {
        save: { ability: "str", status: ["restrained"], seconds: 60, source: "ensnaring-strike", advantageFrom: "lg" }
      }
    },
    { when: "turnStart", holder: "effect", do: { damageSelf: { formula: "(@spellLevel)d6", type: "piercing" } } },
    // Used by itself, the save brings no damage yet.
    { when: "used", holder: "use", if: { forcesSave: true }, do: { noDamage: true } }
  ],
  "eldritch-smite": [true, false].map(falls => ({
    when: "hit",
    ask: true,
    limit: "turn",
    spend: { slot: 1, pact: true },
    if: { weapon: true, ...(falls ? { otherMaxSize: "huge" } : { not: { otherMaxSize: "huge" } }) },
    do: { ...dmg("(1 + @slot)d8", "force"), ...(falls ? { status: ["prone"] } : {}) }
  })),
  "dread-ambusher": {
    when: "hit",
    ask: true,
    limit: "turn",
    spend: { uses: true },
    if: { weapon: true },
    do: { ...dmg("2d(6 + 2 * floor(min(@classes.ranger.levels, 11) / 11))", "psychic"), mark: "dread-strike" }
  },
  "psionic-power": [
    {
      when: "hit",
      ask: true,
      limit: "ownTurn",
      label: "Psionic Strike",
      group: "psionic-strike",
      spend: { uses: true },
      if: { weapon: true, otherWithin: 30, classLevel: PSI_WARRIOR },
      do: dmg("1d(@sw.psionic) + @abilities.int.mod", "force")
    },
    {
      when: "hitBy",
      ask: true,
      label: "Protective Field",
      cost: "reaction",
      spend: { uses: true },
      if: { classLevel: PSI_WARRIOR },
      do: { reduceDamage: "1d(@sw.psionic) + max(1, @abilities.int.mod)" }
    },
    {
      when: "allyHitBy",
      ask: true,
      label: "Protective Field",
      cost: "reaction",
      spend: { uses: true },
      if: { allyNearSelf: 30, classLevel: PSI_WARRIOR },
      do: { reduceDamage: "1d(@sw.psionic) + max(1, @abilities.int.mod)" }
    }
  ],
  "hurl-through-hell": {
    when: "hit",
    ask: true,
    limit: "turn",
    spend: { uses: true },
    do: {
      save: {
        ability: "cha",
        dcBest: ["cha"],
        damage: { formula: "8d10", type: "psychic" },
        status: ["incapacitated"],
        until: "sourceEnd",
        note: "It is gone until the end of your next turn. Fiends take no damage."
      }
    }
  },
  charger: ["+1d8 damage", "push 10 ft"].map((label, push) => ({
    when: "hit",
    ask: true,
    group: "charge",
    label: `Charge Attack, after 10 ft in a straight line: ${label}`,
    limit: "ownTurn",
    if: push ? { ...MELEE, otherSizeAbove: 1 } : MELEE,
    do: push ? { push: 10 } : dmg("1d8")
  })),
  "fires-burn": { when: "hit", ask: true, spend: { uses: true }, do: dmg("1d10", "fire") },
  "frosts-chill": {
    when: "hit",
    ask: true,
    spend: { uses: true },
    do: {
      ...dmg("1d6", "cold"),
      effect: {
        source: "mastery-slow",
        name: "Chilled",
        until: "sourceStart",
        changes: [{ key: "system.attributes.movement.bonus", type: "add", value: "-10" }]
      }
    }
  },
  "hills-tumble": {
    when: "hit",
    ask: true,
    spend: { uses: true },
    if: { otherMaxSize: "lg" },
    do: { status: ["prone"] }
  },
  "hand-of-harm": ["", "physicians-touch"].map(more => ({
    when: "hit",
    ask: true,
    group: "hand-of-harm",
    limit: "turn",
    spend: { item: "monks-focus" },
    if: more ? { unarmed: true, selfHas: [more] } : { unarmed: true, not: { selfHas: ["physicians-touch"] } },
    do: {
      ...dmg("1d(@sw.martial) + @abilities.wis.mod", "necrotic"),
      ...(more ? { effect: { status: ["poisoned"], until: "sourceEnd" } } : {})
    }
  })),
  "stunning-strike": {
    when: "hit",
    ask: true,
    limit: "turn",
    spend: { item: "monks-focus" },
    if: MELEE,
    do: {
      save: {
        ability: "con",
        dcBest: ["wis"],
        status: ["stunned"],
        until: "sourceStart",
        // Half the Speed until then, and Advantage only for the next attack.
        onSuccess: [
          { source: "guiding-bolt", name: "Staggered", until: "sourceStart" },
          {
            source: "stunning-strike-slow",
            name: "Half Speed",
            until: "sourceStart",
            changes: [{ key: "system.attributes.movement.multiplier", type: "multiply", value: "0.5" }]
          }
        ]
      }
    }
  },
  "open-hand-technique": [
    {
      when: "hit",
      ask: true,
      label: "Open Hand: Push (Flurry of Blows)",
      if: { unarmed: true },
      do: { save: { ability: "str", dcBest: ["wis"], push: 15 } }
    },
    {
      when: "hit",
      ask: true,
      label: "Open Hand: Topple (Flurry of Blows)",
      if: { unarmed: true },
      do: { save: { ability: "dex", dcBest: ["wis"], status: ["prone"] } }
    }
  ],
  "shield-master": [
    ...[{ status: ["prone"] }, { push: 5 }].map(outcome => ({
      when: "hit",
      ask: true,
      group: "shield-bash",
      limit: "ownTurn",
      label: `Shield Bash: ${outcome.push ? "push 5 ft" : "knock Prone"}`,
      if: { weapon: true, melee: true, selfShield: true, otherWithin: 5 },
      do: { save: { ability: "str", dcBest: ["str"], ...outcome } }
    })),
    {
      when: "selfSaveMade",
      ask: true,
      cost: "reaction",
      label: "Interpose Shield: no damage",
      if: { saveAbility: ["dex"], halvesOnSave: true, selfShield: true },
      do: { unharmed: true }
    }
  ],
  "cunning-strike": [
    cunning(
      1,
      { save: { ability: "dex", dcBest: ["dex"], status: ["prone"] }, mark: "tripped" },
      { otherMaxSize: "lg" }
    ),
    cunning(1, { save: { ability: "con", dcBest: ["dex"], status: ["poisoned"], seconds: 60, repeat: "turnEnd" } }),
    cunning(1, { stride: { half: true, safe: true } })
  ].map((r, i) => ({
    ...r,
    label: [
      "Cunning Strike: Trip (1d6)",
      "Cunning Strike: Poison (1d6, needs a kit)",
      "Cunning Strike: Withdraw (1d6)"
    ][i]
  })),
  "improved-cunning-strike": { when: "choosing", do: { pickMore: { group: "cunning", count: 2 } } },
  "devious-strikes": [
    cunning(2, {
      save: {
        ability: "con",
        dcBest: ["dex"],
        source: "dazed",
        name: "Dazed",
        until: "targetEnd",
        note: "Dazed: on its next turn it can only move, take an action, or take a Bonus Action.",
        rules: ["bonus", "action"].map((cost, i, both) => ({
          when: "beforeUse",
          holder: "effect",
          if: { cost: [cost], spent: [both[1 - i]] },
          do: { forbid: "Dazed: an action or a Bonus Action, not both." }
        }))
      }
    }),
    cunning(6, {
      save: {
        ability: "con",
        dcBest: ["dex"],
        source: "knocked-out",
        name: "Knocked Out",
        status: ["unconscious"],
        seconds: 60,
        repeat: "turnEnd"
      }
    }),
    cunning(3, { save: { ability: "dex", dcBest: ["dex"], status: ["blinded"], until: "targetEnd" } })
  ].map((r, i) => ({
    ...r,
    label: ["Devious Strike: Daze (2d6)", "Devious Strike: Knock Out (6d6)", "Devious Strike: Obscure (3d6)"][i]
  })),
  "knocked-out": { when: "damagedBy", holder: "effect", do: { endEffect: true } },
  "trip-attack": maneuver({ save: { ability: "str", ...MANEUVER_DC, status: ["prone"] } }, { otherMaxSize: "lg" }),
  "pushing-attack": maneuver({ save: { ability: "str", ...MANEUVER_DC, push: 15 } }, { otherMaxSize: "lg" }),
  "menacing-attack": maneuver({ save: { ability: "wis", ...MANEUVER_DC, status: ["frightened"], until: "sourceEnd" } }),
  "goading-attack": [
    maneuver({
      save: { ability: "wis", ...MANEUVER_DC, source: "goading-attack", name: "Goaded", until: "sourceEnd" }
    }),
    { when: "attack", holder: "effect", if: { not: { otherIsOrigin: true } }, do: { disadvantage: true } }
  ],
  "disarming-attack": maneuver({
    save: { ability: "str", ...MANEUVER_DC, note: "It drops one object of your choice." }
  }),
  "distracting-strike": [
    maneuver({ effect: { source: "distracting-strike", name: "Distracted", until: "sourceStart" } }),
    { when: "attacked", holder: "effect", if: { not: { otherIsOrigin: true } }, do: { advantage: true, consume: true } }
  ],
  "maneuvering-attack": maneuver({
    note: "One ally can use its Reaction to move half its Speed without Opportunity Attacks from the target."
  })
};
