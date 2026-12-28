/**
 * Magic items of the Dungeon Master's Guide 2024: what dnd5e leaves to the table.
 * What the item's own data already does (its bonus, its extra dice, its spells) is not repeated here.
 */
const LIVING = { not: { otherType: ["construct", "undead"] } };
/** "When you roll a 20 on the d20": a Critical Hit by other means is not enough. */
const TWENTY = { weapon: true, natural20: true };
/** While attacking with the item itself. */
const hit = (cond, act, more = {}) => ({ when: "hit", holder: "use", if: { weapon: true, ...cond }, do: act, ...more });
const extra = (formula, type = "weapon") => ({ addDamage: { formula, type } });
const SPELL_RESISTANCE = { when: "save", if: { againstSpell: true }, do: { advantage: true } };
/** One charge turns a failed save into a success. */
const rescue = cond => ({
  when: "selfSaveFailed",
  cost: "reaction",
  ask: true,
  spend: { uses: true },
  if: cond,
  do: { autoSucceed: true }
});
const EVERYTHING =
  "acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder".split(" ");
const lower = key => ({ key, type: "add", value: "-1" });

/** A spell of up to this level is gone, and so is its slot. The stone pays one use for each level. */
const cancels = level => ({
  when: "cast",
  cost: "reaction",
  ask: true,
  spend: { uses: true },
  if: { spellAtMost: level, sees: true, hostile: true },
  do: { cancel: true }
});

