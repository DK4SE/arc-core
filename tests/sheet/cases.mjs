/**
 * What has to happen, written from the books before any sheet existed. docs/developers/cases.md is made from this file.
 *
 *   rule    book and printed page. Texts are never quoted: `says` and `never` are in our own words
 *   never   what must not happen: one entry for each restriction of the text, and for mistakes ARC once made
 *   doubts  what the text leaves open. `asks`: "once" for the whole world, or "scene" each time it comes up
 *           `decided`: what ARC follows, and `by` whom: the "book" says it elsewhere, or a "table" ruling where it leaves it open
 *   play    commands for tests/sheet/table.mjs, with every die written down. A die too many or too few is a failure
 *           ["see", question, answer]           what has to be true now
 *           ["holds", never, question, answer]  the same, as the proof that something forbidden did not happen
 *           ["refused", who, use, options, never?]  this has to be refused
 */
const at = (x, y = 0) => [x, y];
const hero = more => ({ hp: 100, ac: 10, team: "a", player: true, kind: "humanoid", at: at(0), ...more });
const foe = more => ({ hp: 100, ac: 10, team: "b", kind: "humanoid", at: at(5), ...more });

const MONK = hero({
  level: 17,
  attacks: 2,
  points: { focus: 8 },
  has: ["quivering-palm", "fist"],
  abilities: { wis: 3 },
  dc: 17
});
const PALADIN = hero({ level: 6, abilities: { cha: 3 }, has: ["aura-of-protection"] });
const TOAD = { hp: 39, ac: 11, team: "b", kind: "beast", size: "large", at: at(5), has: ["giant-toad"] };
const DRAGON = {
  hp: 256,
  ac: 19,
  team: "b",
  kind: "dragon",
  size: "huge",
  at: at(5),
  speed: 40,
  points: { resistance: 3, legendary: 3 },
  has: ["legendary-dragon", "scorching-ray", "command"],
  dc: 20,
  spellAttack: 12
};
const MEDUSA = {
  hp: 127,
  ac: 15,
  team: "b",
  kind: "monstrosity",
  at: at(0),
  abilities: { con: 3 },
  has: ["petrifying-gaze"]
};
const TROLL = { hp: 94, ac: 15, team: "b", kind: "giant", size: "large", has: ["regeneration"] };
const SPAWN = { hp: 50, max: 90, ac: 16, team: "b", kind: "undead", at: at(5), has: ["vampire-spawn"] };
const CLERIC = hero({ level: 5, slots: { 3: 2, 4: 1 }, abilities: { wis: 3 }, dc: 14, has: ["spirit-guardians"] });
const RANGER = hero({ attacks: 2, slots: { 1: 2, 3: 1 }, has: ["hunters-mark", "sword"], level: 5 });
const DRUID = hero({ slots: { 2: 1, 4: 1 }, pb: 3, spellAttack: 7, has: ["summon-beast"], level: 7 });
const ROGUE = hero({ level: 5, has: ["sneak-attack", "dagger", "sword"] });
const BARBARIAN = hero({ level: 5, points: { rage: 3 }, has: ["rage", "axe", "sling", "bless"], slots: { 1: 2 } });
const WOLF = { hp: 71, ac: 15, team: "b", kind: "monstrosity", at: at(5), size: "medium", has: ["werewolf"] };

