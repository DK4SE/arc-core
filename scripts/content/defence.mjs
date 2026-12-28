/** Attack modifiers, reactions, rerolls and saving throws. */
const react = (when, rule) => ({ when, ask: true, cost: "reaction", ...rule });
const adv = (holder, when, cond) => ({ when, holder, ...(cond ? { if: cond } : {}), do: { advantage: true } });
const dis = (holder, when, cond) => ({ when, holder, ...(cond ? { if: cond } : {}), do: { disadvantage: true } });
const versus = (...statuses) => ({ when: "save", if: { againstStatus: statuses }, do: { advantage: true } });
const DAMAGE_TYPES = ["bludgeoning", "piercing", "slashing", "acid", "cold", "fire", "force"].concat([
  "lightning",
  "necrotic",
  "poison",
  "psychic",
  "radiant",
  "thunder"
]);
const EXTRAPLANAR = ["aberration", "celestial", "elemental", "fey", "fiend", "undead"];

export const DEFENCE = {
  // Attack rolls
  "reckless-attack": adv("effect", "attacked"),
  "steady-aim": [
    {
      when: "used",
      holder: "use",
      do: { effect: { to: "self", source: "steady-aim", name: "Steady Aim", until: "turnEnd" } }
    },
    { when: "attack", holder: "effect", do: { advantage: true, consume: true } }
  ],
  "precise-hunter": adv("item", "attack", { otherEffectMine: "hunters-mark" }),
  "vow-of-enmity": adv("mark", "attack"),
  "guiding-bolt": { when: "attacked", holder: "effect", do: { advantage: true, consume: true } },
  "vicious-mockery": { when: "attack", holder: "effect", do: { disadvantage: true, consume: true } },
  frostbite: { when: "attack", holder: "effect", if: { weapon: true }, do: { disadvantage: true, consume: true } },
  "faerie-fire": [adv("effect", "attacked"), { when: "afflicted", holder: "effect", do: { immune: ["invisible"] } }],
  "crusher-critical": adv("effect", "attacked"),
  "slasher-critical": dis("effect", "attack"),
  blur: dis("effect", "attacked", { not: { pierced: true } }),
  foresight: dis("effect", "attacked"),
  "holy-aura": dis("effect", "attacked"),
  "protection-from-evil-and-good": [
    dis("effect", "attacked", { otherType: EXTRAPLANAR }),
    {
      when: "save",
      holder: "effect",
      if: { againstStatus: ["charmed", "frightened"], otherType: EXTRAPLANAR },
      do: { advantage: true }
    }
  ],
  "dispel-evil-and-good": dis("effect", "attacked", { otherType: EXTRAPLANAR.slice(1) }),
  "compelled-duel": dis("effect", "attack", { not: { otherIsOrigin: true } }),
  "ottos-irresistible-dance": [dis("effect", "attack"), adv("effect", "attacked")],
  "phantasmal-killer": dis("effect", "attack"),
  "blade-ward": { when: "attacked", holder: "effect", do: { bonus: "-1d4" } },
  grappler: adv("item", "attack", { otherStatus: ["grappled"] }),
  "pack-tactics": adv("item", "attack", { allyNearOther: 5 }),
  "studied-attacks": { when: "miss", do: { effect: { source: "mastery-vex", name: "Studied", until: "sourceEnd" } } },
  // Once, then not again until the start of its next turn.
  "boon-of-combat-prowess": [
    {
      when: "miss",
      if: { inCombat: true, not: { selfEffect: "boon-of-combat-prowess" } },
      do: {
        turnToHit: true,
        effect: {
          to: "self",
          source: "boon-of-combat-prowess",
          name: "Peerless Aim (used)",
          until: "sourceStart"
        }
      }
    },
    { when: "miss", if: { inCombat: false }, do: { turnToHit: true } }
  ],

  elusive: { when: "attacked", if: { not: { selfStatus: ["incapacitated"] } }, do: { noAdvantage: true } },
  sanctuary: [
    { when: "attacked", holder: "effect", do: { ward: "wis" } },
    {
      when: "used",
      holder: "effect",
      if: { any: [{ attack: true }, { dealsDamage: true }, { spell: true }] },
      do: { endEffect: true }
    }
  ],
  "magic-circle": dis("effect", "attacked", { otherType: ["celestial", "elemental", "fey", "fiend", "undead"] }),
  "zealous-presence": [adv("effect", "attack"), { when: "save", holder: "effect", do: { advantage: true } }],
  "blood-frenzy": adv("item", "attack", { otherWounded: true, melee: true }),
  "bloodied-frenzy": adv("item", "attack", { selfBloodied: true }),
  "mirror-image": {
    when: "hitBy",
    holder: "effect",
    if: { not: { any: [{ pierced: true }, { otherStatus: ["blinded"] }] } },
    do: { images: 3 }
  },
  "mind-sliver": { when: "save", holder: "effect", do: { bonus: "-1d4", consume: true } },
  "warding-bond": { when: "damagedBy", holder: "effect", do: { damageOrigin: true } },
  "guided-strike": {
    when: "miss",
    ask: true,
    spend: { item: ["channel-divinity-cleric", "channel-divinity"] },
    if: { missedByAtMost: 10 },
    do: { bonus: "10" }
  },

  hide: {
    when: "used",
    holder: "effect",
    if: { any: [{ attack: true }, { spell: true }], not: { spent: ["stays-hidden"] } },
    do: { endEffect: true }
  },

  "help-attack": {
    when: "attacked",
    holder: "effect",
    if: { otherOnOriginSide: true, not: { otherIsOrigin: true } },
    do: { advantage: true, consume: true }
  },

  // Reactions to a hit
  shield: [
    // At every hit: also when 5 more does not stop this one, it lasts until its next turn.
    react("hitBy", { spend: { spell: true }, do: { ac: "5", use: {} } }),
    react("aimedAt", { spend: { spell: true }, if: { item: ["magic-missile"] }, do: { turnToMiss: true, use: {} } })
  ],
  "uncanny-dodge": react("hitBy", { if: { sees: true }, do: { halveDamage: true } }),
  "deflect-attacks": react("hitBy", {
    if: { any: [{ damageType: ["bludgeoning", "piercing", "slashing"] }, { selfHas: "deflect-energy" }] },
    do: { reduceDamage: "1d10 + @abilities.dex.mod + @classes.monk.levels" }
  }),
  "parry-maneuver": react("hitBy", {
    spend: { item: "combat-superiority" },
    if: { melee: true },
    do: { reduceDamage: "1d(@sw.superiority) + max(@abilities.str.mod, @abilities.dex.mod)" }
  }),
  parry: react("hitBy", { if: { melee: true, hitByAtMost: 6 }, do: { ac: "@prof" } }),
  "defensive-duelist": [
    react("hitBy", {
      if: { melee: true },
      do: {
        ac: "@prof",
        effect: { to: "self", source: "defensive-duelist", name: "Defensive Duelist", until: "sourceStart" }
      }
    }),
    { when: "attacked", holder: "effect", if: { melee: true }, do: { bonus: "-@prof" } }
  ],
  "stones-endurance": react("hitBy", { spend: { uses: true }, do: { reduceDamage: "1d12 + @abilities.con.mod" } }),
  // The effect is there before the damage is dealt, so it covers this hit and the rest of the turn.
  "superior-hunters-defense": [
    react("hitBy", {
      do: {
        effect: {
          to: "self",
          source: "superior-hunters-defense",
          name: "Superior Defense: {type}",
          until: "turnEnd"
        }
      }
    }),
    { when: "hurting", holder: "effect", if: { effectNamesType: true }, do: { resist: DAMAGE_TYPES } }
  ],
  "shadowy-dodge": react("hitBy", {
    do: { reroll: { mode: "lower" }, note: "hit or miss, it can then teleport up to 30 feet." }
  }),
  "beguiling-defenses": react("hitBy", {
    spend: { uses: true },
    if: { sees: true },
    do: { halveDamage: true, mark: "beguiled" }
  }),
  "warding-flare": [
    react("hitBy", {
      spend: { uses: true },
      if: { otherWithin: 30, sees: true },
      do: { reroll: { mode: "lower" }, mark: "flared" }
    }),
    react("allyHitBy", {
      spend: { uses: true },
      if: { otherWithin: 30, sees: true },
      do: { reroll: { mode: "lower" }, mark: "flared" }
    })
  ],
  "cutting-words": [
    react("hitBy", {
      spend: { item: "bardic-inspiration" },
      if: { otherWithin: 60 },
      do: { bonus: "-1d(@sw.bardic)" }
    }),
    react("allyHitBy", {
      spend: { item: "bardic-inspiration" },
      if: { otherWithin: 60 },
      do: { bonus: "-1d(@sw.bardic)" }
    })
  ],
  interception: react("allyHitBy", { if: { allyNearSelf: 5, sees: true }, do: { reduceDamage: "1d10 + @prof" } }),
  protection: [
    react("allyHitBy", {
      if: { allyNearSelf: 5, selfShield: true, sees: true },
      do: {
        reroll: { mode: "lower" },
        effect: { to: "victim", source: "protection", name: "Protected", until: "sourceStart" }
      }
    }),
    // As long as the one who protects stays near.
    { when: "attacked", holder: "effect", if: { originWithin: 5 }, do: { disadvantage: true } }
  ],
  "illusory-self": react("hitBy", { spend: { uses: true }, do: { turnToMiss: true } }),
  riposte: react("missedBy", {
    spend: { item: "combat-superiority" },
    if: { melee: true, otherInReach: true },
    do: { strike: { add: "1d(@sw.superiority)" } }
  }),
  "hellish-rebuke": react("damagedBy", {
    spend: { spell: true },
    if: { otherWithin: 60, sees: true },
    do: { use: { target: "other" } }
  }),
  "storms-thunder": react("damagedBy", {
    spend: { uses: true },
    if: { otherWithin: 60 },
    do: { damageOther: { formula: "1d8", type: "thunder" } }
  }),
  retaliation: react("damagedBy", {
    if: { otherWithin: 5, otherInReach: true },
    do: { strike: {} }
  }),
  counterspell: react("cast", {
    spend: { spell: true },
    if: { otherWithin: 60, sees: true, hostile: true },
    do: { counter: true }
  }),
  "fire-shield": [
    {
      when: "hitBy",
      holder: "effect",
      if: { melee: true, otherWithin: 5, not: { effectName: "chill" } },
      do: { damageOther: { formula: "2d8", type: "fire" } }
    },
    {
      when: "hitBy",
      holder: "effect",
      if: { melee: true, otherWithin: 5, effectName: "chill" },
      do: { damageOther: { formula: "2d8", type: "cold" } }
    }
  ],
  "armor-of-agathys": [
    {
      when: "hitBy",
      holder: "effect",
      if: { melee: true, selfTempHp: true },
      do: { damageOther: { formula: "5 * @spellLevel", type: "cold" } }
    },
    { when: "damagedBy", holder: "effect", if: { selfTempHp: false }, do: { endEffect: true } }
  ],

  // Turning a failure around
  "heroic-inspiration": [
    { when: "miss", ask: true, spend: { inspiration: true }, do: { reroll: { mode: "replace" } } },
    ...["selfSaveFailed", "checkFailed"].map(when => ({
      when,
      ask: true,
      spend: { inspiration: true },
      do: { reroll: { mode: "replace" } }
    }))
  ],
  "stroke-of-luck": [
    { when: "miss", ask: true, spend: { uses: true }, do: { turnToHit: true } },
    ...["selfSaveFailed", "checkFailed"].map(when => ({
      when,
      ask: true,
      spend: { uses: true },
      do: { autoSucceed: true }
    }))
  ],
  "boon-of-fate": [
    { when: "miss", ask: true, spend: { uses: true }, if: { missedByAtMost: 8 }, do: { bonus: "2d4" } },
    ...["selfSaveFailed", "checkFailed"].map(when => ({
      when,
      ask: true,
      spend: { uses: true },
      if: { missedByAtMost: 8 },
      do: { bonus: "2d4" }
    }))
  ],
  // Decided before the d20 is rolled: Advantage for its own, Disadvantage for whoever attacks it.
  lucky: [
    ...["aiming", "bracing"].map(when => ({ when, ask: true, spend: { uses: true }, do: { advantage: true } })),
    { when: "facing", ask: true, spend: { uses: true }, do: { disadvantage: true } }
  ],
  "seeking-spell": {
    when: "miss",
    ask: true,
    spend: { item: "font-of-magic" },
    group: "metamagic",
    if: { spell: true },
    do: { reroll: { mode: "replace" } }
  },
  "precision-attack": {
    when: "miss",
    ask: true,
    spend: { item: "combat-superiority" },
    if: { missedByAtMost: 12 },
    do: { bonus: "1d(@sw.superiority)" }
  },
  "peerless-skill": ["miss", "checkFailed"].map(when => ({
    when,
    ask: true,
    spend: { item: "bardic-inspiration" },
    if: { missedByAtMost: 12 },
    do: { bonus: "1d(@sw.bardic)", refund: true }
  })),
  "bardic-inspiration": [
    {
      when: "checkFailed",
      holder: "effect",
      ask: true,
      if: { missedByAtMost: 12 },
      do: { bonus: "1d(@origin.bardic)", consume: true }
    },
    {
      when: "miss",
      holder: "effect",
      ask: true,
      if: { missedByAtMost: 12 },
      do: { bonus: "1d(@origin.bardic)", consume: true }
    },
    {
      when: "selfSaveFailed",
      holder: "effect",
      ask: true,
      if: { missedByAtMost: 12 },
      do: { bonus: "1d(@origin.bardic)", consume: true }
    }
  ],
  "dark-ones-own-luck": ["selfSaveFailed", "checkFailed"].map(when => ({
    when,
    ask: true,
    spend: { uses: true },
    if: { missedByAtMost: 10 },
    do: { bonus: "1d10" }
  })),
  indomitable: {
    when: "selfSaveFailed",
    ask: true,
    spend: { uses: true },
    do: { reroll: { mode: "replace", bonus: "@classes.fighter.levels" } }
  },
  "disciplined-survivor": {
    when: "selfSaveFailed",
    ask: true,
    spend: { item: "monks-focus" },
    do: { reroll: { mode: "replace" } }
  },
  "fanatical-focus": {
    when: "selfSaveFailed",
    ask: true,
    spend: { uses: true },
    if: { selfEffect: "rage" },
    do: { reroll: { mode: "replace", bonus: "@sw.rage" } }
  },
  "mage-slayer": [
    {
      when: "selfSaveFailed",
      ask: true,
      spend: { uses: true },
      if: { saveAbility: ["int", "wis", "cha"] },
      do: { autoSucceed: true }
    },
    { when: "breaking", do: { disadvantage: true } }
  ],

  // Saving throws
  "aura-of-protection": {
    when: "save",
    holder: "aura",
    radius: "@sw.aura",
    do: { bonus: "max(1, @abilities.cha.mod)" }
  },
  "circle-of-power": [
    { when: "effects", holder: "use", do: { effectNamed: "none" } },
    {
      when: "save",
      holder: "aura",
      radius: 30,
      if: { againstSpell: true },
      do: { advantage: true, unharmed: true }
    }
  ],
  brave: versus("frightened"),
  "dwarven-resilience": versus("poisoned"),
  "fey-ancestry": versus("charmed"),
  "psychic-defenses": versus("charmed", "frightened"),
  "magic-resistance": { when: "save", if: { againstSpell: true }, do: { advantage: true } },
  "spell-resistance": [
    { when: "save", if: { againstSpell: true }, do: { advantage: true } },
    { when: "hurting", if: { againstSpell: true }, do: { resist: DAMAGE_TYPES } }
  ],
  evasion: {
    when: "save",
    if: { saveAbility: ["dex"], not: { selfStatus: ["incapacitated"] } },
    do: { evasion: true }
  },
  // Shared with whoever saves against the same effect within 5 feet.
  "leading-evasion": {
    when: "save",
    holder: "aura",
    radius: 5,
    if: { saveAbility: ["dex"], not: { selfStatus: ["incapacitated"] } },
    do: { evasion: true }
  },

  // Staying up
  "relentless-endurance": { when: "dropped", spend: { uses: true }, do: { setHp: "1" } },
  "undead-fortitude": {
    when: "dropped",
    if: { not: [{ takenType: ["radiant"] }, { critical: true }] },
    do: { setHp: "1", save: { ability: "con", dc: "5 + @damage" } }
  },
  "boon-of-recovery": {
    when: "dropped",
    ask: true,
    spend: { uses: true },
    do: { setHp: "1 + floor(@attributes.hp.max / 2)" }
  },
  "death-ward": { when: "dropped", holder: "effect", do: { setHp: "1", endEffect: true } }
};
