/**
 * Player's Handbook 2024, third part: what classes, subclasses and feats still lacked in a fight.
 * An identifier may also have rules in another table; they add up.
 */
import { lasting, untilUnable } from "./blocks.mjs";

const FOCUS = "monks-focus";
const POINTS = "font-of-magic";
const DIE = "1d(@sw.superiority)";
const WALK = "@attributes.movement.walk";
const ELEMENTS = ["acid", "cold", "fire", "lightning", "thunder"];
const EVERYTHING = ["acid", "bludgeoning", "cold", "fire", "lightning", "necrotic", "piercing"].concat([
  "poison",
  "psychic",
  "radiant",
  "slashing",
  "thunder"
]);
const speed = (kind, value = WALK) => ({ key: `system.attributes.movement.${kind}`, type: "upgrade", value });
const HOVER = { key: "system.attributes.movement.hover", type: "override", value: "true" };
/** Using the item puts an effect on oneself, unless the item already brings one. */
const grants = (effect, more = {}) => ({
  when: "used",
  holder: "use",
  if: { not: { bringsEffect: true } },
  do: { effect: { to: "self", ...effect } },
  ...more
});
const BARD = {
  // College of Valor: a cantrip takes the place of one attack, the others are still there.
  "extra-attack": {
    when: "used",
    ask: true,
    limit: "ownTurn",
    label: "Extra Attack: your other attack",
    if: { cantrip: true, cost: ["action"], ownTurn: true, selfHas: ["combat-inspiration"], classLevel: { bard: 6 } },
    do: { strike: { orNear: true } }
  },
  "words-of-creation": {
    when: "casting",
    ask: true,
    if: { item: ["power-word-heal", "power-word-kill"] },
    do: { moreTargets: 1, note: "the second creature must be within 10 feet of the first." }
  }
};

const CLERIC = {
  // Shared Distraction: the allies get what the cleric already has.
  "improved-duplicity": {
    when: "used",
    if: { item: ["invoke-duplicity"] },
    do: {
      pick: { who: "ally", within: 120, all: true },
      effect: { source: "shared-distraction", name: "Shared Distraction", seconds: 60 }
    }
  },
  "shared-distraction": {
    when: "aiming",
    holder: "effect",
    ask: true,
    label: "Shared Distraction (illusion within 5 ft of the target)",
    do: { advantage: true }
  }
};

const DRUID = {
  "improved-circle-forms": {
    when: "hit",
    label: "Lunar Radiance",
    if: { selfStatus: ["transformed"], otherShrugsIt: true, not: { otherShrugs: ["radiant"] } },
    do: { retype: { from: EVERYTHING.filter(type => type !== "radiant"), to: "radiant" } }
  },
  "oceanic-gift": {
    when: "used",
    ask: true,
    label: "Oceanic Gift: also around an ally",
    if: { item: ["wrath-of-the-sea"] },
    do: {
      pick: { who: "ally", within: 60, ask: true },
      effect: { source: "wrath-of-the-sea", name: "Wrath of the Sea", seconds: 600 },
      note: "around both of you it costs a second use of Wild Shape; for the ally alone, end your own."
    }
  },
  // The ally has only the effect. The druid has the feature, with rules of its own.
  "wrath-of-the-sea": {
    ...lasting(
      "turnStart",
      {
        pick: { who: "enemy", within: 10 },
        save: {
          ability: "con",
          dc: "@origin.dc",
          damage: { formula: "(max(1, @origin.wis))d6", type: "cold" },
          push: 15,
          pushUpTo: "lg"
        }
      },
      { inCombat: true, not: { selfHas: ["wrath-of-the-sea"] } }
    ),
    ask: true,
    cost: "bonus",
    label: "Wrath of the Sea"
  },
  "starry-form": ["Archer", "Chalice", "Dragon"].map(form => ({
    ...lasting(
      "turnStart",
      {
        effect: {
          to: "self",
          source: "starry-form",
          name: `Starry Form: ${form}`,
          sameTime: true,
          changes: form === "Dragon" ? [speed("fly", "20"), HOVER] : []
        },
        consume: true
      },
      { inCombat: true, selfHas: ["twinkling-constellations"], not: { effectName: form } }
    ),
    ask: true,
    group: "constellation",
    label: `Twinkling Constellations: ${form}`
  })),
  "improved-elemental-fury": {
    when: "measuring",
    if: {
      cantrip: true,
      spellClass: ["druid"],
      selfHas: ["elemental-fury-potent-spellcasting", "potent-spellcasting"]
    },
    do: { farther: "300" }
  }
};