export const CASES = {
  "quivering-palm": {
    title: "Quivering Palm",
    rule: { book: "PHB", page: 107 },
    tests: "an effect that waits for days and is ended later, by choice",
    never: {
      "two-at-once": "Two creatures carry the vibrations of the same monk",
      "nothing-to-end": "Ending vibrations hurts a creature that carries none",
      "hurts-early": "The vibrations hurt before the monk ends them",
      "wrong-strike": "A weapon starts the vibrations: only an Unarmed Strike does",
      "other-plane": "They are ended while monk and target are on different planes",
      unpaid: "They start without 4 Focus Points",
      "too-long": "They outlive as many days as the monk has levels"
    },
    doubts: [
      {
        id: "quivering-palm.second",
        asks: "once",
        says: "Only one creature can carry them. The book does not say whether a second hit ends the first ones, or cannot start new ones",
        options: ["replace", "refuse"],
        decided: "New vibrations end the old ones",
        by: "table",
        today: "ARC ends the first ones"
      }
    ],
    situations: [
      {
        id: "ended-for-an-attack",
        given: "A level 17 monk with 8 Focus Points and two attacks. Creature A beside them.",
        happens:
          "An Unarmed Strike hits A, and 4 points start the vibrations. The monk gives up the second attack to end them. A fails the Constitution save and takes 10d12 Force damage.",
        who: { monk: MONK, a: foe() },
        dice: [15, 2, 5, 60],
        answers: { "quivering-palm": true },
        play: [
          ["turn", "monk"],
          ["use", "monk", "fist", { on: "a" }],
          ["see", "points monk focus", 4],
          ["see", "bears a vibrations", true],
          ["holds", "hurts-early", "hp a", 98],
          ["use", "monk", "quivering-palm.end", { on: "a", cost: "attack" }],
          ["see", "hp a", 38],
          ["see", "bears a vibrations", false],
          ["see", "spent monk action", true],
          ["refused", "monk", "fist", { on: "a" }]
        ]
      },
      {
        id: "saved-by-an-action",
        given: "The same, on the next turn, with the whole action. A makes the save.",
        happens: "Half of the damage. After that there is nothing left to end.",
        who: { monk: MONK, a: foe(), b: foe({ at: at(0, 5) }) },
        dice: [15, 2, 18, 61],
        answers: { "quivering-palm": true },
        play: [
          ["turn", "monk"],
          ["use", "monk", "fist", { on: "a" }],
          ["turn", "a"],
          ["turn", "monk"],
          ["refused", "monk", "quivering-palm.end", { on: "b" }, "nothing-to-end"],
          ["use", "monk", "quivering-palm.end", { on: "a", cost: "action" }],
          ["see", "hp a", 68],
          ["refused", "monk", "quivering-palm.end", { on: "a" }, "nothing-to-end"]
        ]
      },
      {
        id: "a-second-creature",
        given:
          "A carries the vibrations. The monk hits B and wants to start them there. The GM has ruled that new ones replace the old.",
        happens:
          "B carries them, and A no longer does. Nobody is hurt by that. The monk then lets them go, for free and without harm.",
        who: { monk: MONK, a: foe(), b: foe({ at: at(0, 5) }) },
        rulings: { "quivering-palm.second": "replace" },
        dice: [15, 2, 15, 2],
        answers: { "quivering-palm": true },
        play: [
          ["turn", "monk"],
          ["use", "monk", "fist", { on: "a" }],
          ["use", "monk", "fist", { on: "b" }],
          ["see", "bears b vibrations", true],
          ["holds", "two-at-once", "bears a vibrations", false],
          ["see", "hp a", 98],
          ["see", "points monk focus", 0],
          ["use", "monk", "quivering-palm.release", { on: "b" }],
          ["see", "bears b vibrations", false],
          ["see", "hp b", 98]
        ]
      },
      {
        id: "limits",
        given: "A monk with a sword; then with 3 points left; then on another plane; and 17 days later.",
        happens:
          "The sword starts nothing. Without 4 points nothing starts. Nothing is ended across planes. After 17 days the vibrations are gone.",
        who: {
          monk: { ...MONK, points: { focus: 7 }, has: [...MONK.has, "sword"] },
          a: foe(),
          b: foe({ at: at(0, 5) })
        },
        rulings: { "quivering-palm.second": "replace" },
        dice: [15, 4, 15, 2, 15, 2],
        answers: { "quivering-palm": true },
        play: [
          ["turn", "monk"],
          ["use", "monk", "sword", { on: "a" }],
          ["holds", "wrong-strike", "bears a vibrations", false],
          ["use", "monk", "fist", { on: "a" }],
          ["see", "bears a vibrations", true],
          ["turn", "a"],
          ["turn", "monk"],
          ["use", "monk", "fist", { on: "b" }],
          ["holds", "unpaid", "bears b vibrations", false],
          ["see", "bears a vibrations", true],
          ["put", "a", { plane: "ethereal" }],
          ["refused", "monk", "quivering-palm.end", { on: "a", cost: "attack" }, "other-plane"],
          ["wait", 16 * 86400],
          ["see", "bears a vibrations", true],
          ["wait", 86400],
          ["holds", "too-long", "bears a vibrations", false]
        ]
      }
    ]
  },

  counterspell: {
    title: "Counterspell",
    rule: {
      book: "PHB",
      page: 258,
      also: "PHB 236: one spell slot per turn. Sage Advice: it works whatever the spell's casting time"
    },
    tests: "stopping something in the middle, with its costs settled apart",
    never: {
      "still-lands": "The stopped spell does something anyway",
      "slot-lost": "The stopped caster loses the spell slot",
      "action-back": "The stopped caster gets the action back",
      "no-components": "It answers a spell without Verbal, Somatic or Material components",
      "too-far": "It answers a caster more than 60 feet away or out of sight",
      "second-slot": "Somebody who has already spent a slot this turn answers with another one"
    },
    doubts: [
      {
        id: "counterspell.knows-the-spell",
        asks: "once",
        says: "Whether the one who answers is told which spell is being cast before deciding",
        options: ["told", "not told"],
        decided: "Only that a spell is being cast",
        by: "table",
        today: "The question names no spell, and the card keeps the name back until everybody has answered"
      }
    ],
    situations: [
      {
        id: "stopped",
        given:
          "A mage casts Fireball with a level 3 slot, 40 feet from a wizard with Counterspell. The mage fails the save.",
        happens:
          "No Fireball. The mage keeps the slot and has used the action. The wizard has used a slot and the Reaction.",
        who: {
          mage: foe({ slots: { 3: 1 }, has: ["fireball"], dc: 15, at: at(40) }),
          wizard: hero({ slots: { 3: 1 }, has: ["counterspell"], dc: 15 })
        },
        dice: [5],
        answers: { counterspell: true },
        play: [
          ["turn", "mage"],
          ["use", "mage", "fireball", { on: ["wizard"], slot: 3 }],
          ["holds", "still-lands", "hp wizard", 100],
          ["holds", "slot-lost", "slots mage 3", 1],
          ["holds", "action-back", "spent mage action", true],
          ["see", "slots wizard 3", 0],
          ["see", "spent wizard reaction", true]
        ]
      },
      {
        id: "not-stopped",
        given: "The same, and the mage makes the save.",
        happens: "The Fireball goes off, and both slots are gone.",
        who: {
          mage: foe({ slots: { 3: 1 }, has: ["fireball"], dc: 15, at: at(40) }),
          wizard: hero({ slots: { 3: 1 }, has: ["counterspell"], dc: 15 })
        },
        dice: [16, 4, 30],
        answers: { counterspell: true },
        play: [
          ["turn", "mage"],
          ["use", "mage", "fireball", { on: ["wizard"], slot: 3 }],
          ["see", "hp wizard", 70],
          ["see", "slots mage 3", 0],
          ["see", "slots wizard 3", 0]
        ]
      },
      {
        id: "a-chain",
        given: "The wizard answers, and a friend of the mage answers the answer.",
        happens:
          "The wizard's Counterspell is stopped: that slot stays, the Reaction is wasted, and the Fireball goes off.",
        who: {
          mage: foe({ slots: { 3: 1 }, has: ["fireball"], dc: 15, at: at(40) }),
          friend: foe({ slots: { 3: 1 }, has: ["counterspell"], dc: 15, at: at(45) }),
          wizard: hero({ slots: { 3: 1 }, has: ["counterspell"], dc: 15 })
        },
        dice: [3, 4, 30],
        answers: { counterspell: ["wizard", "friend"] },
        play: [
          ["turn", "mage"],
          ["use", "mage", "fireball", { on: ["wizard"], slot: 3 }],
          ["see", "hp wizard", 70],
          ["see", "slots wizard 3", 1],
          ["see", "spent wizard reaction", true],
          ["see", "slots friend 3", 0]
        ]
      },
      {
        id: "not-offered",
        given:
          "The caster is 65 feet away; then near, with a spell that has no components; then the mage would answer in the turn of a slot already spent.",
        happens:
          "Too far, or without components, nobody is asked. In the end the wizard answers the last Fireball, and the mage cannot answer back.",
        who: {
          mage: foe({ slots: { 3: 2 }, has: ["fireball", "mind-trick", "counterspell"], at: at(65), dc: 15 }),
          wizard: hero({ slots: { 3: 2 }, has: ["counterspell"], dc: 15 })
        },
        dice: [4, 30, 16, 4, 30],
        answers: { counterspell: true },
        play: [
          ["turn", "mage"],
          ["use", "mage", "fireball", { on: ["wizard"], slot: 3 }],
          ["holds", "too-far", "asked counterspell", 0],
          ["put", "mage", { at: at(30) }],
          ["turn", "wizard"],
          ["turn", "mage"],
          ["use", "mage", "mind-trick", { on: "wizard" }],
          ["holds", "no-components", "asked counterspell", 0],
          ["turn", "wizard"],
          ["turn", "mage"],
          ["use", "mage", "fireball", { on: ["wizard"], slot: 3 }],
          ["holds", "second-slot", "asked counterspell mage", 0],
          ["see", "slots mage 3", 0]
        ]
      }
    ]
  },

  shield: {
    title: "Shield",
    rule: { book: "PHB", page: 316 },
    tests: "a Reaction that changes a roll already made, and a bonus that ends on a turn",
    never: {
      "stops-critical": "It turns a Critical Hit into a miss",
      outlasts: "The bonus is still there once the caster's next turn has started",
      "missile-hurts": "Magic Missile hurts who has Shield up",
      "on-a-save": "It is offered against a spell that asks for a save"
    },
    doubts: [
      {
        id: "shield.knows-the-roll",
        asks: "once",
        says: "Whether the player is told the attack's total before deciding, or offered Shield also when it cannot help",
        options: ["told", "not told"],
        decided: "Shield is offered at every hit, without the total and without saying whether it helps",
        by: "table",
        today: "ARC offers it at every hit"
      }
    ],
    situations: [
      {
        id: "turns-the-hit",
        given: "A wizard with AC 13 is hit by a 16. A second attack totals 17.",
        happens: "Shield makes the AC 18: both attacks miss. When the wizard's next turn starts, the AC is 13 again.",
        who: { foe: foe({ attacks: 2, has: ["sword"] }), wizard: hero({ ac: 13, slots: { 1: 2 }, has: ["shield"] }) },
        dice: [11, 12],
        answers: { shield: true },
        play: [
          ["turn", "foe"],
          ["use", "foe", "sword", { on: "wizard" }],
          ["see", "hp wizard", 100],
          ["see", "ac wizard", 18],
          ["use", "foe", "sword", { on: "wizard" }],
          ["see", "hp wizard", 100],
          ["see", "slots wizard 1", 1],
          ["turn", "wizard"],
          ["holds", "outlasts", "ac wizard", 13]
        ]
      },
      {
        id: "critical",
        given: "The attack is a natural 20.",
        happens: "Shield can be cast, and the Critical Hit still hits.",
        who: { foe: foe({ has: ["sword"] }), wizard: hero({ ac: 13, slots: { 1: 2 }, has: ["shield"] }) },
        dice: [20, 9],
        answers: { shield: true },
        play: [
          ["turn", "foe"],
          ["use", "foe", "sword", { on: "wizard" }],
          ["holds", "stops-critical", "hp wizard", 88],
          ["see", "ac wizard", 18]
        ]
      },
      {
        id: "magic-missile",
        given: "Three darts of Magic Missile: two at the wizard, one at a friend.",
        happens: "The wizard is targeted, casts Shield and takes nothing. The friend's dart lands.",
        who: {
          foe: foe({ slots: { 1: 1 }, has: ["magic-missile"] }),
          wizard: hero({ ac: 13, slots: { 1: 1 }, has: ["shield"] }),
          friend: hero({ at: at(0, 5) })
        },
        dice: [3],
        answers: { shield: true },
        play: [
          ["turn", "foe"],
          ["use", "foe", "magic-missile", { on: ["wizard", "wizard", "friend"], slot: 1 }],
          ["holds", "missile-hurts", "hp wizard", 100],
          ["see", "hp friend", 96],
          ["see", "asked shield", 1]
        ]
      },
      {
        id: "a-save",
        given: "A Fireball instead of an attack.",
        happens: "Shield is not offered.",
        who: {
          foe: foe({ slots: { 3: 1 }, has: ["fireball"], dc: 15, at: at(40) }),
          wizard: hero({ ac: 13, slots: { 1: 1 }, has: ["shield"] })
        },
        dice: [4, 30],
        answers: { shield: true },
        play: [
          ["turn", "foe"],
          ["use", "foe", "fireball", { on: ["wizard"], slot: 3 }],
          ["holds", "on-a-save", "asked shield", 0],
          ["see", "hp wizard", 70]
        ]
      }
    ]
  },

  "giant-toad": {
    title: "Giant Toad: Bite and Swallow",
    rule: { book: "MM", page: 360 },
    tests: "one state that follows from another, tied to the creature that caused it",
    never: {
      "not-held": "It swallows a creature it is not grappling",
      "too-big": "It holds or swallows a Large creature",
      "second-meal": "It swallows a second creature while one is inside",
      "bites-full": "It bites while a creature is inside",
      "still-grappled": "The swallowed creature stays Grappled",
      "acid-on-its-turn": "The acid burns on the victim's turns",
      "out-for-free": "The victim leaves a dead toad without being Prone"
    },
    doubts: [
      {
        id: "giant-toad.attacks-inside",
        asks: "once",
        says: "Total Cover protects from outside. The book does not say what the victim can do to the toad from inside",
        options: ["may attack the toad", "GM decides each time"],
        decided: "It may attack the toad",
        by: "table",
        today: "ARC lets the victim attack the toad"
      }
    ],
    situations: [
      {
        id: "bite-and-swallow",
        given: "The toad bites a Medium creature, and swallows it on its next turn.",
        happens:
          "The bite deals Piercing and Poison damage and grapples (escape DC 12). Swallowed: no longer Grappled, but Blinded and Restrained, with Total Cover. 3d6 Acid at the end of each of the toad's turns.",
        who: { toad: TOAD, a: hero({ at: at(0) }) },
        dice: [12, 4, 5, 10, 12],
        play: [
          ["turn", "toad"],
          ["use", "toad", "giant-toad.bite", { on: "a" }],
          ["see", "hp a", 89],
          ["see", "spent toad action", true],
          ["see", "has a grappled", true],
          ["turn", "a"],
          ["turn", "toad"],
          ["use", "toad", "giant-toad.swallow", { on: "a" }],
          ["see", "has a blinded", true],
          ["see", "has a restrained", true],
          ["see", "has a cover-total", true],
          ["holds", "still-grappled", "has a grappled", false],
          ["turn", "a"],
          ["see", "hp a", 79],
          ["turn", "toad"],
          ["holds", "acid-on-its-turn", "hp a", 79],
          ["turn", "a"],
          ["see", "hp a", 67]
        ]
      },
      {
        id: "refusals",
        given: "Another creature near, a Large one, and a full stomach.",
        happens:
          "It cannot swallow who it does not hold, a Large creature is bitten but not held, and with someone inside it neither bites nor swallows.",
        who: {
          toad: TOAD,
          a: hero({ at: at(0) }),
          big: hero({ at: at(10), size: "large" }),
          b: hero({ at: at(5, 5) })
        },
        dice: [12, 4, 5, 12, 4, 5, 10],
        play: [
          ["turn", "toad"],
          ["refused", "toad", "giant-toad.swallow", { on: "a" }, "not-held"],
          ["use", "toad", "giant-toad.bite", { on: "big" }],
          ["holds", "too-big", "has big grappled", false],
          ["turn", "a"],
          ["turn", "toad"],
          ["use", "toad", "giant-toad.bite", { on: "a" }],
          ["turn", "a"],
          ["turn", "toad"],
          ["use", "toad", "giant-toad.swallow", { on: "a" }],
          ["turn", "a"],
          ["turn", "toad"],
          ["refused", "toad", "giant-toad.bite", { on: "big" }, "bites-full"],
          ["give", "b", "giant-toad.held", { from: "toad" }],
          ["refused", "toad", "giant-toad.swallow", { on: "b" }, "second-meal"]
        ]
      },
      {
        id: "the-toad-dies",
        given: "A creature is inside when the toad drops to 0 Hit Points.",
        happens: "It is no longer Restrained. It can leave for 5 feet of movement, and comes out Prone.",
        who: { toad: { ...TOAD, hp: 5 }, a: hero({ at: at(0) }), b: hero({ at: at(10) }) },
        dice: [12, 4, 5, 10],
        play: [
          ["turn", "toad"],
          ["use", "toad", "giant-toad.bite", { on: "a" }],
          ["turn", "a"],
          ["turn", "toad"],
          ["use", "toad", "giant-toad.swallow", { on: "a" }],
          ["turn", "b"],
          ["hurt", "toad", 10, "slashing"],
          ["see", "has a restrained", false],
          ["see", "has a blinded", true],
          ["turn", "a"],
          ["use", "a", "giant-toad.leave", {}],
          ["holds", "out-for-free", "has a prone", true],
          ["see", "has a blinded", false],
          ["see", "moved a", 5],
          ["refused", "a", "giant-toad.leave", {}]
        ]
      },
      {
        id: "lets-go",
        given: "The toad holds a creature and is Stunned.",
        happens: "The grapple ends, as every grapple does when the grappler is Incapacitated.",
        who: { toad: TOAD, a: hero({ at: at(0) }) },
        dice: [12, 4, 5],
        play: [
          ["turn", "toad"],
          ["use", "toad", "giant-toad.bite", { on: "a" }],
          ["see", "has a grappled", true],
          ["give", "toad", "stunned"],
          ["see", "has a grappled", false]
        ]
      }
    ]
  },

  "petrifying-gaze": {
    title: "Medusa: Petrifying Gaze",
    rule: { book: "MM", page: 205 },
    tests: "two steps with a turn between them, and a power that recharges",
    never: {
      "at-once": "The first failure petrifies",
      "too-early": "The second save comes at the end of the turn in which the gaze landed",
      both: "The creature is Restrained and Petrified by the gaze at the same time",
      "save-when-free": "It repeats the save after it stopped being Restrained",
      "no-recharge": "The gaze is used again before a 5 or 6 brings it back"
    },
    doubts: [
      {
        id: "petrifying-gaze.reflection",
        asks: "scene",
        says: "Whether there is a reflection in the Cone, and whether the medusa sees it",
        options: ["yes", "no"],
        today: "ARC passes over that sentence in silence"
      },
      {
        id: "petrifying-gaze.lasts",
        asks: "once",
        says: "The text gives Petrified no end",
        options: ["until magic ends it"],
        decided: "It lasts until magic ends it",
        by: "table",
        today: "ARC keeps it until somebody removes it"
      }
    ],
    situations: [
      {
        id: "two-failures",
        given: "A creature in the 30-foot Cone fails the first save and the second one.",
        happens:
          "Restrained at once. At the end of its next turn it saves again, and is Petrified instead of Restrained.",
        who: { medusa: MEDUSA, a: hero({ at: at(10) }) },
        dice: [5, 6, 3],
        play: [
          ["turn", "medusa"],
          ["use", "medusa", "petrifying-gaze", { toward: 1 }],
          ["see", "has a restrained", true],
          ["see", "spent medusa bonus", true],
          ["holds", "at-once", "has a petrified", false],
          ["turn", "a"],
          ["see", "has a petrified", false],
          ["turn", "medusa"],
          ["see", "has a petrified", true],
          ["holds", "both", "bears a stiffening", false],
          ["holds", "no-recharge", "ready medusa petrifying-gaze", false]
        ]
      },
      {
        id: "shakes-it-off",
        given: "It fails first, and makes the second save. Another one, outside of the Cone, is left alone.",
        happens: "It is free again, and no later save comes.",
        who: { medusa: MEDUSA, a: hero({ at: at(10) }), b: hero({ at: at(-10) }) },
        dice: [5, 15, 6],
        play: [
          ["turn", "medusa"],
          ["use", "medusa", "petrifying-gaze", { toward: 1 }],
          ["turn", "a"],
          ["turn", "b"],
          ["see", "has a restrained", false],
          ["see", "has b restrained", false],
          ["turn", "medusa"],
          ["see", "ready medusa petrifying-gaze", true],
          ["turn", "a"],
          ["turn", "b"],
          ["holds", "save-when-free", "has a petrified", false]
        ]
      },
      {
        id: "its-own-reflection",
        given: "The GM says the medusa sees itself in a mirror inside the Cone. It fails its save.",
        happens:
          "The medusa is Restrained. Its next turn is the one after this: the second save comes at the end of that one.",
        who: { medusa: MEDUSA, a: hero({ at: at(10) }) },
        scene: { "petrifying-gaze.reflection": "yes" },
        dice: [2, 18, 1, 4],
        play: [
          ["turn", "medusa"],
          ["use", "medusa", "petrifying-gaze", { toward: 1 }],
          ["see", "has medusa restrained", true],
          ["turn", "a"],
          ["holds", "too-early", "has medusa petrified", false],
          ["turn", "medusa"],
          ["turn", "a"],
          ["see", "has medusa petrified", true]
        ]
      }
    ]
  },

  "spirit-guardians": {
    title: "Spirit Guardians",
    rule: { book: "PHB", page: 319 },
    tests: "an area that moves with its caster and acts on whoever is inside",
    never: {
      "spared-suffer": "A creature the caster spared is slowed or has to save",
      "caster-suffers": "The caster is slowed or has to save",
      "twice-a-turn": "One creature saves twice in the same turn",
      "on-cast": "Creatures save when the spell is cast, without the area entering their space",
      "without-concentration": "It goes on after Concentration ends"
    },
    doubts: [
      {
        id: "spirit-guardians.cast-on-top",
        asks: "once",
        says: "Whether the area appearing on a creature counts as entering its space. The table can read it both ways",
        options: ["no save on casting", "save on casting"],
        decided: "No save when the Emanation appears",
        by: "table",
        today: "ARC asks for the save when a creature enters, when the area comes to it, and at the end of its turn"
      }
    ],
    situations: [
      {
        id: "end-of-turn",
        given: "A level 5 cleric casts it with an enemy and a spared friend beside them.",
        happens:
          "Nothing on casting. The enemy's Speed is halved. When the enemy ends its turn there it saves: 3d8 Radiant damage, or half. The friend is left alone.",
        who: { cleric: CLERIC, a: foe({ at: at(10) }), friend: hero({ at: at(-5) }) },
        dice: [4, 14],
        play: [
          ["turn", "cleric"],
          ["use", "cleric", "spirit-guardians", { slot: 3, spare: ["friend"], pick: "radiant" }],
          ["holds", "on-cast", "hp a", 100],
          ["see", "speed a", 15],
          ["holds", "spared-suffer", "speed friend", 30],
          ["holds", "caster-suffers", "speed cleric", 30],
          ["turn", "a"],
          ["turn", "friend"],
          ["see", "hp a", 86],
          ["turn", "cleric"],
          ["see", "hp friend", 100],
          ["wait", 600],
          ["see", "speed a", 30]
        ]
      },
      {
        id: "once-a-turn",
        given: "The enemy walks in on its turn and ends the turn there. Then the cleric walks away and back.",
        happens: "One save for its turn. A new one in the cleric's turn, when the area enters its space, and only one.",
        who: { cleric: CLERIC, a: foe({ at: at(30) }) },
        dice: [4, 14, 17, 15],
        play: [
          ["turn", "cleric"],
          ["use", "cleric", "spirit-guardians", { slot: 3, pick: "radiant" }],
          ["turn", "a"],
          ["move", "a", at(10)],
          ["see", "hp a", 86],
          ["turn", "cleric"],
          ["holds", "twice-a-turn", "hp a", 86],
          ["move", "cleric", at(-10)],
          ["move", "cleric", at(0)],
          ["see", "hp a", 79],
          ["move", "cleric", at(-10)],
          ["move", "cleric", at(0)],
          ["holds", "twice-a-turn", "hp a", 79]
        ]
      },
      {
        id: "stronger-and-over",
        given: "Cast with a level 4 slot. Later the cleric is hurt and fails the save for Concentration.",
        happens: "4d8 damage instead of 3d8. When Concentration ends, the area and the slow Speed are gone.",
        who: { cleric: CLERIC, a: foe({ at: at(10) }) },
        dice: [4, 20, 3],
        play: [
          ["turn", "cleric"],
          ["use", "cleric", "spirit-guardians", { slot: 4, pick: "radiant" }],
          ["turn", "a"],
          ["turn", "cleric"],
          ["see", "rolled", "4d8"],
          ["see", "hp a", 80],
          ["hurt", "cleric", 12, "fire"],
          ["holds", "without-concentration", "speed a", 30],
          ["turn", "a"],
          ["turn", "cleric"],
          ["see", "hp a", 80]
        ]
      }
    ]
  },

  "summon-beast": {
    title: "Summon Beast",
    rule: { book: "PHB", page: 322, also: "PHB 323: Bestial Spirit" },
    tests: "a new creature: its numbers, who commands it, when it acts and when it goes",
    never: {
      "own-initiative": "The spirit rolls Initiative or acts before its caster",
      stays: "The spirit is still there at 0 Hit Points or after the spell",
      "costs-action": "Commanding it costs the caster something",
      "attacks-uncommanded": "Without a command it attacks",
      "on-a-creature": "It appears in a space that is taken, out of sight or beyond 90 feet"
    },
    doubts: [
      {
        id: "summon-beast.who-plays",
        asks: "once",
        says: "Who rolls and moves the spirit: the book says it obeys the caster",
        options: ["the caster's player", "the GM"],
        decided: "The player of the caster",
        by: "table",
        today: "The creature belongs to the players of its summoner"
      }
    ],
    situations: [
      {
        id: "land-level-4",
        given: "A druid casts it with a level 4 slot and chooses Land.",
        happens:
          "A spirit with AC 15 and 40 Hit Points, an ally, that acts right after the druid. On command it makes two Rend attacks for 1d8 + 8.",
        who: { druid: DRUID, a: foe({ at: at(20) }) },
        dice: [10, 5, 10, 6],
        play: [
          ["turn", "druid"],
          ["refused", "druid", "summon-beast", { slot: 4, pick: "land", at: at(20) }, "on-a-creature"],
          ["use", "druid", "summon-beast", { slot: 4, pick: "land", at: at(15) }],
          ["see", "ac spirit", 15],
          ["see", "hp spirit", 40],
          ["see", "team spirit", "a"],
          ["holds", "own-initiative", "after druid", "spirit"],
          ["turn", "spirit"],
          ["use", "spirit", "bestial-spirit.multiattack", { on: "a", command: true }],
          ["holds", "costs-action", "spent druid bonus", false],
          ["see", "hp a", 73],
          ["turn", "a"],
          ["see", "bears spirit dodging", false]
        ]
      },
      {
        id: "pack-tactics",
        given: "A Land spirit attacks a creature with the druid beside it. The spell was refused 95 feet away.",
        happens: "Advantage on the attack: the better of two dice.",
        who: { druid: DRUID, a: foe() },
        dice: [2, 10, 5],
        play: [
          ["turn", "druid"],
          ["refused", "druid", "summon-beast", { slot: 2, pick: "land", at: at(95) }, "on-a-creature"],
          ["use", "druid", "summon-beast", { slot: 2, pick: "land", at: at(10) }],
          ["see", "spent druid action", true],
          ["turn", "spirit"],
          ["use", "spirit", "bestial-spirit.multiattack", { on: "a", command: true }],
          ["see", "hp a", 89]
        ]
      },
      {
        id: "left-alone",
        given: "The druid gives no command.",
        happens: "It takes the Dodge action.",
        who: { druid: DRUID, a: foe({ at: at(20) }) },
        dice: [],
        play: [
          ["turn", "druid"],
          ["use", "druid", "summon-beast", { slot: 2, pick: "air", at: at(15) }],
          ["see", "hp spirit", 20],
          ["see", "ac spirit", 13],
          ["turn", "spirit"],
          ["turn", "a"],
          ["see", "bears spirit dodging", true],
          ["holds", "attacks-uncommanded", "hp a", 100]
        ]
      },
      {
        id: "goes-away",
        given: "The spirit drops to 0 Hit Points. In another fight the druid falls Unconscious.",
        happens: "It disappears both times.",
        who: { druid: { ...DRUID, hp: 20, slots: { 2: 2 } }, a: foe({ at: at(20) }) },
        dice: [],
        play: [
          ["turn", "druid"],
          ["use", "druid", "summon-beast", { slot: 2, pick: "land", at: at(15) }],
          ["see", "hp spirit", 30],
          ["hurt", "spirit", 30, "fire"],
          ["holds", "stays", "here spirit", false],
          ["turn", "a"],
          ["turn", "druid"],
          ["use", "druid", "summon-beast", { slot: 2, pick: "land", at: at(15) }],
          ["see", "here spirit", true],
          ["put", "druid", { hp: 5 }],
          ["hurt", "druid", 5, "fire"],
          ["holds", "stays", "here spirit", false]
        ]
      }
    ]
  },

  "aura-of-protection": {
    title: "Aura of Protection",
    rule: { book: "PHB", page: 111 },
    tests: "a bonus given by standing near somebody",
    never: {
      "while-incapacitated": "It helps while the paladin is Incapacitated",
      twice: "Two paladins' auras add up",
      enemies: "It helps enemies",
      beyond: "It helps beyond 10 feet"
    },
    doubts: [
      {
        id: "aura-of-protection.which",
        asks: "once",
        says: "With two paladins near, how the creature chooses which aura it benefits from",
        options: ["the better one", "ask"],
        decided:
          "The creature chooses, and it benefits from only one paladin's auras. The better one counts by itself when the other brings nothing more",
        by: "book",
        today: "ARC asks when the auras differ, once for the same paladins"
      }
    ],
    situations: [
      {
        id: "near-and-far",
        given:
          "A paladin with Charisma +3. A friend 10 feet away, one 15 feet away, an enemy beside them. Each saves against DC 13 and rolls a 10.",
        happens: "The paladin and the near friend succeed with 13. The far friend and the enemy fail.",
        who: { paladin: PALADIN, near: hero({ at: at(10) }), far: hero({ at: at(15) }), enemy: foe() },
        dice: [10, 10, 10, 10],
        play: [
          ["turn", "enemy"],
          ["see", "save paladin con 13", true],
          ["see", "save near con 13", true],
          ["holds", "beyond", "save far con 13", false],
          ["holds", "enemies", "save enemy con 13", false]
        ]
      },
      {
        id: "stunned",
        given: "The paladin is Stunned.",
        happens: "No bonus for anybody, until it passes.",
        who: { paladin: PALADIN, near: hero({ at: at(10) }), enemy: foe() },
        dice: [10, 10],
        play: [
          ["turn", "enemy"],
          ["give", "paladin", "stunned"],
          ["holds", "while-incapacitated", "save near con 13", false],
          ["take", "paladin", "stunned"],
          ["see", "save near con 13", true]
        ]
      },
      {
        id: "two-paladins",
        given: "A second paladin with Charisma +1 stands there too; and one with Charisma -1 alone.",
        happens: "+3, not +4. A paladin with a negative modifier still gives +1.",
        who: {
          paladin: PALADIN,
          other: hero({ at: at(5), abilities: { cha: 1 }, has: ["aura-of-protection"] }),
          near: hero({ at: at(10) }),
          poor: hero({ at: at(200), abilities: { cha: -1 }, has: ["aura-of-protection"] })
        },
        dice: [10, 10, 10],
        play: [
          ["turn", "near"],
          ["see", "save near con 13", true],
          ["holds", "twice", "save near con 14", false],
          ["see", "save poor con 11", true]
        ]
      }
    ]
  },

  werewolf: {
    title: "Werewolf: Shape-Shift and Bite",
    rule: { book: "MM", page: 327 },
    tests: "forms, an action that needs a form, and a curse that waits for 0 Hit Points",
    never: {
      "human-bites": "It bites in humanoid form",
      "beast-cursed": "A creature that is not a Humanoid is cursed",
      "same-day": "A creature that made the save is cursed by the same werewolf within 24 hours",
      "this-bite": "The bite that brings a creature to 0 Hit Points turns it, if it was not cursed before",
      "shape-heals": "Changing shape changes its Hit Points or AC"
    },
    doubts: [
      {
        id: "werewolf.who-plays",
        asks: "scene",
        says: "The new werewolf is under the GM's control: what it does is up to the GM",
        options: [],
        today: "ARC sets 10 Hit Points and leaves the sheet to the GM"
      }
    ],
    situations: [
      {
        id: "cursed",
        given:
          "In humanoid form it cannot bite. As a hybrid it is Large. Its bite curses a Humanoid, who later drops to 0 Hit Points.",
        happens: "The Humanoid becomes a Werewolf with 10 Hit Points instead of dying.",
        who: { wolf: WOLF, a: hero({ hp: 30, at: at(0) }) },
        dice: [12, 9, 5],
        play: [
          ["turn", "wolf"],
          ["refused", "wolf", "werewolf.bite", { on: "a" }, "human-bites"],
          ["use", "wolf", "werewolf.shape", { pick: "hybrid" }],
          ["see", "size wolf", "large"],
          ["see", "spent wolf bonus", true],
          ["holds", "shape-heals", "hp wolf", 71],
          ["use", "wolf", "werewolf.bite", { on: "a" }],
          ["see", "hp a", 18],
          ["see", "bears a curse", true],
          ["hurt", "a", 40, "fire"],
          ["see", "hp a", 10],
          ["see", "kind a", "werewolf"],
          ["see", "dead a", false]
        ]
      },
      {
        id: "shakes-it-off",
        given: "The Humanoid makes the save, and is bitten again the next round, and again a day later.",
        happens: "Immune to this werewolf's curse for 24 hours: no save the second time, a new save after a day.",
        who: { wolf: WOLF, a: hero({ at: at(0) }) },
        dice: [12, 9, 15, 12, 9, 12, 9, 5],
        play: [
          ["turn", "wolf"],
          ["use", "wolf", "werewolf.shape", { pick: "wolf" }],
          ["see", "size wolf", "medium"],
          ["use", "wolf", "werewolf.bite", { on: "a" }],
          ["see", "bears a curse", false],
          ["turn", "a"],
          ["turn", "wolf"],
          ["use", "wolf", "werewolf.bite", { on: "a" }],
          ["holds", "same-day", "bears a curse", false],
          ["wait", 86400],
          ["turn", "a"],
          ["turn", "wolf"],
          ["use", "wolf", "werewolf.bite", { on: "a" }],
          ["see", "bears a curse", true]
        ]
      },
      {
        id: "no-curse",
        given: "It bites a horse; then it brings an uncursed Humanoid to 0 Hit Points with one bite.",
        happens: "The horse only takes damage. The Humanoid falls and does not turn.",
        who: {
          wolf: { ...WOLF, attacks: 2 },
          horse: hero({ kind: "beast", at: at(0) }),
          a: hero({ hp: 8, at: at(5, 5) })
        },
        dice: [12, 9, 12, 9, 5],
        play: [
          ["turn", "wolf"],
          ["use", "wolf", "werewolf.shape", { pick: "wolf" }],
          ["use", "wolf", "werewolf.bite", { on: "horse" }],
          ["holds", "beast-cursed", "bears horse curse", false],
          ["turn", "a"],
          ["turn", "wolf"],
          ["use", "wolf", "werewolf.bite", { on: "a" }],
          ["holds", "this-bite", "kind a", "humanoid"],
          ["see", "hp a", 0]
        ]
      }
    ]
  },

  "legendary-dragon": {
    title: "Adult Red Dragon: Legendary Resistance and Legendary Actions",
    rule: { book: "MM", page: 255 },
    tests: "acting outside of one's turn with a budget, and changing the result of a save",
    never: {
      "own-turn": "It takes a Legendary Action in its own turn",
      "same-again": "It takes Fiery Rays or Commanding Presence twice before its next turn",
      fourth: "It takes a fourth Legendary Action before its next turn",
      "resists-success": "Legendary Resistance is offered after a save it made",
      "two-replaced": "Multiattack swaps more than one attack for Scorching Ray"
    },
    doubts: [
      {
        id: "legendary-dragon.lair",
        asks: "scene",
        says: "Whether the dragon is in its lair: then it has 4 Legendary Resistances and 4 Legendary Actions",
        options: ["yes", "no"],
        today: "ARC follows the number on the sheet"
      }
    ],
    situations: [
      {
        id: "resists",
        given: "The dragon fails a save and chooses to succeed. The next save it makes by itself.",
        happens: "One of three uses is gone. The second time nothing is offered.",
        who: { dragon: DRAGON, mage: hero({ at: at(40), slots: { 3: 2 }, has: ["fireball"], dc: 15 }) },
        dice: [4, 20, 16, 20],
        answers: { resistance: true },
        play: [
          ["turn", "mage"],
          ["use", "mage", "fireball", { on: ["dragon"], slot: 3 }],
          ["see", "hp dragon", 246],
          ["see", "points dragon resistance", 2],
          ["turn", "dragon"],
          ["turn", "mage"],
          ["use", "mage", "fireball", { on: ["dragon"], slot: 3 }],
          ["holds", "resists-success", "asked resistance", 1],
          ["see", "points dragon resistance", 2]
        ]
      },
      {
        id: "legendary-actions",
        given: "Three heroes end their turns one after the other.",
        happens:
          "Fiery Rays after the first. Not again after the second: Pounce instead, half its Speed and one Rend. After its own turn the uses are back.",
        who: {
          dragon: { ...DRAGON, has: [...DRAGON.has] },
          a: hero(),
          b: hero({ at: at(0, 5) }),
          c: hero({ at: at(0, 10) }),
          d: hero({ at: at(0, 15) })
        },
        dice: [10, 7, 10, 7, 10, 7, 10, 6, 5, 10, 6, 5],
        play: [
          ["turn", "dragon"],
          ["refused", "dragon", "legendary-dragon.pounce", { on: "a" }, "own-turn"],
          ["turn", "a"],
          ["turn", "b"],
          ["use", "dragon", "legendary-dragon.fiery-rays", { on: ["a", "a", "a"] }],
          ["see", "hp a", 79],
          ["see", "points dragon legendary", 2],
          ["turn", "c"],
          ["refused", "dragon", "legendary-dragon.fiery-rays", { on: ["a", "a", "a"] }, "same-again"],
          ["use", "dragon", "legendary-dragon.pounce", { on: "a", to: at(10) }],
          ["see", "hp a", 60],
          ["see", "at dragon", "10,0"],
          ["turn", "d"],
          ["use", "dragon", "legendary-dragon.pounce", { on: "a", to: at(5) }],
          ["see", "points dragon legendary", 0],
          ["refused", "dragon", "legendary-dragon.pounce", { on: "a" }, "fourth"],
          ["turn", "dragon"],
          ["see", "points dragon legendary", 3]
        ]
      },
      {
        id: "commands",
        given:
          "The dragon casts Command as a Legendary Action, wants to do it again, and to use Fiery Rays in its own turn.",
        happens: "Once is allowed, and neither of the others.",
        who: { dragon: DRAGON, a: hero(), b: hero({ at: at(0, 5) }) },
        dice: [],
        play: [
          ["turn", "dragon"],
          ["refused", "dragon", "legendary-dragon.fiery-rays", { on: ["a", "a", "a"] }, "own-turn"],
          ["refused", "dragon", "legendary-dragon.commanding-presence", { on: "a" }, "own-turn"],
          ["turn", "a"],
          ["use", "dragon", "legendary-dragon.commanding-presence", { on: "b" }],
          ["see", "points dragon legendary", 2],
          ["see", "spent dragon action", false],
          ["refused", "dragon", "legendary-dragon.commanding-presence", { on: "a" }, "same-again"]
        ]
      },
      {
        id: "multiattack",
        given: "On its turn the dragon uses Multiattack, and gives up one attack for Scorching Ray.",
        happens: "Two Rend attacks and one Scorching Ray. It cannot give up two.",
        who: { dragon: DRAGON, a: hero() },
        dice: [10, 6, 5, 10, 6, 5, 10, 7, 10, 7, 10, 7],
        play: [
          ["turn", "dragon"],
          ["refused", "dragon", "legendary-dragon.multiattack", { on: "a", swap: 2 }, "two-replaced"],
          ["use", "dragon", "legendary-dragon.multiattack", { on: "a", swap: 1 }],
          ["see", "hp a", 41]
        ]
      }
    ]
  },

  "undead-fortitude": {
    title: "Zombie: Undead Fortitude",
    rule: { book: "MM", page: 346 },
    tests: "stepping in between damage and its consequence",
    never: {
      "against-radiant": "It saves against Radiant damage",
      "against-critical": "It saves after a Critical Hit",
      heals: "A successful save gives back more than 1 Hit Point",
      "fixed-dc": "The DC ignores the damage taken"
    },
    doubts: [
      {
        id: "undead-fortitude.mixed",
        asks: "once",
        says: "What to do when only a part of the damage is Radiant, as with Divine Smite",
        options: ["any Radiant part stops it", "only all Radiant stops it"],
        decided: "Any Radiant part stops it",
        by: "table",
        today: "ARC lets any Radiant part stop it"
      }
    ],
    situations: [
      {
        id: "stands-up",
        given: "A zombie with 8 Hit Points and Constitution +3 takes 10 Slashing damage, then 5 more.",
        happens: "DC 15: it rolls 12 and stays at 1. Then DC 10: it rolls 4 and falls.",
        who: { zombie: { hp: 8, ac: 8, team: "b", kind: "undead", abilities: { con: 3 }, has: ["undead-fortitude"] } },
        dice: [12, 4],
        play: [
          ["turn", "zombie"],
          ["hurt", "zombie", 10, "slashing"],
          ["holds", "heals", "hp zombie", 1],
          ["see", "dead zombie", false],
          ["hurt", "zombie", 5, "slashing"],
          ["see", "dead zombie", true]
        ]
      },
      {
        id: "harder-with-damage",
        given: "20 damage at once.",
        happens: "DC 25: a 19 is not enough.",
        who: { zombie: { hp: 8, ac: 8, team: "b", kind: "undead", abilities: { con: 3 }, has: ["undead-fortitude"] } },
        dice: [19],
        play: [
          ["turn", "zombie"],
          ["hurt", "zombie", 20, "slashing"],
          ["holds", "fixed-dc", "dead zombie", true]
        ]
      },
      {
        id: "no-save",
        given: "Radiant damage; and a Critical Hit on another zombie.",
        happens: "No save: both fall.",
        who: {
          one: { hp: 8, ac: 8, team: "b", kind: "undead", abilities: { con: 3 }, has: ["undead-fortitude"] },
          two: { hp: 8, ac: 8, team: "b", kind: "undead", abilities: { con: 3 }, has: ["undead-fortitude"] }
        },
        dice: [],
        play: [
          ["turn", "one"],
          ["hurt", "one", 10, "radiant"],
          ["holds", "against-radiant", "dead one", true],
          ["hurt", "two", 10, "slashing", { critical: true }],
          ["holds", "against-critical", "dead two", true]
        ]
      }
    ]
  },

  "hold-person": {
    title: "Hold Person",
    rule: { book: "PHB", page: 286 },
    tests: "a condition that is fought off turn by turn and hangs on Concentration",
    never: {
      "not-humanoid": "It holds something that is not a Humanoid",
      "too-many": "A level 2 slot holds two creatures",
      "after-concentration": "Somebody stays Paralyzed after Concentration ends",
      "all-freed": "One target's success frees the others"
    },
    doubts: [
      {
        id: "hold-person.wrong-target",
        asks: "once",
        says: "What happens to the slot if the chosen creature only looks like a Humanoid",
        options: ["the slot is lost", "the spell cannot be cast"],
        decided: "The slot is spent, and the target seems to have made its save",
        by: "book",
        today: "ARC shows a successful save, and tells the reason to the GM alone"
      }
    ],
    situations: [
      {
        id: "held-and-freed",
        given: "A level 3 slot on two Humanoids. Both fail. At the end of its turn A succeeds, B fails.",
        happens: "Both Paralyzed: hits from 5 feet away are Critical Hits. A is free, B is not.",
        who: {
          mage: hero({ slots: { 2: 1, 3: 1 }, dc: 15, has: ["hold-person", "sword"] }),
          a: foe({ at: at(5) }),
          b: foe({ at: at(10) }),
          ogre: foe({ at: at(15), kind: "giant" })
        },
        dice: [3, 4, 18, 5],
        play: [
          ["turn", "mage"],
          ["refused", "mage", "hold-person", { on: ["ogre"], slot: 2 }, "not-humanoid"],
          ["refused", "mage", "hold-person", { on: ["a", "b"], slot: 2 }, "too-many"],
          ["use", "mage", "hold-person", { on: ["a", "b"], slot: 3 }],
          ["see", "has a paralyzed", true],
          ["see", "has b paralyzed", true],
          ["turn", "a"],
          ["turn", "b"],
          ["see", "has a paralyzed", false],
          ["holds", "all-freed", "has b paralyzed", true],
          ["turn", "mage"],
          ["see", "has b paralyzed", true]
        ]
      },
      {
        id: "critical-from-near",
        given: "A Paralyzed creature is struck with a sword from 5 feet away: 11 and 6 on the two dice of Advantage.",
        happens: "A Critical Hit: 2d8 + 3.",
        who: {
          mage: hero({ slots: { 2: 1 }, dc: 15, has: ["hold-person"] }),
          friend: hero({ at: at(10), has: ["sword"] }),
          a: foe({ at: at(5) })
        },
        dice: [3, 11, 6, 9],
        play: [
          ["turn", "mage"],
          ["use", "mage", "hold-person", { on: ["a"], slot: 2 }],
          ["turn", "friend"],
          ["use", "friend", "sword", { on: "a" }],
          ["see", "rolled", "2d8"],
          ["see", "hp a", 88]
        ]
      },
      {
        id: "concentration-ends",
        given: "The mage takes 24 damage and fails the save (DC 12).",
        happens: "Nobody is Paralyzed anymore.",
        who: { mage: hero({ slots: { 2: 1 }, dc: 15, has: ["hold-person"] }), a: foe({ at: at(5) }) },
        dice: [3, 11],
        play: [
          ["turn", "mage"],
          ["use", "mage", "hold-person", { on: ["a"], slot: 2 }],
          ["hurt", "mage", 24, "fire"],
          ["holds", "after-concentration", "has a paralyzed", false]
        ]
      }
    ]
  },

  thunderwave: {
    title: "Thunderwave",
    rule: { book: "PHB", page: 334 },
    tests: "an area, one damage roll for everybody, half on a success, and being pushed",
    never: {
      "pushed-on-success": "Who makes the save is pushed",
      "hits-caster": "The caster is hurt",
      behind: "Somebody outside of the 15-foot Cube is hurt",
      "rolls-for-each": "Damage is rolled again for each creature"
    },
    doubts: [
      {
        id: "thunderwave.objects",
        asks: "scene",
        says: "Which objects are not secured, and where they end up",
        options: [],
        today: "Not checked"
      }
    ],
    situations: [
      {
        id: "one-roll",
        given: "Two enemies in front and one behind. The first fails, the second succeeds.",
        happens:
          "One roll of 2d8, here 9: the first takes 9 and is pushed 10 feet, the second takes 4 and stays. The one behind is not touched.",
        who: {
          mage: hero({ slots: { 1: 1 }, dc: 13, has: ["thunderwave"] }),
          a: foe({ at: at(5) }),
          b: foe({ at: at(10) }),
          c: foe({ at: at(-5) })
        },
        dice: [4, 9, 17],
        play: [
          ["turn", "mage"],
          ["use", "mage", "thunderwave", { slot: 1, toward: 1 }],
          ["see", "hp a", 91],
          ["see", "at a", "15,0"],
          ["see", "hp b", 96],
          ["holds", "pushed-on-success", "at b", "10,0"],
          ["holds", "behind", "hp c", 100],
          ["holds", "hits-caster", "hp mage", 100],
          ["holds", "rolls-for-each", "rolled", "2d8"]
        ]
      },
      {
        id: "level-3",
        given: "The same with a level 3 slot.",
        happens: "4d8.",
        who: { mage: hero({ slots: { 3: 1 }, dc: 13, has: ["thunderwave"] }), a: foe({ at: at(5) }) },
        dice: [4, 20],
        play: [
          ["turn", "mage"],
          ["use", "mage", "thunderwave", { slot: 3, toward: 1 }],
          ["see", "rolled", "4d8"],
          ["see", "hp a", 80]
        ]
      }
    ]
  },

  "divine-smite": {
    title: "Divine Smite",
    rule: { book: "PHB", page: 265, also: "PHB 236: one spell slot per turn" },
    tests: "a spell cast in the middle of an attack, whose damage belongs to that attack",
    never: {
      ranged: "It answers a hit with a ranged weapon",
      "on-a-miss": "It is offered after a miss",
      twice: "It is used twice in a turn: it takes the Bonus Action",
      "single-dice": "Its dice are not doubled by a Critical Hit"
    },
    doubts: [],
    situations: [
      {
        id: "against-undead",
        given: "A sword hits a zombie-like Undead. The paladin smites with a level 2 slot.",
        happens:
          "1d8 + 3 and 4d8 Radiant damage: two for level 1, one for the slot, one for the Undead. The Bonus Action and the slot are spent.",
        who: {
          paladin: hero({ attacks: 2, slots: { 1: 1, 2: 1 }, has: ["divine-smite", "sword"] }),
          a: foe({ kind: "undead" })
        },
        dice: [12, 5, 20, 12, 5],
        answers: { "divine-smite": 2 },
        play: [
          ["turn", "paladin"],
          ["use", "paladin", "sword", { on: "a" }],
          ["see", "rolled", "1d8 4d8"],
          ["see", "hp a", 72],
          ["see", "spent paladin bonus", true],
          ["see", "slots paladin 2", 0],
          ["use", "paladin", "sword", { on: "a" }],
          ["holds", "twice", "asked divine-smite", 1],
          ["see", "hp a", 64]
        ]
      },
      {
        id: "critical",
        given: "A natural 20 against a Humanoid, with a level 1 slot.",
        happens: "The dice of both are doubled: 2d8 + 3 and 4d8.",
        who: { paladin: hero({ slots: { 1: 1 }, has: ["divine-smite", "sword"] }), a: foe() },
        dice: [20, 9, 18],
        answers: { "divine-smite": 1 },
        play: [
          ["turn", "paladin"],
          ["use", "paladin", "sword", { on: "a" }],
          ["holds", "single-dice", "rolled", "2d8 4d8"],
          ["see", "hp a", 70]
        ]
      },
      {
        id: "not-offered",
        given: "A miss with the sword; then a hit with a bow.",
        happens: "Nobody is asked.",
        who: {
          paladin: hero({ attacks: 2, slots: { 1: 1 }, has: ["divine-smite", "sword", "bow"] }),
          a: foe({ ac: 15 })
        },
        dice: [2, 16, 4],
        answers: { "divine-smite": 1 },
        play: [
          ["turn", "paladin"],
          ["use", "paladin", "sword", { on: "a" }],
          ["holds", "on-a-miss", "asked divine-smite", 0],
          ["use", "paladin", "bow", { on: "a" }],
          ["holds", "ranged", "asked divine-smite", 0],
          ["see", "hp a", 93]
        ]
      }
    ]
  },

  rage: {
    title: "Rage",
    rule: { book: "PHB", page: 51 },
    tests: "a state that lives from turn to turn and forbids things",
    never: {
      casts: "A raging barbarian casts a spell or keeps Concentration",
      heavy: "Rage starts in Heavy armor",
      forever: "It lasts longer than 10 minutes",
      "kept-idle": "It goes on after a turn in which nothing extended it",
      "ranged-bonus": "The damage bonus goes to an attack without Strength"
    },
    doubts: [
      {
        id: "rage.forced-save",
        asks: "once",
        says: "Whether extending counts only what is done in one's own turn: an Opportunity Attack comes on another turn",
        options: ["only on the own turn", "any time"],
        decided: "Only what the barbarian does on its own turn",
        by: "table",
        today: "ARC looks at what was done in the own turn"
      }
    ],
    situations: [
      {
        id: "raging",
        given: "A level 5 barbarian rages, strikes with an axe, slings a stone, and is hit for 11 Slashing damage.",
        happens:
          "+2 damage with the axe, nothing extra with the sling. Half of 11 is 5. Strength saves have Advantage. No spells.",
        who: { hero: { ...BARBARIAN, attacks: 2 }, a: foe() },
        dice: [12, 7, 12, 3, 4, 15],
        play: [
          ["turn", "hero"],
          ["use", "hero", "rage", {}],
          ["see", "points hero rage", 2],
          ["see", "spent hero bonus", true],
          ["use", "hero", "axe", { on: "a" }],
          ["see", "hp a", 88],
          ["use", "hero", "sling", { on: "a" }],
          ["holds", "ranged-bonus", "hp a", 83],
          ["hurt", "hero", 11, "slashing"],
          ["see", "hp hero", 95],
          ["see", "save hero str 15", true],
          ["turn", "a"],
          ["turn", "hero"],
          ["refused", "hero", "bless", { slot: 1 }, "casts"]
        ]
      },
      {
        id: "kept-and-lost",
        given: "It attacks on its next turn, spends a Bonus Action on the one after, and does nothing on the fourth.",
        happens: "The Rage goes on twice, and ends at the end of the fourth turn.",
        who: { hero: BARBARIAN, a: foe() },
        dice: [12, 7],
        play: [
          ["turn", "hero"],
          ["use", "hero", "rage", {}],
          ["turn", "a"],
          ["see", "bears hero raging", true],
          ["turn", "hero"],
          ["use", "hero", "axe", { on: "a" }],
          ["turn", "a"],
          ["see", "bears hero raging", true],
          ["turn", "hero"],
          ["use", "hero", "rage.extend", {}],
          ["turn", "a"],
          ["see", "bears hero raging", true],
          ["turn", "hero"],
          ["turn", "a"],
          ["holds", "kept-idle", "bears hero raging", false]
        ]
      },
      {
        id: "what-counts",
        given:
          "It rages, and its only attack is a Reaction on the enemy's turn. The GM has ruled that only the own turn counts.",
        happens: "The Reaction does not extend it. The Rage ends with the barbarian's next turn.",
        who: { hero: BARBARIAN, a: foe() },
        rulings: { "rage.forced-save": "own-turn" },
        dice: [12, 7],
        play: [
          ["turn", "hero"],
          ["use", "hero", "rage", {}],
          ["turn", "a"],
          ["use", "hero", "axe", { on: "a", cost: "reaction" }],
          ["turn", "hero"],
          ["turn", "a"],
          ["holds", "kept-idle", "bears hero raging", false]
        ]
      },
      {
        id: "ends-early",
        given:
          "Heavy armor; Concentration when the Rage starts; then the barbarian is Stunned; and one that goes on for 10 minutes.",
        happens:
          "No Rage in Heavy armor. Concentration ends when it starts. Incapacitated, the Rage ends. After 10 minutes it is over.",
        who: { hero: BARBARIAN, plated: { ...BARBARIAN, armor: "heavy" }, a: foe() },
        dice: [],
        play: [
          ["turn", "plated"],
          ["refused", "plated", "rage", {}, "heavy"],
          ["turn", "hero"],
          ["use", "hero", "bless", { slot: 1 }],
          ["see", "concentrates hero", true],
          ["use", "hero", "rage", {}],
          ["holds", "casts", "concentrates hero", false],
          ["give", "hero", "stunned"],
          ["see", "bears hero raging", false],
          ["take", "hero", "stunned"],
          ["turn", "a"],
          ["turn", "hero"],
          ["use", "hero", "rage", {}],
          ["wait", 600],
          ["holds", "forever", "bears hero raging", false]
        ]
      }
    ]
  },

  "sneak-attack": {
    title: "Sneak Attack",
    rule: {
      book: "PHB",
      page: 129,
      also: "Sage Advice: once per turn, also on somebody else's turn; not with Unarmed Strikes"
    },
    tests: "an extra with two ways to earn it, once in each turn",
    never: {
      twice: "It is dealt twice in one turn",
      "wrong-weapon": "It comes with a weapon that is neither Finesse nor Ranged",
      "with-disadvantage": "An ally near earns it while the attack has Disadvantage",
      unaided: "It comes without Advantage and without an ally near",
      "useless-ally": "An Incapacitated ally counts"
    },
    doubts: [],
    situations: [
      {
        id: "ally-near",
        given:
          "A level 5 rogue with a dagger, an ally beside the target. Two hits in the same turn; then one on the target's turn.",
        happens: "+3d6 on the first hit, not on the second. On another turn it comes again.",
        who: { rogue: { ...ROGUE, attacks: 2 }, friend: hero({ at: at(10) }), a: foe() },
        dice: [12, 2, 10, 12, 2, 12, 2, 11],
        play: [
          ["turn", "rogue"],
          ["use", "rogue", "dagger", { on: "a" }],
          ["see", "rolled", "1d4 3d6"],
          ["see", "hp a", 85],
          ["use", "rogue", "dagger", { on: "a" }],
          ["holds", "twice", "hp a", 80],
          ["turn", "a"],
          ["use", "rogue", "dagger", { on: "a", cost: "reaction" }],
          ["see", "hp a", 64]
        ]
      },
      {
        id: "alone",
        given: "Nobody near the target; then with Advantage because the target is Restrained, and a natural 20.",
        happens:
          "Nothing extra without help. With Advantage it comes, ally or not, and the Critical Hit doubles its dice too.",
        who: { rogue: { ...ROGUE, attacks: 2 }, a: foe() },
        dice: [12, 2, 20, 5, 4, 20],
        play: [
          ["turn", "rogue"],
          ["use", "rogue", "dagger", { on: "a" }],
          ["holds", "unaided", "rolled", "1d4"],
          ["give", "a", "restrained"],
          ["use", "rogue", "dagger", { on: "a" }],
          ["see", "rolled", "1d4 2d4 6d6"]
        ]
      },
      {
        id: "spoiled",
        given: "A sword that is not Finesse; a Poisoned rogue; a Stunned ally.",
        happens: "Nothing extra in any of these.",
        who: { rogue: ROGUE, friend: hero({ at: at(10) }), a: foe() },
        dice: [12, 4, 12, 14, 2, 12, 2],
        play: [
          ["turn", "rogue"],
          ["use", "rogue", "sword", { on: "a" }],
          ["holds", "wrong-weapon", "rolled", "1d8"],
          ["turn", "a"],
          ["give", "rogue", "poisoned"],
          ["turn", "rogue"],
          ["use", "rogue", "dagger", { on: "a" }],
          ["holds", "with-disadvantage", "rolled", "1d8 1d4"],
          ["take", "rogue", "poisoned"],
          ["give", "friend", "stunned"],
          ["turn", "a"],
          ["turn", "rogue"],
          ["use", "rogue", "dagger", { on: "a" }],
          ["holds", "useless-ally", "rolled", "1d8 1d4 1d4"]
        ]
      }
    ]
  },

  regeneration: {
    title: "Troll: Regeneration",
    rule: { book: "MM", page: 310 },
    tests: "something that comes back each turn, is switched off, and changes what dying means",
    never: {
      "after-fire": "It regenerates on the turn after Acid or Fire damage",
      "off-forever": "Fire switches it off for more than one turn",
      "dies-at-zero": "The troll dies the moment it drops to 0 Hit Points",
      "above-maximum": "It goes over its Hit Point maximum"
    },
    doubts: [
      {
        id: "regeneration.at-zero",
        asks: "once",
        says: "In which state a troll at 0 Hit Points is until its turn: the book only says it does not die",
        options: ["Unconscious", "only down"],
        decided: "It is Unconscious",
        by: "table",
        today: "ARC makes it Unconscious"
      }
    ],
    situations: [
      {
        id: "gets-up",
        given: "A troll drops to 0 by a sword.",
        happens: "It does not die. Its turn starts: 15 Hit Points.",
        who: { troll: TROLL, a: hero() },
        dice: [],
        play: [
          ["turn", "a"],
          ["hurt", "troll", 94, "slashing"],
          ["holds", "dies-at-zero", "dead troll", false],
          ["turn", "troll"],
          ["see", "hp troll", 15],
          ["see", "dead troll", false]
        ]
      },
      {
        id: "burnt",
        given: "It drops to 0, and is burnt before its turn.",
        happens: "It starts its turn at 0 and does not regenerate: it dies.",
        who: { troll: TROLL, a: hero() },
        dice: [],
        play: [
          ["turn", "a"],
          ["hurt", "troll", 90, "slashing"],
          ["hurt", "troll", 10, "fire"],
          ["see", "dead troll", false],
          ["turn", "troll"],
          ["see", "dead troll", true]
        ]
      },
      {
        id: "one-turn-only",
        given: "At 60 Hit Points it takes 5 Acid damage. One round later nobody burns it.",
        happens:
          "No Hit Points on its next turn, 15 on the one after, and never above 94. Burnt in its own turn, it is the turn after that one that brings nothing.",
        who: { troll: { ...TROLL, hp: 60, max: 94 }, a: hero() },
        dice: [],
        play: [
          ["turn", "a"],
          ["hurt", "troll", 5, "acid"],
          ["turn", "troll"],
          ["holds", "after-fire", "hp troll", 55],
          ["turn", "a"],
          ["turn", "troll"],
          ["holds", "off-forever", "hp troll", 70],
          ["turn", "a"],
          ["turn", "troll"],
          ["turn", "a"],
          ["turn", "troll"],
          ["holds", "above-maximum", "hp troll", 94],
          ["hurt", "troll", 5, "fire"],
          ["turn", "a"],
          ["turn", "troll"],
          ["see", "hp troll", 89]
        ]
      }
    ]
  },

  "vampire-spawn": {
    title: "Vampire Spawn: Claw and Bite",
    rule: { book: "MM", page: 315 },
    tests: "a target that has to be in a certain state, and healing that follows the damage",
    never: {
      "free-target": "It bites somebody who is not willing, Grappled, Incapacitated or Restrained",
      "heals-piercing": "The Piercing damage heals it or lowers the maximum",
      "third-grip": "It holds more than two creatures with its claws",
      "bites-large": "A Large creature is grappled by a claw"
    },
    doubts: [
      {
        id: "vampire-spawn.resisted",
        asks: "once",
        says: "The text counts the Necrotic damage taken: with Resistance, the halved amount",
        options: ["the amount after Resistance"],
        decided: "The amount after Resistance",
        by: "table",
        today: "ARC uses the damage after Resistance"
      }
    ],
    situations: [
      {
        id: "claw-then-bite",
        given: "A claw holds the target. The bite follows, and the save fails.",
        happens:
          "1d4 + 3 Piercing and 3d6 Necrotic damage. The maximum drops by the Necrotic part, and the vampire regains as much.",
        who: { spawn: SPAWN, a: hero({ at: at(0) }) },
        dice: [10, 5, 10, 5, 4, 2, 10],
        play: [
          ["turn", "spawn"],
          ["refused", "spawn", "vampire-spawn.bite", { on: "a" }, "free-target"],
          ["use", "spawn", "vampire-spawn.multiattack", { on: "a" }],
          ["see", "has a grappled", true],
          ["see", "hp a", 69],
          ["see", "max a", 90],
          ["holds", "heals-piercing", "hp spawn", 60]
        ]
      },
      {
        id: "resisted",
        given: "The target resists Necrotic damage. The bite rolls 11 Necrotic.",
        happens: "It takes 5 of it, loses 5 from the maximum, and the vampire regains 5.",
        who: { spawn: SPAWN, a: hero({ at: at(0), resist: ["necrotic"] }) },
        dice: [10, 5, 10, 5, 4, 2, 11],
        play: [
          ["turn", "spawn"],
          ["use", "spawn", "vampire-spawn.multiattack", { on: "a" }],
          ["see", "max a", 95],
          ["see", "hp spawn", 55]
        ]
      },
      {
        id: "made-the-save",
        given: "The target makes the save. A Large creature is clawed too.",
        happens: "Nothing from the bite. The Large creature is hurt and not held.",
        who: { spawn: SPAWN, a: hero({ at: at(0) }), big: hero({ at: at(10), size: "large" }) },
        dice: [10, 5, 10, 5, 15],
        play: [
          ["turn", "spawn"],
          ["use", "spawn", "vampire-spawn.multiattack", { on: "a", second: "big" }],
          ["see", "hp a", 92],
          ["see", "max a", 100],
          ["see", "hp big", 92],
          ["holds", "bites-large", "has big grappled", false]
        ]
      },
      {
        id: "two-claws",
        given: "It already holds two creatures and claws a third.",
        happens: "The third is hurt and not held. Stunned, it lets go of everybody.",
        who: {
          spawn: { ...SPAWN, attacks: 3 },
          a: hero({ at: at(0) }),
          b: hero({ at: at(10) }),
          c: hero({ at: at(5, 5) })
        },
        dice: [10, 5, 10, 5, 10, 5],
        play: [
          ["turn", "spawn"],
          ["use", "spawn", "vampire-spawn.claw", { on: "a" }],
          ["use", "spawn", "vampire-spawn.claw", { on: "b" }],
          ["use", "spawn", "vampire-spawn.claw", { on: "c" }],
          ["see", "has a grappled", true],
          ["see", "has b grappled", true],
          ["holds", "third-grip", "has c grappled", false],
          ["give", "spawn", "stunned"],
          ["see", "has a grappled", false]
        ]
      }
    ]
  },

  beholder: {
    title: "Beholder: Eye Rays",
    rule: { book: "MM", page: 36 },
    tests: "a random choice among ten effects, each with an end of its own",
    never: {
      "same-ray": "The same ray comes twice in one turn",
      "wrong-immunity": "Sleep Ray works on a Construct or an Undead",
      "sleeps-through": "Sleep goes on after damage",
      "heals-poisoned": "A creature under Enervation Ray regains Hit Points",
      "both-actions": "Under Slowing Ray a creature takes an action and a Bonus Action"
    },
    doubts: [
      {
        id: "beholder.target-first",
        asks: "once",
        says: "Whether the target is chosen before or after the ray is rolled",
        options: ["before", "after"],
        decided: "The ray is rolled first, then its target is chosen",
        by: "table",
        today: "ARC rolls the ray, rolls again for one that was used in this turn, and then asks for the target"
      }
    ],
    situations: [
      {
        id: "three-rays",
        given: "Multiattack: the d10 shows 3, then 3 again, then 5, then 9.",
        happens:
          "The second 3 is rolled again. Fear, Enervation and Disintegration, each with its own save and its own end.",
        who: {
          eye: { hp: 190, ac: 18, team: "b", kind: "aberration", size: "large", at: at(30), has: ["beholder"] },
          a: hero({ has: ["sword", "cure"], slots: { 1: 1 } })
        },
        dice: [3, 5, 14, 3, 5, 5, 13, 9, 17, 36, 4],
        play: [
          ["turn", "eye"],
          ["use", "eye", "beholder.multiattack", { on: "a" }],
          ["holds", "same-ray", "rolled", "1d10 4d6 1d10 1d10 3d8 1d10 8d8"],
          ["see", "hp a", 55],
          ["see", "has a frightened", true],
          ["see", "has a poisoned", true],
          ["turn", "a"],
          ["use", "a", "cure", { on: "a", slot: 1 }],
          ["holds", "heals-poisoned", "hp a", 55],
          ["turn", "eye"],
          ["see", "has a frightened", false],
          ["see", "has a poisoned", false]
        ]
      },
      {
        id: "sleep",
        given: "Sleep Ray on a Humanoid who fails, and on an Undead.",
        happens: "The Humanoid is Unconscious until damage wakes it. The Undead succeeds without rolling.",
        who: {
          eye: { hp: 190, ac: 18, team: "b", kind: "aberration", at: at(30), has: ["beholder"], attacks: 2 },
          a: hero(),
          b: hero({ kind: "undead", at: at(0, 5) })
        },
        dice: [7, 5, 7],
        play: [
          ["turn", "eye"],
          ["use", "eye", "beholder.rays", { on: "a" }],
          ["see", "has a unconscious", true],
          ["hurt", "a", 1, "fire"],
          ["holds", "sleeps-through", "has a unconscious", false],
          ["turn", "a"],
          ["turn", "eye"],
          ["use", "eye", "beholder.rays", { on: "b" }],
          ["holds", "wrong-immunity", "has b unconscious", false]
        ]
      },
      {
        id: "the-others",
        given:
          "Turn after turn: Charm, Paralyzing, Telekinetic and Petrification Ray on one creature, Death Ray on another.",
        happens:
          "Charmed until hurt. Paralyzed until a save at the end of its turn. Moved 30 feet and Restrained until the beholder's next turn. Restrained, then Petrified. Dead at 0 Hit Points.",
        who: {
          eye: { hp: 190, ac: 18, team: "b", kind: "aberration", at: at(30), has: ["beholder"] },
          a: hero({ hp: 200 }),
          b: hero({ hp: 30, at: at(0, 20) })
        },
        dice: [1, 5, 10, 2, 5, 18, 6, 5, 8, 5, 3, 10, 5, 60],
        play: [
          ["turn", "eye"],
          ["use", "eye", "beholder.rays", { on: "a" }],
          ["see", "hp a", 190],
          ["see", "has a charmed", true],
          ["hurt", "a", 1, "fire"],
          ["see", "has a charmed", false],
          ["turn", "a"],
          ["turn", "eye"],
          ["use", "eye", "beholder.rays", { on: "a" }],
          ["see", "has a paralyzed", true],
          ["turn", "a"],
          ["turn", "eye"],
          ["see", "has a paralyzed", false],
          ["use", "eye", "beholder.rays", { on: "a", to: at(30, 20) }],
          ["see", "at a", "30,20"],
          ["see", "has a restrained", true],
          ["turn", "a"],
          ["turn", "eye"],
          ["see", "has a restrained", false],
          ["use", "eye", "beholder.rays", { on: "a" }],
          ["see", "has a restrained", true],
          ["turn", "a"],
          ["turn", "eye"],
          ["see", "has a petrified", true],
          ["use", "eye", "beholder.rays", { on: "b" }],
          ["see", "dead b", true]
        ]
      },
      {
        id: "slowed",
        given: "Slowing Ray lands. On its turn the target attacks and wants a Bonus Action too.",
        happens: "Half Speed, no Reactions, and an action or a Bonus Action. All of it ends with that turn.",
        who: {
          eye: { hp: 190, ac: 18, team: "b", kind: "aberration", at: at(5), has: ["beholder"] },
          a: hero({ has: ["sword", "quick"] })
        },
        dice: [4, 5, 18, 3],
        play: [
          ["turn", "eye"],
          ["use", "eye", "beholder.rays", { on: "a" }],
          ["turn", "a"],
          ["see", "speed a", 15],
          ["see", "may a reaction", false],
          ["use", "a", "sword", { on: "eye" }],
          ["refused", "a", "quick", {}, "both-actions"],
          ["turn", "eye"],
          ["see", "speed a", 30],
          ["see", "may a reaction", true]
        ]
      }
    ]
  },

  "hunters-mark": {
    title: "Hunter's Mark",
    rule: { book: "PHB", page: 287 },
    tests: "a mark that follows its caster's attacks and moves on",
    never: {
      "others-attacks": "Somebody else's hits get the extra damage",
      "moves-early": "The mark moves while its target is still up",
      "new-slot": "Moving the mark costs a spell slot",
      "after-concentration": "It goes on after Concentration ends"
    },
    doubts: [
      {
        id: "hunters-mark.later",
        asks: "once",
        says: "Whether the mark can also move on a later turn, not only at once.",
        options: ["any later turn", "only the same turn"],
        decided: "It may move on any later turn",
        by: "table",
        today: "dnd5e's own Move Mark does it, on any turn"
      }
    ],
    situations: [
      {
        id: "marked",
        given: "A ranger marks A and hits it, the second time with a natural 20. A friend hits A as well.",
        happens: "+1d6 Force damage for each of the ranger's hits, 2d6 for the Critical Hit, nothing for the friend's.",
        who: { ranger: { ...RANGER }, friend: hero({ at: at(10), has: ["sword"] }), a: foe() },
        dice: [12, 4, 5, 20, 9, 7, 12, 4],
        play: [
          ["turn", "ranger"],
          ["use", "ranger", "hunters-mark", { on: "a", slot: 1 }],
          ["see", "spent ranger bonus", true],
          ["use", "ranger", "sword", { on: "a" }],
          ["see", "hp a", 88],
          ["use", "ranger", "sword", { on: "a" }],
          ["see", "hp a", 69],
          ["turn", "friend"],
          ["use", "friend", "sword", { on: "a" }],
          ["holds", "others-attacks", "hp a", 62]
        ]
      },
      {
        id: "moves-on",
        given: "A drops to 0 Hit Points. On the next turn the ranger moves the mark to B.",
        happens: "A Bonus Action and no slot. Not before A has dropped.",
        who: { ranger: { ...RANGER }, a: foe({ hp: 10 }), b: foe({ at: at(0, 5) }) },
        dice: [12, 4, 6],
        play: [
          ["turn", "ranger"],
          ["use", "ranger", "hunters-mark", { on: "a", slot: 1 }],
          ["turn", "a"],
          ["turn", "ranger"],
          ["refused", "ranger", "hunters-mark.move", { on: "b" }, "moves-early"],
          ["hurt", "a", 10, "fire"],
          ["use", "ranger", "hunters-mark.move", { on: "b" }],
          ["see", "bears b quarry", true],
          ["holds", "new-slot", "slots ranger 1", 1],
          ["use", "ranger", "sword", { on: "b" }],
          ["see", "hp b", 87]
        ]
      },
      {
        id: "how-long",
        given: "Cast with a level 1 slot, and with a level 3 slot; then Concentration is broken.",
        happens: "One hour; eight hours. Without Concentration the mark is gone.",
        who: { ranger: { ...RANGER }, a: foe() },
        dice: [2],
        play: [
          ["turn", "ranger"],
          ["use", "ranger", "hunters-mark", { on: "a", slot: 1 }],
          ["wait", 3600],
          ["see", "bears a quarry", false],
          ["turn", "a"],
          ["turn", "ranger"],
          ["use", "ranger", "hunters-mark", { on: "a", slot: 3 }],
          ["wait", 7 * 3600],
          ["see", "bears a quarry", true],
          ["hurt", "ranger", 10, "fire"],
          ["holds", "after-concentration", "bears a quarry", false]
        ]
      }
    ]
  },

  "cloak-of-displacement": {
    title: "Cloak of Displacement",
    rule: { book: "DMG", page: 244 },
    tests: "a magic item that is always on, until something switches it off",
    never: {
      "after-damage": "It still works after its wearer took damage",
      "stays-off": "It stays off after the wearer's next turn starts",
      "held-still": "It works while the wearer's Speed is 0",
      unattuned: "It works without attunement"
    },
    doubts: [],
    situations: [
      {
        id: "off-and-on",
        given: "An enemy attacks twice, and hits the second time. Then a round goes by.",
        happens: "Disadvantage until damage lands, then none. From the start of the wearer's next turn it works again.",
        who: {
          a: foe({ attacks: 3, has: ["sword"] }),
          hero: hero({ ac: 12, attuned: ["cloak-of-displacement"], has: ["cloak-of-displacement"] })
        },
        dice: [15, 2, 15, 12, 4, 10, 4, 15, 2],
        play: [
          ["turn", "a"],
          ["use", "a", "sword", { on: "hero" }],
          ["see", "hp hero", 100],
          ["use", "a", "sword", { on: "hero" }],
          ["see", "hp hero", 93],
          ["use", "a", "sword", { on: "hero" }],
          ["holds", "after-damage", "hp hero", 86],
          ["turn", "hero"],
          ["turn", "a"],
          ["use", "a", "sword", { on: "hero" }],
          ["holds", "stays-off", "hp hero", 86]
        ]
      },
      {
        id: "held",
        given: "The wearer is Grappled: Speed 0. And somebody wears one without being attuned to it.",
        happens: "No Disadvantage in either case.",
        who: {
          a: foe({ attacks: 2, has: ["sword"] }),
          hero: hero({ ac: 12, attuned: ["cloak-of-displacement"], has: ["cloak-of-displacement"] }),
          other: hero({ at: at(10), ac: 12, has: ["cloak-of-displacement"] })
        },
        dice: [12, 4, 12, 4],
        play: [
          ["turn", "a"],
          ["give", "hero", "grappled"],
          ["use", "a", "sword", { on: "hero" }],
          ["holds", "held-still", "hp hero", 93],
          ["use", "a", "sword", { on: "other" }],
          ["holds", "unattuned", "hp other", 93]
        ]
      }
    ]
  }
};
