/** Player's Handbook 2024: classes and subclasses beyond what the tables sorted by mechanic already hold. */
import { lasting, untilGiverUnable, untilUnable } from "./blocks.mjs";

const HIT = { any: [{ weapon: true }, { unarmed: true }] };
const RAGING = { selfEffect: "rage" };
const STILL = [{ key: "system.attributes.movement.multiplier", type: "override", value: "0" }];
const PHYSICAL = ["bludgeoning", "piercing", "slashing"];
const MAGICAL = ["acid", "cold", "fire", "lightning", "poison", "thunder"];
const CHANNEL = ["channel-divinity-paladin", "channel-divinity"];
const DIE = "1d(@sw.superiority)";

const react = (when, rule) => ({ when, ask: true, cost: "reaction", ...rule });
/** When the item itself is used. */
const uses = (act, more = {}) => ({ when: "used", holder: "use", ...more, do: act });
/** Using the item puts an effect on oneself, unless the item already brings one. */
const grants = (source, name, more = {}) =>
  uses({ effect: { to: "self", source, name, ...more } }, { if: { not: { bringsEffect: true } } });
/** Resistance while an effect lasts, or always. Skipped where dnd5e already counts it. */
const resists = (types, cond = {}) => ({
  when: "hurting",
  if: { not: { carriesEffect: true }, ...cond },
  do: { resist: types }
});
const maneuver = act => uses(act, { spend: { item: "combat-superiority", unlessPaid: true } });
/** An option taken each time Rage starts: it replaces the one before. */
const totem = (source, name, label, more = {}) => ({
  when: "used",
  ask: true,
  group: source,
  label: `${name}: ${label}`,
  if: { item: ["rage"] },
  do: { effect: { to: "self", source, name, seconds: 600, ...more.effect }, ...more.do }
});
const during = name => ({ effectName: name, ...RAGING });

const BARBARIAN = {
  "instinctive-pounce": {
    when: "used",
    if: { item: ["rage"] },
    do: { stride: { half: true } }
  },
  "indomitable-might": { when: "save", if: { saveAbility: ["str"] }, do: { minTotal: "@abilities.str.value" } },
  "travel-along-the-tree": {
    when: "used",
    if: { item: ["rage"] },
    do: { teleport: 60, note: "on later turns while raging it can do it again with a Bonus Action." }
  },
  "vitality-of-the-tree": {
    when: "turnStart",
    ask: true,
    label: "Life-Giving Force",
    if: { ...RAGING, inCombat: true, allyNearSelf: 10 },
    do: { pick: { who: "ally", within: 10 }, tempHpOther: "(@sw.rage)d6" }
  },
  "rage-of-the-wilds": [
    totem("rage-of-the-wilds", "Bear", "Resistance to almost everything"),
    totem("rage-of-the-wilds", "Eagle", "Disengage and Dash", { do: { mark: "disengage", dash: true } }),
    totem("rage-of-the-wilds", "Wolf", "allies have Advantage near you"),
    lasting("hurting", { resist: [...PHYSICAL, ...MAGICAL] }, during("bear")),
    {
      ...lasting("turnStart", { mark: "disengage", dash: true }, { ...during("eagle"), inCombat: true }),
      ask: true,
      cost: "bonus",
      label: "Eagle: Disengage and Dash"
    },
    {
      when: "attack",
      holder: "aura",
      around: "other",
      radius: 5,
      if: { holderEffect: ["Wolf"], all: [{ holderEffect: ["rage"] }], not: { selfIsHolder: true } },
      do: { advantage: true }
    }
  ],
  "power-of-the-wilds": [
    totem("power-of-the-wilds", "Falcon", "fly without armor", {
      effect: {
        changes: [{ key: "system.attributes.movement.fly", type: "upgrade", value: "@attributes.movement.walk" }]
      }
    }),
    totem("power-of-the-wilds", "Lion", "enemies near you struggle to hit others"),
    totem("power-of-the-wilds", "Ram", "knock prone on a melee hit"),
    {
      when: "attack",
      holder: "aura",
      foes: true,
      radius: 5,
      if: { holderEffect: ["Lion"], all: [{ holderEffect: ["rage"] }], not: { otherIsHolder: true } },
      do: { disadvantage: true }
    },
    lasting("hit", { status: ["prone"] }, { ...during("ram"), melee: true, otherMaxSize: "lg" })
  ],
  "branches-of-the-tree": react("otherTurnStart", {
    if: { ...RAGING, hostile: true, otherWithin: 30, sees: true },
    do: {
      save: {
        ability: "str",
        dcBest: ["str"],
        source: "branches-of-the-tree",
        name: "Held by Branches",
        // Of the turn that has just begun, its own.
        until: "turnEnd",
        changes: STILL,
        note: "You can teleport it to a space within 5 feet of you."
      }
    }
  }),
  "battering-roots": ["Push", "Topple"].map(name => ({
    when: "hit",
    ask: true,
    group: "battering-roots",
    label: `Battering Roots: ${name}`,
    if: {
      weapon: true,
      melee: true,
      ownTurn: true,
      property: ["hvy", "ver"],
      ...(name === "Push" ? { otherMaxSize: "lg" } : {})
    },
    do:
      name === "Push"
        ? { push: 10 }
        : { save: { ability: "con", dc: "8 + @abilities.str.mod + @prof", status: ["prone"] } }
  })),
  "rage-of-the-gods": [
    {
      when: "used",
      ask: true,
      spend: { uses: true },
      if: { item: ["rage"] },
      do: {
        effect: {
          to: "self",
          source: "rage-of-the-gods",
          name: "Rage of the Gods",
          seconds: 60,
          changes: [
            { key: "system.attributes.movement.fly", type: "upgrade", value: "@attributes.movement.walk" },
            { key: "system.attributes.movement.hover", type: "override", value: "true" }
          ]
        }
      }
    },
    lasting("hurting", { resist: ["necrotic", "psychic", "radiant"] }, RAGING),
    react("allyDropped", {
      label: "Rage of the Gods: Revivification",
      spend: { item: "rage" },
      if: { selfEffect: "rage-of-the-gods", otherWithin: 30 },
      do: { setHp: "@classes.barbarian.levels" }
    })
  ]
};

