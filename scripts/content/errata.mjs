/**
 * Numbers of dnd5e's own monsters that are not those of the 2024 Monster Manual. Read by foundry/errata.mjs, which
 * changes a number only while it still is the wrong one: a later dnd5e, or a GM who typed another, is left alone.
 *
 * monster → [item, activity type, { path: [wrong, right] }], … The path starts at the activity, or with "^" at the
 * item, or with the name of one of its effects: "@Petrified.duration.value". A wrong value of null stands for whatever
 * is there. Without an item, it is about the creature itself.
 */
const itself = wrong => ["", "", wrong];
/** "Recharge 5-6", where the data only comes back on a 6. */
const onFive = (item, type, was = "") => [item, type, { "^uses.recovery.0.formula": [was, "5"] }];
const reach = (item, feet, was = "") => [item, "attack", { "^range.reach": [was, feet] }];
/** Resistances and conditions that the data leaves out. */
const resists = (...types) => itself({ "traits.dr.value": [[], types] });
const immuneTo = (...conditions) => itself({ "traits.ci.value": [[], conditions] });
const MINDLESS = ["blinded", "charmed", "deafened", "frightened"];
/** The text knows no half damage on a success, or the data does not. */
const onSuccess = (item, was, right) => [item, "save", { "damage.onSave": [was, right] }];
const limited = (item, type, recovery) => [
  item,
  type,
  {
    "^uses.max": ["", "1"],
    "^uses.recovery": [[], [recovery]],
    "consumption.targets": [[], [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }]]
  }
];
const typed = (item, was, right) => [item, "attack", { "^damage.base.types": [[was], [right]] }];
/** Damage without a type meets no Resistance. */
const untyped = (item, type, right, name = null) => [
  item,
  type,
  { "damage.parts.0.types": [[], [right]], ...(name ? { name: [name, name] } : {}) }
];
const byStrength = item => [item, "attack", { "attack.ability": ["", "str"] }];
const dice = (item, type, part, wrong, right) => [
  item,
  type,
  { [`damage.parts.${part}.number`]: [wrong[0], right[0]], [`damage.parts.${part}.denomination`]: [wrong[1], right[1]] }
];
const flatDC = (item, was, dc) => [
  item,
  "save",
  { "save.dc.calculation": [was.calculation, ""], "save.dc.formula": [was.formula ?? null, dc] }
];

const VENOM = {
  number: 3,
  denomination: 6,
  bonus: "",
  types: ["poison"],
  custom: { enabled: false, formula: "" },
  scaling: { mode: "", number: null, formula: "" }
};

/** dnd5e gives these areas an effect of its own for whoever is inside, and a rule here already does it. */
export const AREAS_TWICE = new Set(["silence", "spirit-guardians", "crusaders-mantle", "jallarzis-storm-of-radiance"]);