/** Maneuvers that help a check: the die is added to one that failed. */
const helpsWith = skill => ({
  when: "checkFailed",
  ask: true,
  spend: { item: "combat-superiority" },
  if: { skill, missedByAtMost: 12, not: { selfStatus: ["incapacitated"] } },
  do: { bonus: DIE }
});
const FIGHTER = {
  ambush: [
    helpsWith(["ste"]),
    {
      when: "initiative",
      ask: true,
      spend: { item: "combat-superiority" },
      do: { pick: { who: "ally", self: true, within: 0 }, addInitiative: DIE }
    }
  ],
  "commanding-presence": helpsWith(["itm", "prf", "per"]),
  "tactical-assessment": helpsWith(["his", "inv", "ins"]),
  "know-your-enemy": { when: "used", holder: "use", do: { discern: true } }
};

const FLURRY = { any: [{ item: ["flurry-of-blows"] }, { item: [FOCUS], activityName: "flurry" }] };
const STEP = { any: [{ item: ["step-of-the-wind"] }, { item: [FOCUS], activityName: "step of the wind" }] };
const DEFENSE = { source: "superior-defense", name: "Superior Defense", seconds: 60 };
const ATTUNED = { selfEffect: "elemental-attunement" };
const wards = (when, cond) =>
  ELEMENTS.map(type => ({
    when,
    ask: true,
    group: "elemental-epitome",
    label: `Elemental Epitome: Resistance to ${type}`,
    if: cond,
    do: {
      effect: { to: "self", source: "elemental-epitome", name: `Elemental Epitome: ${type}`, seconds: 600 }
    }
  }));
const MONK = {
  // Force is better only against what shrugs off the blow.
  "empowered-strikes": {
    when: "hit",
    if: { unarmed: true, otherShrugsIt: true, not: { otherShrugs: ["force"] } },
    do: { retype: { from: ["bludgeoning"], to: "force" } }
  },
  "superior-defense": [
    {
      when: "turnStart",
      ask: true,
      spend: { item: FOCUS, amount: 3 },
      if: { inCombat: true, not: { selfEffect: "superior-defense" } },
      do: { effect: { to: "self", ...DEFENSE } }
    },
    grants(DEFENSE, { spend: { item: FOCUS, amount: 3, unlessPaid: true } }),
    lasting("hurting", { resist: EVERYTHING }),
    untilUnable
  ],
  "cloak-of-shadows": [
    grants(
      { source: "cloak-of-shadows", name: "Cloak of Shadows", status: ["invisible"], seconds: 60 },
      { spend: { item: FOCUS, amount: 3, unlessPaid: true } }
    ),
    // Shadow Flurry: the point it has just cost comes back.
    lasting("used", { regain: { item: FOCUS, by: "1" } }, { ...FLURRY, paysUses: true }),
    untilUnable
  ],
  "elemental-attunement": [
    {
      when: "turnStart",
      ask: true,
      spend: { item: FOCUS },
      if: { inCombat: true, firstRound: true, not: ATTUNED },
      do: { use: {} }
    },
    untilUnable
  ],
  "stride-of-the-elements": [
    {
      when: "used",
      if: { item: ["elemental-attunement"] },
      do: {
        effect: {
          to: "self",
          source: "stride-of-the-elements",
          name: "Stride of the Elements",
          seconds: 600,
          changes: [speed("fly"), speed("swim")]
        }
      }
    },
    untilUnable
  ],
  "elemental-epitome": [
    ...wards("used", { item: ["elemental-attunement"] }),
    ...wards("turnStart", { inCombat: true, ...ATTUNED, not: { selfEffect: "elemental-epitome" } }),
    ...ELEMENTS.map(type => lasting("hurting", { resist: [type] }, { effectName: type })),
    {
      when: "used",
      label: "Destructive Stride",
      if: { ...STEP, ...ATTUNED },
      do: {
        effect: {
          to: "self",
          source: "destructive-stride",
          name: "Destructive Stride",
          until: "turnEnd",
          changes: [{ key: "system.attributes.movement.bonus", type: "add", value: "20" }]
        },
        note: "each creature it comes within 5 feet of this turn takes one Martial Arts die of damage, once."
      }
    }
  ]
};

const RANGER = {
  "hunters-lore": { when: "used", if: { item: ["hunters-mark"] }, do: { discern: true } }
};

const ROGUE = {
  "versatile-trickster": {
    when: "used",
    ask: true,
    limit: "ownTurn",
    label: "Versatile Trickster: trip another one next to the hand",
    if: { spent: ["tripped"] },
    do: {
      pick: { who: "enemy", within: 65, ask: true },
      save: { ability: "dex", dcBest: ["dex"], status: ["prone"] }
    }
  }
};