const inspired = { item: ["bardic-inspiration"] };
const BARD = {
  "dazzling-footwork": [
    {
      when: "used",
      ask: true,
      label: "Agile Strikes",
      if: { ...inspired, unarmored: true },
      do: { strike: { with: "unarmed", orNear: true } }
    },
    {
      when: "damage",
      if: { unarmed: true, unarmored: true, not: { carriesEffect: true } },
      do: { replaceDamage: { formula: "1d(@sw.bardic) + @abilities.dex.mod", type: "bludgeoning" } }
    }
  ],
  "tandem-footwork": {
    when: "initiative",
    ask: true,
    spend: { item: "bardic-inspiration" },
    do: {
      pick: { who: "ally", self: true, within: 30, all: true, roll: "same" },
      addInitiative: "1d(@sw.bardic)"
    }
  },
  "beguiling-magic": ["charmed", "frightened"].map(status => ({
    when: "used",
    ask: true,
    group: "beguiling-magic",
    label: `Beguiling Magic: ${status}`,
    spend: { uses: true },
    if: { slotSpell: true, school: ["enc", "ill"] },
    do: { pick: { who: "enemy", within: 60 }, save: { ability: "wis", status: [status], seconds: 60 } }
  })),
  "mantle-of-majesty": {
    when: "targeted",
    if: { item: ["command", "mantle-of-majesty"], otherStatusMine: ["charmed"] },
    do: { autoFail: true }
  },
  "inspiring-movement": react("otherTurnEnd", {
    spend: { item: "bardic-inspiration" },
    if: { hostile: true, otherWithin: 5, sees: true },
    do: {
      stride: { half: true, safe: true },
      note: "then one ally within 30 feet can do the same with its Reaction."
    }
  }),
  "mantle-of-inspiration": uses(
    {
      pick: { who: "ally", within: 60, all: true, count: "max(1, @abilities.cha.mod)", roll: "same" },
      tempHpOther: "2 * 1d(@sw.bardic)",
      note: "each can use its Reaction to move up to its Speed without Opportunity Attacks."
    },
    { spend: { item: "bardic-inspiration", unlessPaid: true }, if: { not: { healing: true } } }
  ),
  "unbreakable-majesty": [
    grants("unbreakable-majesty", "Unbreakable Majesty", { seconds: 60 }),
    { when: "hitBy", holder: "effect", limit: "target", do: { saveOrMiss: "cha" } },
    untilUnable
  ],
  "battle-magic": {
    when: "used",
    ask: true,
    cost: "bonus",
    if: { spell: true, cost: ["action"], ownTurn: true },
    do: { strike: { orNear: true } }
  }
};

const improvedStrikes = {
  when: "used",
  ask: true,
  label: "Improved Potent Spellcasting",
  limit: "ownTurn",
  if: { cantrip: true, dealsDamage: true, classLevel: { cleric: 14 } },
  do: { pick: { who: "ally", self: true, within: 60 }, tempHpOther: "2 * @abilities.wis.mod" }
};
const CLERIC = {
  "blessed-strikes-potent-spellcasting": improvedStrikes,
  "guided-strike": react("allyMissed", {
    spend: { item: ["channel-divinity-cleric", "channel-divinity"] },
    if: { missedByAtMost: 10, allyNearSelf: 30 },
    do: { bonus: "10" }
  }),
  "improved-warding-flare": {
    when: "attackNearby",
    ask: true,
    limit: "turn",
    if: { spent: ["flared"] },
    do: { pick: { who: "ally", self: true, within: 60 }, tempHpOther: "2d6 + @abilities.wis.mod" }
  },
  "corona-of-light": [
    grants("corona-of-light", "Corona of Light", { seconds: 60 }),
    {
      when: "save",
      holder: "aura",
      foes: true,
      radius: 60,
      if: {
        holderEffect: ["corona-of-light"],
        damageType: ["fire", "radiant"],
        any: [{ againstSpell: true }, { otherIsHolder: true }]
      },
      do: { disadvantage: true }
    }
  ],
  "invoke-duplicity": [
    {
      when: "aiming",
      ask: true,
      label: "Invoke Duplicity (illusion within 5 ft of the target)",
      if: { selfEffect: "invoke-duplicity", otherWithin: 5 },
      do: { advantage: true }
    },
    lasting("ended", { heal: "@classes.cleric.levels" }, { selfHas: ["improved-duplicity"] }),
    untilUnable
  ],
  "tricksters-transposition": {
    when: "used",
    if: { item: ["invoke-duplicity"] },
    do: { note: "it can swap places with the illusion, now and whenever it moves it." }
  },
  "radiance-of-the-dawn": uses({ note: "magical Darkness in the area, from spells such as Darkness, is dispelled." }),
  "preserve-life": { when: "damage", holder: "use", if: { healing: true }, do: { share: "half" } },
  "blessing-of-the-trickster": uses(
    {
      effect: {
        source: "blessing-of-the-trickster",
        name: "Blessing of the Trickster",
        changes: [{ key: "system.skills.ste.roll.mode", type: "add", value: "1" }]
      }
    },
    { if: { not: { bringsEffect: true } } }
  ),
  "war-priest": uses({ strike: { orNear: true } }, { if: { not: { attack: true } } }),
  "avatar-of-battle": resists(PHYSICAL)
};

