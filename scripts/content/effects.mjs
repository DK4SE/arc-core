/** What effects and areas do over time, and what a spell does beyond its own save, damage and effects. */
const resave = (when = "turnEnd", more = {}) => ({ when, holder: "effect", do: { repeatSave: more } });
const ends = cond => ({ when: "damagedBy", holder: "effect", ...(cond ? { if: cond } : {}), do: { endEffect: true } });
const BY_CASTER_SIDE = { otherOnOriginSide: true };
const each = (ids, make) => Object.fromEntries(ids.map(id => [id, make(id)]));
/** The area does its save again. `how`: { once } "only once per turn", { named } another activity of the spell does it. */
export const zone = (moments, how = {}) =>
  moments.split(" ").map(when => ({ when, holder: "zone", limit: "turn", do: { replay: { ...how } } }));
export const foeZone = (moments, how) => zone(moments, how).map(rule => ({ ...rule, if: { hostile: true } }));
const ENTER_OR_END = "zoneEnter zoneTurnEnd",
  ENTER_OR_START = "zoneEnter zoneTurnStart",
  ALWAYS = "zoneEnter zoneArrives zoneTurnEnd",
  ONCE = { once: true };
/** Nobody saves when it is cast: only whoever enters, or has a turn there. */
const areaOnly = { when: "used", holder: "use", do: { areaOnly: true } };
const failed = act => ({ when: "saveFailed", holder: "use", do: act });
/** Seven colors: Prismatic Spray draws one for each creature, Prismatic Wall has them all. */
const prismatic = (more = {}) => [
  {
    when: "used",
    holder: "use",
    do: {
      rays: {
        ...more,
        formula: "12d6",
        list: [
          { name: "Red", type: "fire" },
          { name: "Orange", type: "acid" },
          { name: "Yellow", type: "lightning" },
          { name: "Green", type: "poison" },
          { name: "Blue", type: "cold" },
          { name: "Indigo", effect: "indigo" },
          {
            name: "Violet",
            effect: "violet",
            note: "At the start of the caster's next turn it makes a Wisdom save. The Blinded condition ends either way; on a failure it is sent to another plane."
          }
        ]
      }
    }
  },
  {
    when: "turnEnd",
    holder: "effect",
    if: { effectName: "indigo" },
    do: { repeatSave: { ability: "con", tally: { successes: 3, failures: 3, status: "petrified" } } }
  }
];