const GIANTS = ["gauntlets-of-ogre-power", "belt-of-giant-strength"].concat(
  ["hill", "stone", "frost", "fire", "cloud", "storm"].map(kind => `belt-of-${kind}-giant-strength`)
);
const WEAPONS = {
  // The colours last until the end of its wearer's next turn, and whoever they stun with them.
  "robe-of-scintillating-colors": [
    {
      when: "used",
      holder: "use",
      if: { activityName: "display" },
      do: {
        effect: { to: "self", source: "dazzling-hues", name: "Dazzling Hues", until: "sourceEnd" },
        burst: {
          ability: "wis",
          dc: 15,
          around: "self",
          within: 30,
          seers: true,
          effect: { name: "Dazzled", status: ["stunned"], until: "sourceEnd" }
        }
      }
    },
    {
      when: "effects",
      holder: "use",
      do: { effectNamed: "(none)" }
    },
    {
      when: "saveFailed",
      holder: "use",
      do: { effect: { status: ["stunned"], until: "sourceEnd" } }
    }
  ],
  "dazzling-hues": { when: "attacked", holder: "effect", if: { seen: true }, do: { disadvantage: true } },
  "dragon-slayer": hit({ otherType: ["dragon"] }, extra("3d6")),
  "giant-slayer": [
    hit({ otherType: ["giant"], not: { activityName: "giant" } }, extra("2d6")),
    hit({ otherType: ["giant"] }, { save: { ability: "str", dc: 15, status: ["prone"] } })
  ],
  // The throw itself brings the first die.
  "dwarven-thrower": hit({ otherType: ["giant"], activityName: "throw" }, extra("1d8", "force")),
  "holy-avenger": [
    hit({ otherType: ["fiend", "undead"] }, extra("2d10", "radiant")),
    {
      when: "save",
      holder: "aura",
      radius: "10 + 20 * min(1, floor(@classes.paladin.levels / 17))",
      if: { againstSpell: true },
      do: { advantage: true }
    }
  ],
  // Nothing here knows how much of the hit was the axe's own.
  // Two dice and 5 feet for each charge. dnd5e asks how many, and rolls the dice.
  "ring-of-the-ram": [0, 1, 2].map(n => ({
    when: "hit",
    holder: "use",
    ...(n ? { if: { spentBeyond: n } } : {}),
    do: { push: 5 }
  })),
  "mace-of-terror": [
    { when: "turnEnd", holder: "effect", do: { repeatSave: {} } },
    { when: "opportunity", holder: "effect", do: { forbid: "It only wants to get away." } },
    {
      when: "turnStart",
      holder: "effect",
      do: { note: "it has to move as far away as it can, or Dodge if it cannot." }
    },
    {
      when: "beforeUse",
      holder: "effect",
      if: { cost: ["action"] },
      do: { forbid: "It only wants to get away: it can Dash, or break free of what holds it." }
    }
  ],
  // Magic cannot do it. A hand, a net or a snare still can.
  "ring-of-free-action": { when: "afflicted", if: { againstSpell: true }, do: { immune: ["paralyzed", "restrained"] } },
  "executioners-axe": hit(
    { otherType: ["humanoid"] },
    { addDamage: { formula: "2d6", type: "slashing", shelters: true } }
  ),
  "luck-blade": {
    when: "selfSaveFailed",
    ask: true,
    limit: "combat",
    label: "Luck Blade: roll again (once until the next dawn)",
    do: { reroll: { mode: "replace" } }
  },
  "quarterstaff-of-the-acrobat": {
    when: "hitBy",
    cost: "reaction",
    ask: true,
    spend: { uses: true },
    if: { hitByAtMost: 4 },
    do: { ac: "5" }
  },
  "sun-blade": hit({ otherType: ["undead"] }, extra("1d8", "radiant")),
  "mace-of-disruption": hit(
    { otherType: ["fiend", "undead"] },
    {
      ...extra("2d6", "radiant"),
      save: {
        ability: "wis",
        dc: 15,
        maxHp: 25,
        status: ["dead"],
        onSuccess: { status: ["frightened"], until: "sourceEnd" }
      }
    }
  ),
  "mace-of-smiting": [
    hit(TWENTY, extra("7", "bludgeoning")),
    hit({ ...TWENTY, otherType: ["construct"] }, { ...extra("7", "bludgeoning"), finish: 25 })
  ],
  "nine-lives-stealer": hit(
    { ...TWENTY, otherMaxHp: 99, ...LIVING },
    { save: { ability: "con", dc: 15, status: ["dead"], note: "The sword loses a charge." } }
  ),
  "sword-of-life-stealing": hit({ ...TWENTY, ...LIVING }, { tempHp: "15" }),
  "sword-of-sharpness": hit(TWENTY, { exhaust: 1 }),
  "sword-of-wounding": hit(
    {},
    {
      save: {
        ability: "con",
        dc: 15,
        source: "text",
        part: "wounding",
        name: "Can't regain Hit Points",
        seconds: 3600,
        rules: [
          { when: "healing", holder: "effect", do: { noHealing: true } },
          { when: "turnEnd", holder: "effect", do: { repeatSave: {} } }
        ]
      }
    }
  ),
  "vorpal-sword": [
    { when: "damage", holder: "use", if: { weapon: true }, do: { ignoreResistance: ["slashing"] } },
    hit(TWENTY, { note: "a head is cut off, if the target has one and can lose it. The GM decides." })
  ],
  "staff-of-striking": [1, 2, 3].map(n =>
    hit({ melee: true }, extra(`${n}d6`, "force"), {
      ask: true,
      group: "striking",
      label: `Staff of Striking: ${n}d6`,
      spend: { uses: true, amount: n }
    })
  ),
  "staff-of-withering": hit(
    { melee: true },
    {
      ...extra("2d10", "necrotic"),
      save: {
        ability: "con",
        dc: 15,
        source: "text",
        part: "withering",
        name: "Withered",
        seconds: 3600,
        changes: ["str", "con"].flatMap(a => [
          lower(`system.abilities.${a}.save.roll.mode`),
          lower(`system.abilities.${a}.check.roll.mode`)
        ])
      }
    },
    { ask: true, spend: { uses: true } }
  ),
  "dagger-of-venom": hit(
    { enchanted: "poison coat" },
    {
      save: { ability: "con", dc: 15, damage: { formula: "2d10", type: "poison" }, status: ["poisoned"], seconds: 60 },
      endEnchantment: "Poison Coat"
    }
  ),
  // Hurled, it stuns around whoever it hits. The bane of giants only counts with the belt or the gauntlets.
  "hammer-of-thunderbolts": [
    hit(
      { activityName: "hurl" },
      {
        burst: {
          ability: "con",
          dc: 17,
          within: 30,
          notSelf: true,
          effect: { name: "Thunderclap", status: ["stunned"], until: "sourceEnd" }
        }
      }
    ),
    hit({ ...TWENTY, otherType: ["giant"], selfWears: GIANTS }, { save: { ability: "con", dc: 17, status: ["dead"] } })
  ],
  "rod-of-lordly-might": [
    // Paralyze and Terrify, when used by themselves.
    { when: "turnEnd", holder: "effect", do: { repeatSave: {} } },
    hit(
      { melee: true },
      { save: { ability: "con", dc: 17, damage: { formula: "4d6", type: "necrotic" }, feeds: 0.5 } },
      { ask: true, spend: { activity: "Drain Life" }, label: "Drain Life" }
    ),
    hit(
      { melee: true },
      {
        save: {
          ability: "con",
          dc: 17,
          status: ["paralyzed"],
          seconds: 60,
          rules: [{ when: "turnEnd", holder: "effect", do: { repeatSave: {} } }]
        }
      },
      { ask: true, spend: { activity: "Paralyze" }, label: "Paralyze" }
    )
  ],
  // Both at once, as a Bonus Action, is an activity of its own on the staff.
  "staff-of-thunder-and-lightning": [
    hit({ melee: true }, extra("2d6", "lightning"), {
      ask: true,
      spend: { activity: "Lightning" },
      label: "Lightning"
    }),
    hit(
      { melee: true },
      { save: { ability: "con", dc: 17, status: ["stunned"], until: "sourceEnd" } },
      { ask: true, spend: { activity: "Thunder" }, label: "Thunder" }
    )
  ],
  oathbow: [
    {
      when: "attack",
      holder: "use",
      if: { otherStatusMine: ["marked"] },
      do: { advantage: true, ignoreCover: true }
    },
    hit({ otherStatusMine: ["marked"], not: { activityName: "sworn" } }, extra("3d6", "piercing"))
  ]
};
/** These creatures have Disadvantage on the save it asks for. */
const worse = otherType => ({ when: "targeted", holder: "use", if: { otherType }, do: { disadvantage: true } });
const WORN = {
  "adamantine-armor": { when: "attacked", do: { noCritical: true } },
  "arrow-catching-shield": { when: "hitBy", if: { ranged: true, not: { carriesEffect: true } }, do: { ac: "2" } },
  "gloves-of-missile-snaring": {
    when: "hitBy",
    cost: "reaction",
    ask: true,
    if: { weapon: true, any: [{ ranged: true }, { thrown: true }] },
    do: { reduceDamage: "1d10 + @abilities.dex.mod" }
  },
  "cloak-of-displacement": [
    {
      when: "attacked",
      if: {
        not: [
          { selfEffect: "displacement-suppressed" },
          { selfStill: true },
          { selfStatus: ["incapacitated", "stunned"] }
        ]
      },
      do: { disadvantage: true }
    },
    {
      when: "damagedBy",
      do: {
        effect: {
          to: "self",
          source: "displacement-suppressed",
          name: "Displacement suppressed",
          until: "targetStart"
        }
      }
    }
  ],
  "spellguard-shield": [SPELL_RESISTANCE, { when: "attacked", if: { spell: true }, do: { disadvantage: true } }],
  "mantle-of-spell-resistance": SPELL_RESISTANCE,
  "robe-of-the-archmagi": SPELL_RESISTANCE,
  "ring-of-spell-turning": SPELL_RESISTANCE,
  "staff-of-the-magi": SPELL_RESISTANCE,
  "scarab-of-protection": [
    SPELL_RESISTANCE,
    rescue({ any: [{ otherType: ["undead"] }, { spell: true, school: ["nec"] }] })
  ],
  "ring-of-evasion": rescue({ saveAbility: ["dex"] }),
  "brooch-of-shielding": { when: "reached", if: { itemName: "magic missile" }, do: { turnToMiss: true } },
  "ring-of-warmth": { when: "hurting", if: { takenType: ["cold"] }, do: { lessen: "2d8" } },
  "dragon-scale-mail": {
    when: "save",
    if: { otherType: ["dragon"], itemName: "breath" },
    do: { advantage: true }
  },
  "necklace-of-adaptation": { when: "save", if: { againstStatus: ["poisoned"] }, do: { advantage: true } },
  // The doubled Hit Point Dice: foundry/hazards.mjs.
  "periapt-of-wound-closure": { when: "save", if: { saveAbility: ["death"] }, do: { minD20: 10 } },
  "ring-of-elemental-command": [
    { when: "attack", if: { otherType: ["elemental"] }, do: { advantage: true } },
    { when: "attacked", if: { otherType: ["elemental"] }, do: { disadvantage: true } }
  ],
  // Its curse, which draws the arrows meant for others, stays with the table.
  "shield-of-missile-attraction": {
    when: "hurting",
    if: { attack: true, weapon: true, ranged: true },
    do: { resist: EVERYTHING }
  },
  // How much it hurts depends on how many spheres were made, which its data does not say.
  "ring-of-shooting-stars": {
    when: "used",
    holder: "use",
    if: { activityName: "sphere save" },
    do: {
      note: "The damage depends on how many spheres were made: 1: 4d12, 2: 5d4, 3: 2d6, 4: 2d4 Lightning, half on a success."
    }
  },
  "talisman-of-pure-good": worse(["fiend", "undead"]),
  "talisman-of-ultimate-evil": worse(["celestial"]),
  // One slot of level 3 or lower.
  "pearl-of-power": { when: "used", holder: "use", do: { recoverSlots: "3", justOne: true } },
  "elixir-of-health": {
    when: "used",
    holder: "use",
    do: { cureAll: ["blinded", "deafened", "paralyzed", "poisoned"] }
  },
  // One use for each level it takes in.
  "rod-of-absorption": { ...cancels(9), label: "Rod of Absorption: only if the spell targets you alone, with no area" },
  "absorption-ioun-stone": cancels(4),
  "greater-absorption-ioun-stone": cancels(8),
  "ring-of-feather-falling": { when: "falling", do: { autoSucceed: true } }
};
export const MAGIC_ITEMS = { ...WEAPONS, ...WORN };