const woe = when =>
  react(when, { label: "Cosmic Omen: Woe", spend: { uses: true }, if: { otherWithin: 30 }, do: { bonus: "-1d6" } });
const weal = when =>
  react(when, {
    label: "Cosmic Omen: Weal",
    spend: { uses: true },
    if: { allyNearSelf: 30, missedByAtMost: 6 },
    do: { bonus: "1d6" }
  });
const DRUID = {
  "moonlight-step": uses({ effect: { to: "self", source: "steady-aim", name: "Moonlight Step", until: "turnEnd" } }),
  "natures-ward": { when: "afflicted", do: { immune: ["poisoned"] } },
  "improved-circle-forms": {
    when: "save",
    if: { saveAbility: ["con"], selfStatus: ["transformed"], not: { carriesEffect: true } },
    do: { bonus: "@abilities.wis.mod" }
  },
  "wrath-of-the-sea": [
    untilUnable,
    { when: "saveFailed", holder: "use", if: { otherMaxSize: "lg" }, do: { push: 15 } },
    ...[5, 10].map(within => ({
      when: "turnStart",
      ask: true,
      cost: "bonus",
      if: {
        inCombat: true,
        selfEffect: "wrath-of-the-sea",
        ...(within === 10 ? { selfHas: ["aquatic-affinity"] } : { not: { selfHas: ["aquatic-affinity"] } })
      },
      do: {
        pick: { who: "enemy", within },
        save: {
          ability: "con",
          damage: { formula: "(max(1, @abilities.wis.mod))d6", type: "cold" },
          push: 15,
          pushUpTo: "lg"
        }
      }
    }))
  ],
  "natures-sanctuary": {
    when: "zoneInside",
    holder: "zone",
    if: { not: { hostile: true } },
    do: { effect: { name: "Nature's Sanctuary", status: ["coverHalf"] } }
  },
  stormborn: resists(["cold", "lightning", "thunder"], { selfEffect: "wrath-of-the-sea" }),
  "starry-form": [
    {
      when: "used",
      ask: true,
      label: "Starry Form: Chalice",
      if: { healing: true, slotSpell: true, selfEffect: "starry-form" },
      do: {
        pick: { who: "ally", self: true, within: 30, down: true },
        healOther: "(1 + min(1, floor(@classes.druid.levels / 10)))d8 + @abilities.wis.mod"
      }
    },
    lasting(
      "turnStart",
      { note: "it can throw a luminous arrow with a Bonus Action." },
      { effectName: "archer", inCombat: true }
    ),
    lasting(
      "concentration",
      { minD20: 10 },
      { effectName: "dragon", any: [{ bareEffect: true }, { selfHas: ["twinkling-constellations"] }] }
    )
  ],
  "full-of-stars": resists(PHYSICAL, { selfEffect: "starry-form" }),
  "cosmic-omen": [woe("hitBy"), woe("allyHitBy"), weal("allyMissed"), weal("allySaveFailed")]
};