export const ERRATA = {
  Aboleth: [reach("Tentacle", 15, 10)],
  "Adult Brass Dragon": [reach("Rend", 10), onSuccess("Scorching Sands", "half", "none")],
  "Ancient Brass Dragon": [onSuccess("Scorching Sands", "half", "none")],
  "Adult Green Dragon": [reach("Rend", 10)],
  "Adult Silver Dragon": [reach("Rend", 10)],
  "Ancient Black Dragon": [reach("Rend", 15)],
  "Dragon Turtle": [reach("Bite", 15)],
  "Giant Constrictor Snake": [reach("Bite", 10)],
  "Giant Venomous Snake": [reach("Bite", 10)],
  "Guardian Naga": [reach("Bite", 10)],
  Kraken: [reach("Tentacle", 30, 10)],
  "Pit Fiend": [reach("Bite", 10)],
  Plesiosaurus: [reach("Bite", 10)],
  "Gelatinous Cube": [onSuccess("Engulf", "none", "half")],
  Pseudodragon: [onSuccess("Sting", "half", "none")],
  Solar: [onSuccess("Slaying Bow", "half", "none")],
  Badger: [resists("poison")],
  "Giant Badger": [resists("poison")],
  "Giant Eagle": [resists("necrotic", "radiant")],
  "Giant Elk": [resists("necrotic", "radiant")],
  "Giant Owl": [resists("necrotic", "radiant")],
  "Giant Vulture": [resists("necrotic")],
  "Polar Bear": [resists("cold")],
  Cloaker: [immuneTo("frightened")],
  Cockatrice: [
    immuneTo("petrified"),
    [
      "Petrifying Bite",
      "attack",
      { "@Petrified.duration.value": ["", 24], "@Petrified.duration.units": [null, "hours"] }
    ]
  ],
  "Death Dog": [immuneTo(...MINDLESS, "stunned", "unconscious")],
  Ettin: [immuneTo(...MINDLESS, "stunned", "unconscious")],
  Deva: [immuneTo("charmed", "exhaustion", "frightened")],
  Planetar: [immuneTo("charmed", "exhaustion", "frightened")],
  "Gibbering Mouther": [immuneTo("prone")],
  Gorgon: [immuneTo("exhaustion", "petrified")],
  "Gray Ooze": [immuneTo(...MINDLESS, "exhaustion", "grappled", "prone", "restrained")],
  Knight: [immuneTo("frightened")],
  Rakshasa: [immuneTo("charmed", "frightened")],
  "Shrieker Fungus": [immuneTo(...MINDLESS)],
  "Violet Fungus": [immuneTo(...MINDLESS)],
  "Giant Frog": [itself({ "skills.ste.value": [0, 1] })],
  "Adult Gold Dragon": [flatDC("Weakening Breath", { calculation: "", formula: "13" }, "21")],
  "Adult Blue Dragon": [onFive("Lightning Breath", "save")],
  "Adult Copper Dragon": [onSuccess("Giggling Magic", "half", "none"), onFive("Acid Breath", "save")],
  "Ancient Copper Dragon": [onSuccess("Giggling Magic", "half", "none"), onFive("Acid Breath", "save")],
  "Ancient Gold Dragon": [
    reach("Rend", 15),
    itself({ "resources.legres.max": [3, 4] }),
    onFive("Fire Breath", "save"),
    itself({ "abilities.dex.proficient": [0, 1], "abilities.wis.proficient": [0, 1] })
  ],
  "Ancient Green Dragon": [reach("Rend", 15), onFive("Poison Breath", "save")],
  "Young Red Dragon": [onFive("Fire Breath", "save")],
  "Young Silver Dragon": [typed("Rend", "piercing", "slashing")],
  "Centaur Trooper": [onFive("Trampling Charge", "save")],
  "Minotaur of Baphomet": [onFive("Gore", "attack", "6")],
  Tarrasque: [onFive("Thunderous Bellow", "save", "6")],
  Ghost: [limited("Possession", "save", { period: "recharge", formula: "6", type: "recoverAll" })],
  Otyugh: [untyped("Tentacle Slam", "save", "bludgeoning")],
  Wight: [untyped("Life Drain", "save", "necrotic")],
  "Giant Seahorse": [untyped("Ram", "attack", "bludgeoning", "Moving Attack")],
  "Animated Rug of Smothering": [untyped("Smother", "damage", "bludgeoning")],
  Ankheg: [typed("Bite", "piercing", "slashing")],
  "Axe Beak": [typed("Beak", "piercing", "slashing")],
  "Barbed Devil": [typed("Claws", "slashing", "piercing"), typed("Tail", "bludgeoning", "slashing")],
  "Giant Crab": [typed("Claw", "slashing", "bludgeoning")],
  "Giant Octopus": [
    reach("Tentacles", 10, 5),
    limited("Ink Cloud", "utility", { period: "day", type: "recoverAll" }),
    typed("Tentacles", "slashing", "bludgeoning")
  ],
  "Swarm of Venomous Snakes": [
    resists("bludgeoning", "piercing", "slashing"),
    immuneTo("charmed", "frightened", "grappled", "paralyzed", "petrified", "prone", "restrained", "stunned"),
    ["Bites", "attack", { "damage.parts.0": ["", VENOM] }],
    ["Bites", "attack", { "damage.parts.0.denomination": [4, 4], "damage.parts.1": ["", VENOM] }]
  ],
  Elk: [itself({ "attributes.ac.flat": [11, 10] })],
  "Flying Snake": [
    itself({ "attributes.ac.flat": [null, 14], "attributes.ac.calcs": [["unarmored", "armored"], ["natural"]] })
  ],
  "Ancient White Dragon": [flatDC("Freezing Burst", { calculation: "con" }, "20")],
  "Purple Worm": [flatDC("Swallow", { calculation: "str" }, "21")],
  "Bugbear Stalker": [["Quick Grapple", "save", { "save.dc.calculation": ["dex", "str"] }]],
  Behir: [dice("Lightning Breath", "save", 0, [12, 6], [12, 10])],
  "Mummy Lord": [
    ["Dreadful Glare", "save", { "damage.parts.0.denomination": [8, 6], "damage.parts.0.bonus": ["", "4"] }]
  ],
  "Awakened Tree": [["Slam", "attack", { "^damage.base.number": [3, 2], "^damage.base.denomination": [6, 8] }]],
  Mimic: [
    reach("Pseudopod", 5, 30),
    ["Bite", "attack", { "damage.parts.1.denomination": [4, 8] }],
    ["Pseudopod", "attack", { "damage.parts.0.denomination": [4, 8] }]
  ],
  Baboon: [byStrength("Bite")],
  Jackal: [byStrength("Bite")],
  Hyena: [byStrength("Bite")],
  Mastiff: [byStrength("Bite")],
  "Giant Fire Beetle": [resists("fire"), byStrength("Bite"), untyped("Bite", "attack", "fire")],
  "Iron Golem": [["Fiery Bolt", "attack", { "attack.ability": ["str", "con"] }]],
  "Stone Golem": [["Force Bolt", "attack", { "attack.ability": ["str", "con"] }]],
  "Spirit Naga": [
    reach("Bite", 10),
    ["Bite", "attack", { "attack.ability": ["", "dex"] }],
    ["Necrotic Ray", "attack", { "attack.ability": ["", "dex"] }]
  ],
  Seahorse: [["Bubble Dash", "utility", { "activation.type": ["bonus", "action"] }]],
  Roper: [["Reel", "utility", { "activation.type": ["bonus", "action"] }]]
};