/**
 * dnd5e makes some of these out of an ordinary weapon, whose identifier stays "longsword": then the name tells.
 * "Holy Avenger Longsword", "Longsword of Sharpness", "Adamantine Chain Mail".
 */
const BY_NAME = [
  [/\bdragon slayer\b/i, "dragon-slayer"],
  [/\bgiant slayer\b/i, "giant-slayer"],
  [/\bholy avenger\b/i, "holy-avenger"],
  [/\bsun blade\b/i, "sun-blade"],
  [/\bdwarven thrower\b/i, "dwarven-thrower"],
  [/\bnine lives stealer\b/i, "nine-lives-stealer"],
  [/\bof life stealing\b/i, "sword-of-life-stealing"],
  [/\bof sharpness\b/i, "sword-of-sharpness"],
  [/\bof wounding\b/i, "sword-of-wounding"],
  [/\bexecutioner['\u2019]?s axe\b/i, "executioners-axe"],
  [/\bluck blade\b/i, "luck-blade"],
  [/\bioun stone\b.*\bgreater absorption\b/i, "greater-absorption-ioun-stone"],
  [/\bioun stone\b.*\babsorption\b/i, "absorption-ioun-stone"],
  [/\bdragon scale mail\b/i, "dragon-scale-mail"],
  [/^vorpal\b/i, "vorpal-sword"],
  [/\bof thunderbolts\b/i, "hammer-of-thunderbolts"],
  [/^oathbow\b/i, "oathbow"],
  [/^adamantine\b/i, "adamantine-armor"]
];
/** The identifier of the magic item behind an enchanted one, or null. */
export function magicNamed({ name = "", type }) {
  if (!["weapon", "equipment"].includes(type)) return null;
  const found = BY_NAME.find(([pattern]) => pattern.test(name))?.[1] ?? null;
  // Adamantine weapons and ammunition are something else.
  return found === "adamantine-armor" && type !== "equipment" ? null : found;
}