const guarded = name => ({
  effect: {
    source: name,
    name: name === "evasive-footwork" ? "Evasive Footwork" : "Bait and Switch",
    until: "sourceStart",
    changes: [{ key: "system.attributes.ac.bonus", type: "add", value: { roll: DIE } }]
  }
});
const thrust = (name, act) => ({
  when: "hit",
  ask: true,
  limit: "ownTurn",
  group: "psionic-strike",
  label: `Psionic Strike and ${name}`,
  spend: { item: "psionic-power" },
  if: { weapon: true, otherWithin: 30 },
  do: {
    addDamage: { formula: "1d(@sw.psionic) + @abilities.int.mod", type: "force" },
    save: { ability: "str", dcBest: ["int"], ...act }
  }
});
/** The cantrip or spell takes the place of one attack of the Attack action; the others are still there. */
const instead = (label, cond) => ({
  when: "used",
  ask: true,
  limit: "ownTurn",
  label,
  if: { spell: true, cost: ["action"], ownTurn: true, ...cond },
  do: { strike: { orNear: true } }
});
const FIGHTER = {
  // dnd5e already gives the Advantage on death saves and offers the healing.
  survivor: { when: "save", if: { saveAbility: ["death"] }, do: { criticalFrom: 18 } },
  "telekinetic-master": [
    {
      when: "used",
      ask: true,
      cost: "bonus",
      if: { item: ["telekinesis"], ownTurn: true },
      do: { strike: { with: "basic", orNear: true } }
    },
    {
      when: "turnStart",
      ask: true,
      cost: "bonus",
      if: { concentratingOn: ["telekinesis"], inCombat: true },
      do: { strike: { with: "basic", orNear: true } }
    }
  ],
  "war-magic": instead("War Magic: your other attack", { cantrip: true }),
  "improved-war-magic": instead("Improved War Magic: your other attack", { slotSpell: true, spellAtMost: 2 }),
  "remarkable-athlete": {
    when: "hit",
    if: { critical: true, inCombat: true },
    do: { stride: { half: true, safe: true } }
  },
  relentless: {
    when: "paying",
    limit: "turn",
    if: { inCombat: true },
    do: { waive: { item: "combat-superiority", die: 8 } }
  },
  "commanders-strike": maneuver({
    pick: { who: "ally" },
    commandStrike: { add: DIE }
  }),
  rally: uses(
    { pick: { who: "ally", within: 30 }, tempHpOther: `${DIE} + floor(@classes.fighter.levels / 2)` },
    { spend: { item: "combat-superiority", unlessPaid: true }, if: { not: { healing: true } } }
  ),
  "evasive-footwork": maneuver({
    mark: "disengage",
    effect: { ...guarded("evasive-footwork").effect, to: "self" }
  }),
  "bait-and-switch": maneuver({
    pick: { who: "ally", self: true, within: 5 },
    ...guarded("bait-and-switch"),
    note: "you and the ally switch places without provoking Opportunity Attacks."
  }),
  "lunging-attack": [
    maneuver({
      dash: true,
      effect: { to: "self", source: "lunging-attack", name: "Lunging Attack", until: "turnEnd" }
    }),
    lasting(
      "hit",
      { addDamage: { formula: DIE, type: "weapon" }, consume: true },
      { melee: true, ...HIT, ownTurn: true }
    )
  ],
  "telekinetic-adept": [thrust("Topple", { status: ["prone"] }), thrust("Push 10 ft", { push: 10 })],
  "guarded-mind": [
    resists(["psychic"]),
    {
      when: "turnStart",
      ask: true,
      spend: { item: "psionic-power" },
      if: { selfStatus: ["charmed", "frightened"] },
      do: { endStatus: ["charmed", "frightened"] }
    }
  ],
  "bulwark-of-force": [
    uses(
      {
        pick: { who: "ally", self: true, within: 30, all: true, count: "max(1, @abilities.int.mod)" },
        effect: { source: "bulwark-of-force", name: "Bulwark of Force", status: ["coverHalf"], seconds: 60 }
      },
      { if: { not: { bringsEffect: true } } }
    ),
    untilGiverUnable("bulwark-of-force")
  ],
  "arcane-charge": {
    when: "used",
    if: { item: ["action-surge"] },
    do: { teleport: 30 }
  }
};

const MONK = {
  "martial-arts": {
    when: "used",
    ask: true,
    cost: "bonus",
    label: "Martial Arts: Bonus Unarmed Strike",
    if: { attack: true, ownTurn: true, cost: ["action"], unarmored: true, any: [{ weapon: true }, { unarmed: true }] },
    do: { strike: { with: "unarmed", orNear: true } }
  },
  "slow-fall": react("falling", { do: { reduceDamage: "5 * @classes.monk.levels" } }),
  "fleet-step": {
    when: "used",
    ask: true,
    limit: "ownTurn",
    label: "Fleet Step: Step of the Wind",
    if: { cost: ["bonus"], ownTurn: true, not: { activityName: "step of the wind" } },
    do: { dash: true, mark: "disengage" }
  },
  // The strikes of a Flurry; healing with them is done from the item itself.
  "flurry-of-healing-and-harm": {
    when: "paying",
    limit: "turn",
    spend: { uses: true },
    if: { spent: ["flurry"] },
    do: { waive: { group: "hand-of-harm" } }
  },
  "hand-of-ultimate-mercy": {
    when: "used",
    holder: "use",
    do: { cureAll: ["dead", "unconscious", "blinded", "deafened", "paralyzed", "poisoned", "stunned"] }
  },
  "deflect-attacks": {
    when: "deflected",
    ask: true,
    label: "Deflect Attacks: send it back",
    spend: { item: "monks-focus" },
    if: {
      any: [
        { melee: true, otherWithin: 5 },
        { ranged: true, otherWithin: 60 }
      ]
    },
    do: {
      save: {
        ability: "dex",
        dcBest: ["wis"],
        damage: { formula: "2d(@sw.martial) + @abilities.dex.mod", type: "weapon" }
      }
    }
  },
  "heightened-focus": [
    {
      when: "used",
      // In Monk's Focus the activity for a Focus Point heals by itself, and the free one brings nothing.
      if: { item: ["patient-defense"] },
      do: { tempHp: "2d(@sw.martial)" }
    },
    {
      when: "used",
      if: { any: [{ item: ["step-of-the-wind"] }, { item: ["monks-focus"], activityName: "step of the wind (focus" }] },
      do: { note: "it can take along a willing creature within 5 feet, Large or smaller." }
    }
  ],
  "physicians-touch": {
    when: "used",
    if: { item: ["hand-of-healing"] },
    do: { cure: ["blinded", "deafened", "paralyzed", "poisoned", "stunned"] }
  },
  "quivering-palm": [
    {
      when: "hit",
      ask: true,
      spend: { item: "monks-focus", amount: 4 },
      if: { unarmed: true, not: { otherEffectMine: "quivering-palm" } },
      // Only one creature at a time: those in another one end.
      do: {
        endMine: "quivering-palm",
        effect: { source: "quivering-palm", name: "Lethal Vibrations", seconds: "@classes.monk.levels * 86400" }
      }
    },
    ...["saveMade", "saveFailed"].map(when => ({ when, holder: "use", do: { endMine: "quivering-palm" } }))
  ],
  "shadow-step": [
    uses({ effect: { to: "self", source: "shadow-step", name: "Shadow Step", until: "turnEnd" } }),
    lasting("attack", { advantage: true, consume: true }, { melee: true })
  ],
  "improved-shadow-step": {
    when: "used",
    ask: true,
    spend: { item: "monks-focus" },
    if: { item: ["shadow-step"] },
    do: { strike: { with: "unarmed", orNear: true } }
  }
};

