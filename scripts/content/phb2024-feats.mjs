/** Player's Handbook 2024: feats, fighting styles, boons and species traits beyond the tables sorted by mechanic. */
const react = (when, rule) => ({ when, ask: true, cost: "reaction", ...rule });
/** One more attack as a Bonus Action, right after an attack of one's own turn. */
const bonusAttack = (cond, strike, more = {}) => ({
  when: "used",
  ask: true,
  cost: "bonus",
  if: { attack: true, ownTurn: true, ...cond },
  do: { strike: { orNear: true, ...strike } },
  ...more
});
const POLEARM = [{ item: ["quarterstaff", "spear"] }, { property: ["hvy"], all: [{ property: ["rch"] }] }];
const ELEMENTS = ["acid", "cold", "fire", "lightning", "necrotic", "poison", "psychic", "radiant", "thunder"];

export const FEATS = {
  // Origin feats
  alert: {
    when: "initiative",
    ask: true,
    label: "Alert: swap Initiative with an ally",
    if: { not: { selfStatus: ["incapacitated"] } },
    do: { pick: { who: "ally", ask: true }, swapInitiative: true }
  },
  healer: { when: "damage", if: { healing: true }, do: { rerollOnes: true } },

  musician: ["rested", "shortRested"].map(when => ({
    when,
    do: { pick: { who: "ally", within: 60, all: true, count: "@prof" }, inspireOther: true }
  })),

  // General feats
  durable: {
    when: "save",
    if: { saveAbility: ["death"], not: { carriesEffect: true } },
    do: { advantage: true }
  },
  "dual-wielder": bonusAttack(
    { weapon: true, property: ["lgt"], not: { oneWeapon: true } },
    { with: "other", noModifier: true }
  ),
  "polearm-master": bonusAttack(
    { weapon: true, any: POLEARM },
    { replace: { formula: "1d4 + @abilities.str.mod", type: "bludgeoning" } },
    { label: "Pole Strike" }
  ),
  poisoner: { when: "damage", do: { ignoreResistance: ["poison"] } },
  skulker: { when: "miss", if: { selfStatus: ["hiding"] }, do: { mark: "stays-hidden" } },
  speedy: { when: "attacked", if: { opportunityAttack: true }, do: { disadvantage: true } },
  "war-caster": { when: "concentration", do: { advantage: true } },
  // Their other benefits are in content/basics.mjs.
  sharpshooter: { when: "attack", if: { weapon: true, ranged: true }, do: { ignoreCover: true } },
  "spell-sniper": { when: "attack", if: { spell: true }, do: { ignoreCover: true } },
  "inspiring-leader": {
    when: "used",
    holder: "use",
    if: { not: [{ healing: true }, { bringsEffect: true }] },
    do: {
      pick: { who: "ally", self: true, within: 30, all: true, count: "6" },
      tempHpOther: "@level + max(@abilities.wis.mod, @abilities.cha.mod)"
    }
  },

  // Fighting styles
  "unarmed-fighting": [
    {
      when: "damage",
      if: { unarmed: true, not: [{ carriesEffect: true }, { selfHas: ["martial-arts"] }, { emptyHanded: true }] },
      do: { replaceDamage: { formula: "1d6 + @abilities.str.mod", type: "bludgeoning" } }
    },
    {
      when: "damage",
      if: { unarmed: true, emptyHanded: true, not: [{ carriesEffect: true }, { selfHas: ["martial-arts"] }] },
      do: { replaceDamage: { formula: "1d8 + @abilities.str.mod", type: "bludgeoning" } }
    },
    {
      when: "turnStart",
      ask: true,
      if: { inCombat: true, enemyGrappled: true },
      do: {
        pick: { who: "enemy", within: 5, status: "grappled" },
        damageOther: { formula: "1d4", type: "bludgeoning" }
      }
    }
  ],

  // Epic boons
  "boon-of-dimensional-travel": {
    when: "used",
    limit: "ownTurn",
    if: { inCombat: true, cost: ["action"] },
    do: { teleport: 30 }
  },
  "boon-of-energy-resistance": react("damagedBy", {
    label: "Energy Redirection (one of your two types)",
    if: { takenType: ELEMENTS },
    do: {
      pick: { who: "enemy", within: 60 },
      save: {
        ability: "dex",
        dcBest: ["con"],
        damage: { formula: "2d12 + @abilities.con.mod", type: "taken" }
      }
    }
  }),
  "boon-of-the-night-spirit": {
    when: "used",
    holder: "effect",
    if: { effectName: "merged", cost: ["action", "bonus", "reaction"], not: { item: ["boon-of-the-night-spirit"] } },
    do: { endEffect: true }
  },
  "boon-of-fortitude": { when: "healing", limit: "turn", do: { bonus: "@abilities.con.mod" } },
  "boon-of-spell-recall": {
    when: "used",
    if: { slotSpell: true },
    do: { chance: { die: 4, equals: "@castLevel + @above", do: { regainSlot: "same" } } }
  },

  // Species
  // The wings do not outlast being Incapacitated.
  "draconic-flight": {
    when: "turnStart",
    holder: "effect",
    if: { selfStatus: ["incapacitated"] },
    do: { endEffect: true }
  },
  "adrenaline-rush": { when: "used", holder: "use", do: { dash: true } },
  "gnomish-cunning": {
    when: "save",
    if: { saveAbility: ["int", "wis", "cha"], not: { carriesEffect: true } },
    do: { advantage: true }
  }
};