export const EFFECTS = {
  // Save again at the end of each of its turns
  ...each(
    [
      "hold-person",
      "hold-monster",
      "crown-of-madness",
      "slow",
      "sunburst",
      "synaptic-static",
      "intimidating-presence",
      "cause-fear",
      "compulsion",
      "natures-wrath",
      "beguiling-magic",
      "rend-mind"
    ],
    () => resave()
  ),
  // Only out of sight of the caster, whom it has to run away from.
  fear: { ...resave(), if: { originOutOfSight: true } },
  confusion: [
    resave(),
    {
      when: "turnStart",
      holder: "effect",
      do: {
        behaves: {
          die: 10,
          rows: [
            { upTo: 1, text: "takes no action and spends all its movement in a random direction", idle: true },
            { upTo: 6, text: "neither moves nor takes actions", still: true, idle: true },
            {
              upTo: 8,
              text: "stays put and makes one melee attack against somebody in reach, at random",
              still: true,
              attacks: true
            },
            { upTo: 10, text: "does as it likes" }
          ]
        }
      }
    }
  ],
  weird: resave("turnEnd", { damage: { formula: "5d10", type: "psychic" } }),
  "hideous-laughter": [resave(), { when: "damagedBy", holder: "effect", do: { repeatSave: { advantage: true } } }],
  "tashas-hideous-laughter": [
    resave(),
    { when: "damagedBy", holder: "effect", do: { repeatSave: { advantage: true } } }
  ],
  ...each(["dominate-beast", "dominate-person", "dominate-monster"], () => resave("damagedBy")),
  contagion: resave("turnEnd", { tally: { successes: 3, failures: 3 } }),
  "flesh-to-stone": {
    ...resave("turnEnd", { tally: { successes: 3, failures: 3, status: "petrified" } }),
    if: { effectName: "stone" }
  },
  sleep: [resave("turnEnd", { tally: { successes: 1, failures: 1, status: "unconscious" } }), ends()],

  // One effect or another: phb2024-spells.mjs has the choice
  "blindness-deafness": resave(),
  "ray-of-enfeeblement": { ...resave(), if: { effectName: "enervated" } },
  "power-word-stun": { ...resave("turnEnd", { ability: "con" }), if: { effectName: "stunned" } },
  eyebite: ends({ effectName: "asleep" }),
  "calm-emotions": ends({ effectName: "indifference" }),

  // Ended by damage
  ...each(["hypnotic-pattern", "abjure-foes", "channel-divinity-cleric", "sear-undead"], () => ends()),
  // A paladin's Divine Sense goes on.
  "channel-divinity": ends({ not: { effectName: "sense" } }),
  ...each(["charm-person", "charm-monster", "animal-friendship", "suggestion", "mass-suggestion"], () =>
    ends(BY_CASTER_SIDE)
  ),
  ...each(["invisibility", "dust-of-disappearance"], () => ({
    when: "used",
    holder: "effect",
    if: { any: [{ attack: true }, { dealsDamage: true }, { spell: true }] },
    do: { endEffect: true }
  })),

  // Damage done or a save forced: an attack that misses, or a spell that harms nobody, does not end this one.
  "psychic-veil-unseen": [
    { when: "hit", holder: "effect", do: { endEffect: true } },
    {
      when: "used",
      holder: "effect",
      if: { any: [{ forcesSave: true }, { dealsDamage: true, not: { attack: true } }] },
      do: { endEffect: true }
    }
  ],

  // Each turn
  // Its form gives them at the cast already. The book waits for the start of the turn.
  heroism: [
    { when: "used", holder: "use", do: { noDamage: true } },
    { when: "turnStart", holder: "effect", do: { tempHp: "max(1, @origin.spellMod)" } }
  ],
  regenerate: { when: "turnStart", holder: "effect", do: { heal: "1" } },
  "acid-arrow": [
    {
      when: "turnEnd",
      holder: "effect",
      do: { damageSelf: { formula: "(@spellLevel)d4", type: "acid" }, endEffect: true }
    },
    { when: "miss", holder: "use", do: { halfDamage: true } }
  ],
  "melfs-acid-arrow": [
    {
      when: "turnEnd",
      holder: "effect",
      do: { damageSelf: { formula: "(@spellLevel)d4", type: "acid" }, endEffect: true }
    },
    { when: "miss", holder: "use", do: { halfDamage: true } }
  ],
  "vitriolic-sphere": {
    when: "turnEnd",
    holder: "effect",
    do: { damageSelf: { formula: "5d4", type: "acid" }, endEffect: true }
  },
  survivor: {
    when: "turnStart",
    if: { selfBloodied: true, not: { selfStatus: ["dead", "unconscious"] } },
    do: { heal: "5 + @abilities.con.mod" }
  },
  "self-restoration": {
    when: "turnEnd",
    if: { selfStatus: ["charmed", "frightened", "poisoned"] },
    do: { endStatus: ["charmed", "frightened", "poisoned"] }
  },

  // Initiative and kills
  "perfect-focus": { when: "initiative", do: { regain: { item: "monks-focus", upTo: 4 } } },
  "superior-inspiration": { when: "initiative", do: { regain: { item: "bardic-inspiration", upTo: 2 } } },
  archdruid: { when: "initiative", do: { regain: { item: "wild-shape", upTo: 1 } } },
  "persistent-rage": { when: "initiative", ask: true, spend: { uses: true }, do: { regain: { item: "rage" } } },
  "uncanny-metabolism": {
    when: "initiative",
    ask: true,
    spend: { uses: true },
    do: { regain: { item: "monks-focus" }, heal: "1d(@sw.martial) + @classes.monk.levels" }
  },
  "dark-ones-blessing": [
    {
      when: "kill",
      if: { hostile: true },
      do: { tempHp: "max(1, @abilities.cha.mod + @classes.warlock.levels)" }
    },
    {
      when: "dropNearby",
      if: { hostile: true, otherWithin: 10 },
      do: { tempHp: "max(1, @abilities.cha.mod + @classes.warlock.levels)" }
    }
  ],

  // Beyond the spell's own data
  "eldritch-blast": { when: "used", holder: "use", do: { projectiles: "1 + floor((@level + 1) / 6)" } },
  "scorching-ray": { when: "used", holder: "use", do: { projectiles: "3 + @above" } },
  "magic-missile": { when: "used", holder: "use", do: { projectiles: "3 + @above" } },
  "repelling-blast": { when: "hit", if: { item: ["eldritch-blast"], otherMaxSize: "lg" }, do: { push: 10 } },
  "potent-cantrip": [
    { when: "miss", if: { cantrip: true }, do: { halfDamage: true } },
    { when: "saveMade", if: { cantrip: true }, do: { halfDamage: true } }
  ],
  "sculpt-spells": {
    when: "targeted",
    if: { spell: true, school: ["evo"], not: { hostile: true } },
    do: { spare: "1 + @itemLevel" }
  },
  thunderwave: failed({ push: 10 }),
  telekinetic: failed({ push: 5 }),
  "gust-of-wind": [failed({ push: 15 }), ...zone("zoneTurnEnd")],
  "destructive-wave": { ...failed({ status: ["prone"] }), if: { not: { bringsEffect: true } } },
  "thorn-whip": { when: "hit", holder: "use", if: { otherMaxSize: "lg" }, do: { pull: 10 } },
  "dissonant-whispers": failed({
    note: "It must use its Reaction, if available, to move as far as it can away from the caster."
  }),

  "lesser-restoration": { when: "used", holder: "use", do: { cure: ["paralyzed", "blinded", "poisoned", "deafened"] } },
  "greater-restoration": {
    when: "used",
    holder: "use",
    do: { cure: ["petrified", "charmed", "cursed", "exhaustion"] }
  },
  "restoring-touch": {
    when: "used",
    holder: "use",
    do: { cure: ["paralyzed", "stunned", "blinded", "charmed", "frightened", "deafened"] }
  },
  "blessed-healer": {
    when: "used",
    if: { healing: true, slotSpell: true, not: { otherIsSelf: true } },
    do: { heal: "2 + @castLevel + @above" }
  },
  // One of eight for each creature. The eighth is two of the others.
  "prismatic-spray": prismatic(),
  // Going through it: a save for every layer.
  "prismatic-wall": prismatic({ every: true }),

  // Areas
  "hunger-of-hadar": [
    {
      when: "zoneInside",
      holder: "zone",
      do: { effect: { name: "Hunger of Hadar", status: ["blinded"] } }
    },
    { when: "zoneTurnStart", holder: "zone", do: { replay: { damageType: "cold" } } },
    { when: "zoneTurnEnd", holder: "zone", do: { replay: { damageType: "acid" } } }
  ],
  "zone-of-truth": [areaOnly, ...zone(ENTER_OR_START)],
  grease: [failed({ status: ["prone"] }), ...zone(ENTER_OR_END)],
  "sleet-storm": [areaOnly, failed({ status: ["prone"], loseConcentration: true }), ...zone(ENTER_OR_START)],
  caltrops: [areaOnly, ...zone("zoneEnter")],
  // Thrown at a creature. Poured on the ground, it is terrain: foundry/environment.mjs.
  oil: [
    failed({ effect: { source: "oil", name: "Oiled", seconds: 60, note: "Fire damage burns the oil: 5 more, once." } }),
    {
      when: "hurting",
      holder: "effect",
      if: { takenType: ["fire"] },
      do: { worsen: { formula: "5", type: "fire" }, consume: true }
    }
  ],
  "healers-kit": {
    when: "used",
    holder: "use",
    if: { otherMaxHp: 0, not: { otherStatus: ["stable", "dead"] } },
    do: { status: ["stable"] }
  },
  "ball-bearings": [areaOnly, ...zone("zoneEnter")],
  // The damage of its form is for webs that burn: foundry/environment.mjs.
  web: [
    areaOnly,
    { when: "used", holder: "use", do: { noDamage: true } },
    failed({ effect: { source: "web", name: "Webbed", status: ["restrained"], inArea: true } }),
    ...zone(ENTER_OR_START)
  ],
  "stinking-cloud": [
    ...zone("zoneTurnStart"),
    {
      when: "beforeUse",
      holder: "effect",
      if: { cost: ["action", "bonus"] },
      do: { forbid: "It is retching: no action or Bonus Action this turn." }
    }
  ],
  ...each(["insect-plague", "blade-barrier", "black-tentacles", "evards-black-tentacles", "symbol"], () =>
    zone(ENTER_OR_END, ONCE)
  ),
  // These can be moved, and reach whoever they are moved onto.
  ...each(["moonbeam", "cloud-of-daggers", "cloudkill", "incendiary-cloud"], () => zone(ALWAYS, ONCE)),
  // Being there needs no save, only being there when the wall appears does.
  "wall-of-fire": zone(ENTER_OR_END, { type: "damage" }),
  "wall-of-thorns": zone(ENTER_OR_END, { ...ONCE, named: "Traversal Save" }),
  "conjure-celestial": [
    ...foeZone(ALWAYS, { ...ONCE, type: "save" }),
    ...zone(ALWAYS, { ...ONCE, type: "heal" }).map(rule => ({ ...rule, if: { not: { hostile: true } } }))
  ],
  // An Emanation that appears has not entered anybody's space, and nobody has entered it.
  "spirit-guardians": [
    areaOnly,
    ...foeZone(ALWAYS, ONCE),
    {
      when: "zoneInside",
      holder: "zone",
      if: { hostile: true },
      do: {
        effect: {
          name: "Spirit Guardians",
          changes: [{ key: "system.attributes.movement.multiplier", type: "multiply", value: "0.5" }]
        }
      }
    }
  ],
  "conjure-woodland-beings": [areaOnly, ...foeZone(ALWAYS, ONCE)],
  // The creature that the spell brings is the middle of its area.
  "guardian-of-faith": [
    ...foeZone(ENTER_OR_START, { around: 10 }),
    failed({ note: "The guardian vanishes once it has dealt 60 damage in all." })
  ],
  "cordon-of-arrows": foeZone(ENTER_OR_END),
  "spike-growth": [
    // Standing still among the thorns hurts nobody.
    { when: "used", holder: "use", do: { noDamage: true } },
    { when: "zoneMove", holder: "zone", do: { damagePer5ft: { formula: "2d4", type: "piercing" } } }
  ]
};
EFFECTS["phantasmal-killer"] = resave("turnEnd", { damage: { formula: "(@spellLevel)d10", type: "psychic" } });