const shelteredBySmite = { holderEffect: ["smite-of-protection"] };
const PALADIN = {
  "lay-on-hands": {
    when: "used",
    holder: "use",
    if: { activityName: "poison" },
    do: { cureAll: ["poisoned"] }
  },
  "aura-of-alacrity": {
    when: "turnStart",
    holder: "aura",
    radius: "@sw.aura",
    if: { inCombat: true, not: { selfIsHolder: true } },
    do: {
      effect: {
        source: "aura-of-alacrity",
        name: "Aura of Alacrity",
        until: "targetEnd",
        changes: [{ key: "system.attributes.movement.bonus", type: "add", value: "10" }]
      }
    }
  },
  "smite-of-protection": [
    {
      when: "used",
      limit: "ownTurn",
      if: { spent: ["smited"] },
      do: { effect: { to: "self", source: "smite-of-protection", name: "Smite of Protection", until: "sourceStart" } }
    },
    { when: "attacked", holder: "aura", radius: "@sw.aura", if: shelteredBySmite, do: { bonus: "-2" } },
    {
      when: "save",
      holder: "aura",
      radius: "@sw.aura",
      if: { ...shelteredBySmite, saveAbility: ["dex"] },
      do: { bonus: "2" }
    },
    // An aura's bonus skips its own source, so the paladin has it from the effect.
    lasting("attacked", { bonus: "-2" }),
    lasting("save", { bonus: "2" }, { saveAbility: ["dex"] })
  ],
  "inspiring-smite": {
    when: "used",
    ask: true,
    limit: "ownTurn",
    spend: { item: CHANNEL },
    if: { spent: ["smited"] },
    do: {
      pick: { who: "ally", self: true, within: 30, all: true, roll: "split" },
      tempHpOther: "2d8 + @classes.paladin.levels"
    }
  },
  "living-legend": [
    { ...lasting("miss", { turnToHit: true }, { weapon: true }), limit: "ownTurn" },
    react("selfSaveFailed", { holder: "effect", do: { reroll: { mode: "replace" } } })
  ],
  "holy-nimbus": [
    // The damage is for the enemies that start their turn in the aura, not for the use itself.
    uses({ noDamage: true }),
    {
      when: "otherTurnStart",
      if: { selfEffect: "holy-nimbus", hostile: true, otherWithin: 30 },
      do: { damageOther: { formula: "@abilities.cha.mod + @prof", type: "radiant" } }
    },
    { when: "save", if: { selfEffect: "holy-nimbus", otherType: ["fiend", "undead"] }, do: { advantage: true } }
  ],
  "elder-champion": {
    when: "save",
    holder: "aura",
    foes: true,
    radius: "@sw.aura",
    if: { holderEffect: ["elder-champion"], otherIsHolder: true },
    do: { disadvantage: true }
  },
  "relentless-avenger": {
    when: "hit",
    if: { opportunityAttack: true },
    do: {
      effect: { source: "relentless-avenger", name: "Halted", until: "turnEnd", changes: STILL },
      stride: { half: true, safe: true }
    }
  },
  "soul-of-vengeance": react("attackNearby", {
    if: { otherEffectMine: "vow-of-enmity", otherInReach: true },
    do: { strike: {} }
  }),
  "avenging-angel": [
    {
      when: "otherTurnStart",
      if: { selfEffect: "avenging-angel", hostile: true, otherWithin: 30, not: { otherEffectMine: "avenging-angel" } },
      do: {
        save: {
          ability: "wis",
          dcBest: ["cha"],
          source: "avenging-angel",
          name: "Dread Aura",
          status: ["frightened"],
          seconds: 60
        }
      }
    },
    lasting("damagedBy", { endEffect: true }, { effectName: "dread aura" }),
    lasting("attacked", { advantage: true }, { effectName: "dread aura" })
  ]
};

