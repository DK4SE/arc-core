/**
 * The 21 cases beside ARC of today. Three kinds of entries, and none of them is a guess:
 *
 *   covered  a test of the real engine plays it: [file, words of the name of the test]
 *   gaps     played too, and the result is not the one of the book: tests/sheet-arc.test.mjs, marked "todo"
 *   read     seen in the code or missing from it, but not played. It still has to be confirmed
 */
export const AUDIT = {
  covered: {
    "quivering-palm": [
      ["phb2024", "Quivering Palm: one creature at a time"],
      ["sheet-arc", "can be ended without harm"]
    ],
    beholder: [["sheet-arc", "a condition that ends when the watcher"]],
    counterspell: [
      ["reactions", "Counterspell: the first that works stops the rest"],
      ["phb2024", "Counterspell answers Divine Smite"]
    ],
    shield: [
      ["sheet-arc", "Shield is offered against a hit"],
      ["sheet-arc", "Shield is offered when Magic Missile"]
    ],
    "giant-toad": [
      ["holds", "a stomach: hurt on the worm's turns"],
      ["holds", "a grapple ends when the grappler is Incapacitated"]
    ],
    "summon-beast": [
      ["monsters", "a summoned spirit attacks half the level"],
      ["sheet-arc", "a summoned spirit without a command"]
    ],
    "aura-of-protection": [
      ["one-effect", "two paladins: the better Aura of Protection counts"],
      ["sheet-arc", "Aura of Protection is off"]
    ],
    werewolf: [["shapes", "who bears the curse gets up as a werewolf"]],
    "legendary-dragon": [["monster-texts", "a legendary action that casts a spell"]],
    "undead-fortitude": [["later", "Undead Fortitude does not stand up"]],
    "divine-smite": [["phb2024", "Counterspell answers Divine Smite"]],
    rage: [
      ["phb2024", "Rage: kept by an attack"],
      ["sheet-arc", "Rage is over as soon as"],
      ["sheet-arc", "an attack on a friend does not keep"]
    ],
    regeneration: [["traits", "Regeneration works, stops after fire"]],
    "vampire-spawn": [["monsters", "a drained maximum, and the drainer"]],
    "cloak-of-displacement": [
      ["magic-items", "a Cloak of Displacement works until"],
      ["sheet-arc", "a Cloak of Displacement does nothing at Speed 0"]
    ]
  },
  gaps: {},
  read: {
    counterspell: "nothing asks whether the spell has components",
    "giant-toad": "nothing keeps a creature from its Bite while somebody is swallowed",
    "petrifying-gaze": "the reflection is passed over in silence",
    beholder: "which ray it is stays with the user: no die, and no memory of the rays of this turn",
    "spirit-guardians": "enemies are hurt and allies spared; the caster cannot pick others",
    "hunters-mark": "moving the mark, and its longer time with higher slots, are left to dnd5e"
  }
};