/** The spells of Psionic Spells that take a slot. */
const PSIONIC = ["arms-of-hadar", "calm-emotions", "detect-thoughts", "dissonant-whispers", "hunger-of-hadar"].concat([
  "sending",
  "evards-black-tentacles",
  "black-tentacles",
  "summon-aberration",
  "rarys-telepathic-bond",
  "telepathic-bond",
  "telekinesis"
]);
const AFFINITY = ["acid", "cold", "fire", "lightning", "poison"];
const flesh = (id, name, changes) => ({
  ...grants(
    { source: `revelation-${id}`, name: `Revelation in Flesh: ${name}`, seconds: 600, changes },
    { spend: { item: POINTS, unlessPaid: true } }
  ),
  ask: true,
  group: "revelation-in-flesh",
  label: `Revelation in Flesh: ${name}`
});
const SORCERER = {
  "psionic-sorcery": [1, 2, 3, 4, 5].map(level => ({
    when: "used",
    ask: true,
    group: "psionic-sorcery",
    label: `Psionic Sorcery: ${level} Sorcery Points instead of the slot`,
    spend: { item: POINTS, amount: level },
    if: { item: PSIONIC, slotSpell: true, spellAtMost: level, not: { spellAtMost: level - 1 } },
    do: { regainSlot: "same" }
  })),
  // Which slots is the player's choice, up to half the level in all and none above 5.
  "arcane-recovery": { when: "used", holder: "use", do: { recoverSlots: "ceil(@classes.wizard.levels / 2)" } },
  "natural-recovery": {
    when: "used",
    holder: "use",
    if: { activityName: "recover" },
    do: { recoverSlots: "ceil(@classes.druid.levels / 2)" }
  },
  "revelation-in-flesh": [
    flesh("aquatic", "Aquatic Adaptation", [speed("swim", `2 * ${WALK}`)]),
    flesh("flight", "Glistening Flight", [speed("fly"), HOVER]),
    // The name is what makes the invisible visible (foundry/sight.mjs).
    flesh("sight", "See Invisibility", []),
    flesh("worm", "Wormlike Movement", [])
  ],
  // The type is the one chosen with the feature; without a record of it, the one the sorcerer resists.
  "elemental-affinity": AFFINITY.map(type => ({
    when: "damage",
    limit: "turn",
    if: {
      spell: true,
      damageType: [type],
      any: [{ chose: [type] }, { selfResists: [type], not: { chose: AFFINITY } }],
      not: { carriesEffect: true }
    },
    do: { addDamage: { formula: "@abilities.cha.mod", type } }
  })),
  "tamed-surge": {
    when: "used",
    ask: true,
    spend: { uses: true },
    if: { slotSpell: true },
    do: { note: "choose an effect of the Wild Magic Surge table, except the last row." }
  }
};

const WARLOCK = {
  // Skipped when the formula of the spell has the modifier already.
  "agonizing-blast": {
    when: "damage",
    if: { item: ["eldritch-blast"], dealsDamage: true, not: [{ carriesEffect: true }, { addsAbility: true }] },
    do: { addDamage: { formula: "max(0, @abilities.cha.mod)", type: "weapon" } }
  },
  "eldritch-spear": {
    when: "measuring",
    if: { item: ["eldritch-blast"] },
    do: { farther: "30 * @classes.warlock.levels" }
  },
  "eldritch-mind": { when: "concentration", if: { not: { carriesEffect: true } }, do: { advantage: true } }
};

const FEATS = {
  "elemental-adept": ELEMENTS.map(type => ({
    when: "damage",
    if: { spell: true, damageType: [type], chose: [type] },
    do: { minimumDie: 2, ignoreResistance: [type] }
  }))
};

const SPELLS = {
  blight: { when: "targeted", holder: "use", if: { otherType: ["plant"] }, do: { autoFail: true } },
  "ray-of-sickness": {
    when: "hit",
    holder: "use",
    if: { not: { bringsEffect: true } },
    do: { effect: { status: ["poisoned"], until: "sourceEnd" } }
  }
};

export const MORE_BY_GROUP = {
  Bard: BARD,
  Cleric: CLERIC,
  Druid: DRUID,
  Fighter: FIGHTER,
  Monk: MONK,
  Ranger: RANGER,
  Rogue: ROGUE,
  Sorcerer: SORCERER,
  Warlock: WARLOCK,
  "Feats and fighting styles": FEATS
};
export const MORE = Object.assign({}, ...Object.values(MORE_BY_GROUP), SPELLS);