const twist = status =>
  react("saveNearby", {
    label: `Beguiling Twist: ${status === "charmed" ? "Charm" : "Frighten"}`,
    group: "beguiling-twist",
    if: { otherWithin: 120, againstStatus: ["charmed", "frightened"], sees: true },
    do: {
      pick: { who: "enemy", within: 120 },
      save: {
        ability: "wis",
        dcBest: ["wis"],
        source: "beguiling-twist",
        status: [status],
        seconds: 60,
        repeat: "turnEnd"
      }
    }
  });
const afterDread = (label, act) => ({
  when: "used",
  ask: true,
  limit: "ownTurn",
  group: "stalkers-flurry",
  label: `Stalker's Flurry: ${label}`,
  if: { spent: ["dread-strike"] },
  do: act
});
const multiattack = ask => [
  {
    when: "hitBy",
    ...(ask ? { ask, limit: "target" } : {}),
    do: { effect: { source: "multiattack-defense", name: "Multiattack Defense", until: "turnEnd" } }
  }
];
const fumbles = { when: "attack", holder: "effect", if: { otherIsOrigin: true }, do: { disadvantage: true } };
const RANGER = {
  // Ambusher's Leap: the first turn of every combat.
  "dread-ambusher": {
    when: "initiative",
    do: {
      effect: {
        to: "self",
        source: "ambushers-leap",
        name: "Ambusher's Leap",
        until: "targetEnd",
        changes: [{ key: "system.attributes.movement.bonus", type: "add", value: "10" }]
      }
    }
  },
  "beguiling-twist": [
    { when: "save", if: { againstStatus: ["charmed", "frightened"] }, do: { advantage: true } },
    twist("charmed"),
    twist("frightened")
  ],
  "stalkers-flurry": [
    afterDread("Sudden Strike", { strike: { target: "near", within: 5 } }),
    afterDread("Mass Fear", {
      burst: {
        ability: "wis",
        dcBest: ["wis"],
        within: 10,
        foes: true,
        effect: { status: ["frightened"], until: "sourceStart" }
      }
    })
  ],
  // Which option was chosen is only on the character's mind, so the general item asks.
  "defensive-tactics": multiattack(true),
  "multiattack-defense": [...multiattack(false), fumbles],
  "escape-the-horde": { when: "attacked", if: { opportunityAttack: true }, do: { disadvantage: true } },
  "relentless-hunter": {
    when: "concentration",
    if: { concentratingOn: ["hunters-mark"] },
    do: { autoSucceed: true }
  }
};

/** The name covers the weapon and the feature that makes it. */
const BLADES = { itemName: "psychic blade" };
const VENOM = { formula: "2d6", type: "poison", unresisted: true };
const ROGUE = {
  "psychic-blades": {
    when: "used",
    ask: true,
    cost: "bonus",
    label: "Second Psychic Blade",
    if: { ...BLADES, attack: true, ownTurn: true },
    do: {
      strike: {
        orNear: true,
        replace: { formula: "1d4 + max(@abilities.str.mod, @abilities.dex.mod)", type: "psychic" }
      }
    }
  },
  "rend-mind": {
    when: "hit",
    ask: true,
    spend: { uses: true },
    if: { ...BLADES, selfHas: ["sneak-attack"], any: [{ advantage: true }, { allyNearOther: 5 }] },
    do: { save: { ability: "wis", dcBest: ["dex"], status: ["stunned"], seconds: 60 } }
  },
  "psychic-veil": uses(
    {
      effect: {
        to: "self",
        source: "psychic-veil-unseen",
        name: "Psychic Veil",
        status: ["invisible"],
        seconds: 3600
      }
    },
    { if: { not: { bringsEffect: true } } }
  ),
  "thiefs-reflexes": {
    when: "initiative",
    do: {
      note: "it takes two turns in the first round. The second is at its Initiative minus 10: add it to the tracker."
    }
  },
  "supreme-sneak": {
    when: "hit",
    ask: true,
    limit: "turn",
    group: "cunning",
    label: "Cunning Strike: Stealth Attack (1d6)",
    if: {
      selfHas: "sneak-attack",
      selfStatus: ["hiding", "invisible"],
      any: [{ property: ["fin"] }, { ranged: true }]
    },
    do: { spendDice: 1, mark: "stays-hidden" }
  },
  "magical-ambush": {
    when: "casting",
    if: { forcesSave: true, selfStatus: ["hiding", "invisible"] },
    do: { burden: true }
  },
  "spell-thief": react("targetedBy", {
    spend: { uses: true },
    if: { hostile: true },
    do: { saveOrMiss: "int" }
  }),
  // Whenever it fails that save, also at the end of its turns.
  "envenom-weapons": {
    when: "hit",
    ask: true,
    limit: "turn",
    group: "cunning",
    label: "Cunning Strike: Envenomed Poison (1d6)",
    if: { selfHas: "sneak-attack", any: [{ property: ["fin"] }, { ranged: true }], not: { disadvantage: true } },
    do: {
      spendDice: 1,
      save: {
        ability: "con",
        dcBest: ["dex"],
        status: ["poisoned"],
        seconds: 60,
        rules: [lasting("turnEnd", { repeatSave: { damage: VENOM } })],
        damage: VENOM
      }
    }
  },
  "death-strike": {
    when: "hit",
    limit: "turn",
    if: {
      firstRound: true,
      any: [{ property: ["fin"] }, { ranged: true }],
      all: [{ any: [{ advantage: true }, { allyNearOther: 5 }] }]
    },
    do: { saveOrDouble: { ability: "con", dcBest: ["dex"] } }
  }
};

const meta = (points, rule) => ({
  when: "casting",
  ask: true,
  group: "metamagic",
  spend: { item: "font-of-magic", amount: points },
  ...rule,
  if: { spell: true, ...rule.if }
});
/** Spells that take one more creature with a higher slot. */
const TWINNABLE = ["animal-friendship", "banishment", "bane", "bless", "blindness-deafness", "charm-person"].concat([
  "charm-monster",
  "command",
  "enhance-ability",
  "fly",
  "hold-monster",
  "hold-person",
  "invisibility",
  "longstrider",
  "spider-climb",
  "telekinesis"
]);
const flat = (when, cond) => react(when, { spend: { uses: true }, if: { ...cond }, do: { reroll: { mode: "flat" } } });
const OTHER_CLASSES = ["artificer", "bard", "cleric", "druid", "paladin", "ranger", "warlock", "wizard"];
const SORCERER = {
  // The data of the feature already raises the save DC.
  "innate-sorcery": {
    when: "attack",
    if: { selfEffect: "innate-sorcery", spell: true, not: { spellClass: OTHER_CLASSES } },
    do: { advantage: true }
  },
  "extended-spell": meta(1, {
    if: { bringsEffect: true },
    do: { extend: true, note: "Advantage on saves to keep Concentration on it." }
  }),
  "twinned-spell": meta(1, { if: { item: TWINNABLE }, do: { moreTargets: 1 } }),
  "transmuted-spell": MAGICAL.map(type =>
    meta(1, {
      label: `Transmuted Spell: ${type}`,
      if: { damageType: MAGICAL, not: { damageType: [type] } },
      do: { retype: { from: MAGICAL.filter(t => t !== type), to: type } }
    })
  ),
  "arcane-apotheosis": {
    when: "paying",
    limit: "turn",
    if: { inCombat: true, selfEffect: "innate-sorcery" },
    do: { waive: { group: "metamagic" } }
  },
  "sorcery-incarnate": {
    when: "choosing",
    if: { selfEffect: "innate-sorcery" },
    do: { pickMore: { group: "metamagic", count: 2 } }
  },
  "clockwork-cavalcade": [
    { when: "damage", holder: "use", if: { healing: true }, do: { share: "full" } },
    uses({ note: "spells of level 6 and lower end on the creatures and objects you choose in the area." })
  ],
  "warping-implosion": { when: "saveFailed", holder: "use", do: { pull: 30 } },
  "restore-balance": [
    flat("hitBy", { advantage: true, otherWithin: 60 }),
    flat("allyHitBy", { advantage: true, otherWithin: 60 }),
    flat("allyMissed", { disadvantage: true, allyNearSelf: 60 })
  ],
  "bastion-of-law": [
    ...[1, 2, 3, 4, 5].map(n => ({
      ...uses({
        pick: { who: "ally", self: true, within: 30 },
        effect: { source: "bastion-of-law", name: `Bastion of Law (${n}d8)`, charges: String(n) }
      }),
      ask: true,
      group: "bastion",
      label: `Bastion of Law: ${n}d8`,
      spend: { item: "font-of-magic", amount: n, unlessPaid: true }
    })),
    {
      when: "hitBy",
      holder: "effect",
      ask: true,
      group: "bastion",
      label: "Bastion of Law: one die",
      do: { reduceDamage: "1d8", useCharge: 1 }
    },
    {
      when: "hitBy",
      holder: "effect",
      ask: true,
      group: "bastion",
      label: "Bastion of Law: every die",
      do: { reduceDamage: "(@charges)d8", consume: true }
    }
  ],
  "trance-of-order": [
    grants("trance-of-order", "Trance of Order", { seconds: 60 }),
    lasting("attacked", { noAdvantage: true }),
    lasting("attack", { minD20: 10 }),
    lasting("save", { minD20: 10 })
  ],
  "wild-magic-surge": {
    when: "used",
    limit: "turn",
    if: { slotSpell: true },
    do: {
      chance: {
        die: 20,
        atLeast: 20,
        do: { note: "Wild Magic Surge! Roll on the table. With Controlled Chaos, roll twice and use either." }
      }
    }
  }
};

const step = (label, act) => ({
  when: "used",
  ask: true,
  group: "steps-of-the-fey",
  label: `Steps of the Fey: ${label}`,
  if: { item: ["misty-step"] },
  do: act
});
const around = more => ({ burst: { ability: "wis", around: "self", within: 5, ...more } });
const searing = {
  spend: { uses: true },
  burst: {
    around: "self",
    within: 30,
    foes: true,
    formula: "2d8 + @abilities.cha.mod",
    type: "radiant",
    effect: { status: ["blinded"], until: "turnEnd" }
  }
};
const RESILIENCE = {
  self: { tempHp: "@classes.warlock.levels + @abilities.cha.mod" },
  others: {
    pick: { who: "ally", within: 60, all: true, count: "5" },
    tempHpOther: "floor(@classes.warlock.levels / 2) + @abilities.cha.mod"
  }
};
const WARLOCK = {
  "steps-of-the-fey": [
    step("Refreshing", { pick: { who: "ally", self: true, within: 10 }, tempHpOther: "1d10" }),
    step(
      "Taunting",
      around({ foes: true, effect: { source: "goading-attack", name: "Taunted", until: "sourceStart" } })
    )
  ],
  "misty-escape": [
    step("Disappearing", {
      effect: {
        to: "self",
        source: "invisibility",
        name: "Disappearing Step",
        status: ["invisible"],
        until: "sourceStart"
      }
    }),
    step("Dreadful", around({ foes: true, formula: "2d10", type: "psychic", none: true })),
    react("damagedBy", { label: "Misty Escape", do: { note: "cast Misty Step now, as this Reaction." } })
  ],
  "beguiling-defenses": {
    when: "damagedBy",
    if: { spent: ["beguiled"] },
    limit: "turn",
    do: { save: { ability: "wis", damage: { formula: "@damage", type: "psychic" } } }
  },
  "bewitching-magic": {
    when: "used",
    if: { slotSpell: true, cost: ["action"], school: ["enc", "ill"] },
    do: { note: "it can cast Misty Step now, as part of the same action and without a slot." }
  },
  "searing-vengeance": [
    {
      when: "turnStart",
      ask: true,
      spend: searing.spend,
      if: { selfStatus: ["unconscious"] },
      do: { heal: "floor(@attributes.hp.max / 2)", endStatus: ["prone"], burst: searing.burst }
    },
    {
      when: "otherTurnStart",
      ask: true,
      spend: searing.spend,
      if: { otherStatus: ["unconscious"], otherWithin: 60, not: { hostile: true } },
      do: { healOther: "floor(@attributes.hp.max / 2)", burst: { ...searing.burst, around: "target" } }
    }
  ],
  "clairvoyant-combatant": [
    lasting("attack", { disadvantage: true }, { otherIsOrigin: true }),
    lasting("attacked", { advantage: true }, { otherIsOrigin: true })
  ],
  "celestial-resilience": [
    { when: "used", if: { item: ["magical-cunning"] }, do: RESILIENCE.self },
    ...["rested", "shortRested"].map(when => ({ when, do: RESILIENCE.self })),
    { when: "used", if: { item: ["magical-cunning"] }, do: RESILIENCE.others },
    ...["rested", "shortRested"].map(when => ({ when, do: RESILIENCE.others }))
  ],
  "psychic-spells": {
    when: "casting",
    ask: true,
    if: { slotSpell: true, dealsDamage: true, not: { damageType: ["psychic"] } },
    do: { retype: { from: [...PHYSICAL, ...MAGICAL, "force", "necrotic", "radiant"], to: "psychic" } }
  },
  "thought-shield": [
    resists(["psychic"]),
    { when: "damagedBy", if: { takenType: ["psychic"] }, do: { damageOther: { formula: "@damage", type: "psychic" } } }
  ],
  "gift-of-the-protectors": {
    when: "allyDropped",
    ask: true,
    label: "Gift of the Protectors (its name is in the book)",
    spend: { uses: true },
    do: { setHp: "1" }
  }
};

const project = react("allyHitBy", {
  label: "Projected Ward",
  // It needs something left in the ward, and the damage itself is the price.
  spend: { item: "arcane-ward", amount: 0 },
  if: { allyNearSelf: 30, sees: true },
  do: { projectWard: true }
});
const foretell = { spend: { die: true }, ask: true, do: { setDie: true } };
const portent = dice => [
  { when: "rested", do: { storeDice: dice } },
  { ...uses({ storeDice: dice }), if: { inCombat: false } },
  { when: "aiming", limit: "turn", ...foretell },
  { when: "casting", limit: "turn", ...foretell, if: { spell: true, forcesSave: true } }
];
const WIZARD = {
  "projected-ward": project,
  "expert-divination": {
    when: "used",
    if: { slotSpell: true, school: ["div"] },
    do: { regainSlot: "lower" }
  },
  portent: portent("2 + min(1, floor(@classes.wizard.levels / 14))")
};

/** By class, as the settings window shows them. */
export const BY_CLASS = {
  Barbarian: BARBARIAN,
  Bard: BARD,
  Cleric: CLERIC,
  Druid: DRUID,
  Fighter: FIGHTER,
  Monk: MONK,
  Paladin: PALADIN,
  Ranger: RANGER,
  Rogue: ROGUE,
  Sorcerer: SORCERER,
  Warlock: WARLOCK,
  Wizard: WIZARD
};
export const CLASSES = Object.assign({}, ...Object.values(BY_CLASS));
