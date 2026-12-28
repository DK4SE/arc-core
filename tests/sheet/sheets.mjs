/**
 * The rule sheets of the 21 cases, written by hand after the expected results. docs/developers/rule-sheet.md explains
 * the format. `text` accounts for the official wording: one entry for each piece of it, in order, and one line for each
 * thing that piece says.
 *
 *   is(says, …at)   understood: these parts of the sheet carry it out
 *   story(says)     nothing for a rule to do
 *   table(says)     for the people at the table, by hand
 *   lost(says)      not understood. A sheet with one of these is not complete
 */
const is = (says, ...at) => ({ state: "understood", says, at });
const story = says => ({ state: "story", says });
const table = (says, ...at) => ({ state: "table", says, ...(at.length ? { at } : {}) });

const half = damage => [{ damage: { ...damage, half: true } }];
/** Damage on a failure, half on a success: the shape of a third of all saves. */
const forHalf = (ability, dc, damage, more = []) => ({
  save: { ability, dc },
  onFail: [{ damage }, ...more],
  onSuccess: half(damage)
});
const untilEndOfNext = { turn: "end", next: true };
const smaller = { sizeAtMost: "medium" };

export const SHEETS = {
  "quivering-palm": {
    rule: 1,
    from: ["PHB", 107],
    rules: [
      { when: "hit", if: { weapon: "unarmed" }, ask: "quivering-palm", pay: { focus: 4 }, do: [{ give: "vibrations" }] }
    ],
    uses: {
      end: {
        cost: ["action", "attack"],
        needs: { bears: "vibrations", samePlane: true },
        steps: [forHalf("con", "dc", { dice: "10d12", type: "force" }), { end: "vibrations" }]
      },
      release: { cost: "free", needs: { bears: "vibrations" }, steps: [{ end: "vibrations" }] }
    },
    states: { vibrations: { lasts: { seconds: "level*86400" }, unique: { ruling: "quivering-palm.second" } } },
    text: [
      [story("what the feature is about")],
      [
        is("it comes with a hit of an Unarmed Strike", "rules.0.if"),
        is("the monk may choose it", "rules.0.ask"),
        is("it costs 4 Focus Points", "rules.0.pay"),
        is("the vibrations begin", "rules.0.do.0"),
        is("they last as many days as the monk has levels", "states.vibrations.lasts")
      ],
      [is("they do nothing until ended by an action", "uses.end.cost")],
      [is("or by giving up one attack of the Attack action", "uses.end.cost")],
      [is("both on the same plane", "uses.end.needs")],
      [
        is("Constitution save, 10d12 Force damage or half", "uses.end.steps.0"),
        is("then they are over", "uses.end.steps.1")
      ],
      [is("one creature at a time; what a second hit does is a ruling", "states.vibrations.unique")],
      [is("they can be ended without harm, for free", "uses.release")]
    ]
  },

  counterspell: {
    rule: 1,
    from: ["PHB", 258],
    uses: {
      use: {
        cost: "reaction",
        slot: 3,
        range: 60,
        spell: { components: ["S"] },
        trigger: [{ when: "casting", who: "any", if: { components: true, enemy: true }, ask: "counterspell" }],
        steps: [{ save: { ability: "con", dc: "dc" }, onFail: [{ cancel: true }] }]
      }
    },
    text: [
      [
        is("a creature within 60 feet is casting", "uses.use.trigger.0", "uses.use.range"),
        table("the caster has to be seen: sight belongs to the map"),
        is("a spell with components", "uses.use.trigger.0.if")
      ],
      [story("what the spell tries")],
      [is("the caster makes a Constitution save", "uses.use.steps.0.save")],
      [
        is("on a failure the spell does nothing", "uses.use.steps.0.onFail"),
        is("what was spent to cast it stays spent", "uses.use.steps.0.onFail.0.cancel")
      ],
      [is("a spell slot is not: `cancel` gives it back", "uses.use.steps.0.onFail.0.cancel")]
    ]
  },

  shield: {
    rule: 1,
    from: ["PHB", 316],
    uses: {
      use: {
        cost: "reaction",
        slot: 1,
        spell: { components: ["V", "S"] },
        trigger: [
          { when: "hitBy", ask: "shield", on: "self" },
          { when: "targeted", if: { by: "magic-missile" }, ask: "shield", on: "self" }
        ],
        steps: [{ give: "barrier", who: "self" }]
      }
    },
    states: { barrier: { lasts: { turn: "start" }, gives: { ac: 5, ignore: ["magic-missile"] } } },
    text: [
      [is("hit by an attack", "uses.use.trigger.0"), is("or targeted by Magic Missile", "uses.use.trigger.1")],
      [story("what it looks like")],
      [
        is("until the start of the next turn", "states.barrier.lasts"),
        is(
          "+5 AC, also against this attack: a hit is judged again after its reactions",
          "uses.use.steps.0",
          "states.barrier.gives.ac"
        ),
        is("no damage from Magic Missile", "states.barrier.gives.ignore")
      ]
    ]
  },

  "giant-toad": {
    rule: 1,
    from: ["MM", 360],
    uses: {
      bite: {
        cost: "action",
        range: 5,
        needs: { bearersBelow: ["swallowed", 1] },
        steps: [
          {
            attack: { bonus: 4, reach: 5, weapon: ["melee"] },
            damage: [
              { dice: "1d6+2", type: "piercing" },
              { dice: "2d4", type: "poison" }
            ],
            onHit: [{ give: "held", if: smaller }]
          }
        ]
      },
      swallow: {
        cost: "action",
        needs: { bears: "held", ...smaller, bearersBelow: ["swallowed", 1] },
        steps: [{ end: "held" }, { give: "swallowed" }]
      },
      leave: {
        cost: "move",
        feet: 5,
        by: "the swallowed creature",
        needs: { selfBears: "remains" },
        steps: [
          { end: "remains", who: "self" },
          { give: "core.prone", who: "self" }
        ]
      }
    },
    states: {
      held: {
        gives: { conditions: ["grappled"] },
        escape: 12,
        rules: [{ when: ["incapacitated", "died"], who: "source", do: [{ end: "this" }] }]
      },
      swallowed: {
        gives: { conditions: ["blinded", "restrained", "cover-total"] },
        rules: [
          { when: "turnEnd", who: "source", do: [{ damage: { dice: "3d6", type: "acid", who: "self" } }] },
          { when: "died", who: "source", do: [{ give: "remains", who: "self" }, { end: "this" }] }
        ]
      },
      remains: { gives: { conditions: ["blinded", "cover-total"] } }
    },
    text: [
      [is("+4 to hit, reach 5", "uses.bite.steps.0.attack", "uses.bite.range", "uses.bite.cost")],
      [is("two kinds of damage in one blow", "uses.bite.steps.0.damage")],
      [
        is("only a Medium or smaller creature is held", "uses.bite.steps.0.onHit.0"),
        is("Grappled, escape DC 12", "states.held.gives", "states.held.escape"),
        is("a grapple ends with its grappler, as every grapple does", "states.held.rules.0")
      ],
      [is("it swallows one it holds, Medium or smaller", "uses.swallow.needs", "uses.swallow.cost")],
      [
        is("no longer Grappled", "uses.swallow.steps.0"),
        is("Blinded, Restrained, Total Cover", "uses.swallow.steps.1", "states.swallowed.gives")
      ],
      [is("3d6 Acid damage at the end of the toad's turns", "states.swallowed.rules.0")],
      [is("one at a time", "uses.swallow.needs"), is("no Bite meanwhile", "uses.bite.needs")],
      [
        is("a dead toad: no longer Restrained", "states.swallowed.rules.1", "states.remains.gives"),
        is("5 feet of movement to leave", "uses.leave.cost", "uses.leave.feet", "uses.leave.needs", "uses.leave.by"),
        is("and Prone", "uses.leave.steps.0", "uses.leave.steps.1")
      ]
    ]
  },

  "petrifying-gaze": {
    rule: 1,
    from: ["MM", 205],
    uses: {
      use: {
        cost: "bonus",
        recharge: 5,
        steps: [
          {
            save: { ability: "con", dc: 13, who: "self" },
            if: { scene: "petrifying-gaze.reflection" },
            onFail: [{ give: "stiffening" }]
          },
          {
            each: { shape: "cone", feet: 30 },
            do: [{ save: { ability: "con", dc: 13 }, onFail: [{ give: "stiffening" }] }]
          }
        ]
      }
    },
    states: {
      stiffening: {
        gives: { conditions: ["restrained"] },
        rules: [
          {
            when: "turnEnd",
            after: "next",
            do: [
              {
                save: { ability: "con", dc: 13, who: "self" },
                onFail: [{ end: "this" }, { give: "stone" }],
                onSuccess: [{ end: "this" }]
              }
            ]
          }
        ]
      },
      stone: { gives: { conditions: ["petrified"] } }
    },
    text: [
      [
        is(
          "Constitution save, 30-foot Cone; Bonus Action, Recharge 5-6",
          "uses.use.steps.1",
          "uses.use.cost",
          "uses.use.recharge"
        )
      ],
      [is("the medusa too, if the GM says it sees itself", "uses.use.steps.0")],
      [
        is("Restrained", "uses.use.steps.1.do.0.onFail", "states.stiffening.gives"),
        is("again at the end of its next turn, while that lasts", "states.stiffening.rules.0"),
        is("free on a success", "states.stiffening.rules.0.do.0.onSuccess")
      ],
      [is("Petrified in its place", "states.stiffening.rules.0.do.0.onFail", "states.stone")]
    ]
  },

  "spirit-guardians": {
    rule: 1,
    from: ["PHB", 319],
    uses: {
      use: {
        cost: "action",
        slot: 3,
        spell: { components: ["V", "S", "M"] },
        steps: [{ give: "guardians", who: "self" }]
      }
    },
    states: {
      guardians: {
        lasts: { concentration: true, seconds: 600 },
        area: { radius: 15, who: "others" },
        gives: { halfSpeed: true },
        rules: [
          {
            when: ["turnEnd", "areaEntered", "areaArrives"],
            who: "inside",
            limit: "target",
            do: [forHalf("wis", "dc", { dice: "(slot)d8", type: { pick: ["radiant", "necrotic"] } })]
          }
        ]
      }
    },
    text: [
      [is("15 feet around the caster, while it lasts", "uses.use", "states.guardians.area", "states.guardians.lasts")],
      [story("what they look like")],
      [story("what they look like")],
      [is("the caster spares whom they like: `spare` is asked when it is cast", "states.guardians.area")],
      [
        is("half Speed inside", "states.guardians.gives"),
        is(
          "a Wisdom save when the area comes, on entering, or at the end of a turn",
          "states.guardians.rules.0.when",
          "states.guardians.rules.0.do.0.save"
        )
      ],
      [is("3d8 damage; the caster's alignment picks Radiant or Necrotic", "states.guardians.rules.0.do.0.onFail")],
      [is("half", "states.guardians.rules.0.do.0.onSuccess")],
      [is("once per turn for each creature", "states.guardians.rules.0.limit", "states.guardians.rules.0.who")],
      [
        is(
          "+1d8 for each slot level above 3: as many dice as the slot has levels",
          "states.guardians.rules.0.do.0.onFail.0.damage.dice"
        )
      ]
    ]
  },

  "summon-beast": {
    rule: 1,
    from: ["PHB", 322],
    uses: {
      use: {
        cost: "action",
        slot: 2,
        spell: { components: ["V", "S", "M"] },
        needs: { free: true, spotWithin: 90 },
        steps: [
          {
            summon: {
              id: "spirit",
              sheet: "bestial-spirit",
              stats: {
                ac: "11+slot",
                hp: "30+5*(slot-2)",
                kind: "beast",
                size: "small",
                abilities: { str: 4, con: 3 }
              },
              picks: { land: { climb: 30 }, water: { swim: 30 }, air: { hp: "20+5*(slot-2)", fly: 60 } }
            }
          }
        ]
      }
    },
    /** The stat block that comes with the spell is a sheet of its own. */
    parts: ["bestial-spirit"],
    text: [
      [is("a creature comes", "uses.use.steps.0", "uses.use.cost", "uses.use.slot", "uses.use.spell")],
      [
        is("in a free space within 90 feet", "uses.use.needs"),
        table("one the caster can see: sight belongs to the map"),
        is("with its own stat block", "uses.use.steps.0.summon.sheet", "uses.use.steps.0.summon.stats")
      ],
      [is("Air, Land or Water", "uses.use.steps.0.summon.picks")],
      [story("what it looks like"), is("some numbers follow the choice", "uses.use.steps.0.summon.picks")],
      [
        is("gone at 0 Hit Points", "bestial-spirit:rules.0"),
        is("or with the spell: `summon` ties it to the caster's Concentration", "uses.use.steps.0.summon")
      ],
      [is("on the caster's side: `summon` gives it the same team", "uses.use.steps.0.summon")],
      [is("right after the caster: `summon` puts it there in the order", "uses.use.steps.0.summon")],
      [is("commands cost nothing", "bestial-spirit:rules.1.if")],
      [is("without one it Dodges", "bestial-spirit:rules.1.do"), table("and moves out of danger")],
      [is("the slot's level counts", "uses.use.steps.0.summon.stats", "bestial-spirit:uses.multiattack")],
      [is("no Opportunity Attacks against it when it flies", "bestial-spirit:states.flyby")],
      [is("Pack Tactics on Land and in Water", "bestial-spirit:states.pack-tactics")],
      [table("where it can breathe")],
      [is("half the spell's level in attacks", "bestial-spirit:uses.multiattack.steps.0")],
      [
        is(
          "the caster's spell attack modifier",
          "bestial-spirit:uses.rend.steps.0.attack",
          "bestial-spirit:uses.rend.cost"
        )
      ],
      [is("1d8 + 4 + the spell's level", "bestial-spirit:uses.rend.steps.0.damage")]
    ]
  },
  "bestial-spirit": {
    rule: 1,
    from: ["PHB", 323],
    partOf: "summon-beast",
    uses: {
      multiattack: { cost: "action", steps: [{ uses: [{ use: "bestial-spirit.rend", times: "level/2" }] }] },
      rend: {
        cost: "attack",
        steps: [
          {
            attack: { bonus: "spellAttack", reach: 5, weapon: ["melee"] },
            damage: [{ dice: "1d8+4+level", type: "piercing" }]
          }
        ]
      }
    },
    rules: [
      { when: "zero", do: [{ vanish: true }] },
      { when: "turnEnd", if: { not: { commanded: true } }, do: [{ give: "core.dodging", who: "self" }] }
    ],
    states: {
      flyby: { always: true, offIf: { not: { selfForm: "air" } }, gives: { slips: "fly" } },
      "pack-tactics": {
        always: true,
        offIf: { not: { selfForm: ["land", "water"] } },
        gives: { attackAdvantage: { helped: 5 } }
      }
    }
  },

  "aura-of-protection": {
    rule: 1,
    from: ["PHB", 111],
    states: {
      aura: {
        always: true,
        area: { radius: 10, who: "allies", self: true },
        offIf: { selfHas: "incapacitated" },
        gives: { save: "max(1,cha)" }
      }
    },
    text: [
      [is("10 feet around the paladin", "states.aura.area", "states.aura.always")],
      [is("off while Incapacitated", "states.aura.offIf")],
      [is("the paladin and allies add the Charisma modifier, at least +1", "states.aura.gives")],
      [is("the same aura counts once: true of every state, and the better one is taken", "states.aura")]
    ]
  },

  werewolf: {
    rule: 1,
    from: ["MM", 327],
    uses: {
      shape: { cost: "bonus", steps: [{ form: { hybrid: "large", wolf: "medium", human: "medium" } }] },
      bite: {
        cost: "action",
        range: 5,
        needs: { selfForm: ["wolf", "hybrid"] },
        steps: [
          {
            attack: { bonus: 5, reach: 5, weapon: ["melee"] },
            damage: [{ dice: "2d8+3", type: "piercing" }],
            onHit: [
              {
                save: { ability: "con", dc: 12 },
                if: { kind: "humanoid", not: { bears: "immune" } },
                onFail: [{ give: "curse" }],
                onSuccess: [{ give: "immune" }]
              }
            ]
          }
        ]
      }
    },
    states: {
      curse: { rules: [{ when: "zero", do: [{ become: { kind: "werewolf" } }, { setHp: 10 }, { end: "this" }] }] },
      immune: { lasts: { seconds: 86400 } }
    },
    text: [
      [is("three shapes, and their sizes", "uses.shape")],
      [is("only the size changes: `form` touches nothing else", "uses.shape.steps.0")],
      [story("what it wears stays as it is")],
      [
        is(
          "+5 to hit, reach 5; not in human form",
          "uses.bite.steps.0.attack",
          "uses.bite.needs",
          "uses.bite.cost",
          "uses.bite.range"
        )
      ],
      [is("2d8 + 3 Piercing damage", "uses.bite.steps.0.damage")],
      [
        is(
          "then a Humanoid makes a Constitution save, DC 12",
          "uses.bite.steps.0.onHit.0.save",
          "uses.bite.steps.0.onHit.0.if"
        )
      ],
      [is("cursed", "uses.bite.steps.0.onHit.0.onFail")],
      [
        is("at 0 Hit Points it becomes a werewolf with 10", "states.curse.rules.0"),
        table("the GM plays it from now on")
      ],
      [is("immune for 24 hours", "uses.bite.steps.0.onHit.0.onSuccess", "states.immune")]
    ]
  },

  "legendary-dragon": {
    rule: 1,
    from: ["MM", 255],
    points: { resistance: "3 a day, 4 in its lair", legendary: "3, 4 in its lair; back at the start of its turn" },
    rules: [{ when: "saveFailed", ask: "resistance", pay: { resistance: 1 }, do: [{ succeed: true }] }],
    uses: {
      "commanding-presence": {
        cost: "free",
        pay: { legendary: 1 },
        once: true,
        together: true,
        needs: { ownTurn: false },
        steps: [{ uses: [{ use: "command" }] }]
      },
      "fiery-rays": {
        cost: "free",
        pay: { legendary: 1 },
        once: true,
        together: true,
        needs: { ownTurn: false },
        steps: [{ uses: [{ use: "scorching-ray" }] }]
      },
      pounce: {
        cost: "free",
        pay: { legendary: 1 },
        needs: { ownTurn: false },
        steps: [{ walk: "half" }, { uses: [{ use: "legendary-dragon.rend" }] }]
      },
      multiattack: {
        cost: "action",
        swap: 1,
        steps: [
          {
            uses: [
              { use: "legendary-dragon.rend", times: 3, swapped: false },
              { use: "scorching-ray", swapped: true }
            ]
          }
        ]
      },
      rend: {
        cost: "attack",
        range: 10,
        steps: [
          {
            attack: { bonus: 14, reach: 10, weapon: ["melee"] },
            damage: [
              { dice: "1d10+8", type: "slashing" },
              { dice: "2d4", type: "fire" }
            ]
          }
        ]
      }
    },
    text: [
      [is("a failed save can become a success, 3 times a day", "rules.0", "points.resistance")],
      [is("Command, as a Legendary Action", "uses.commanding-presence", "points.legendary")],
      [is("not again before its next turn", "uses.commanding-presence.once")],
      [is("Scorching Ray, as a Legendary Action", "uses.fiery-rays")],
      [is("not again before its next turn", "uses.fiery-rays.once")],
      [is("half its Speed, then one Rend", "uses.pounce")],
      [is("three Rend attacks", "uses.multiattack.steps.0.uses.0", "uses.multiattack.cost")],
      [is("one of them for Scorching Ray", "uses.multiattack.swap", "uses.multiattack.steps.0.uses.1")],
      [is("+14 to hit, reach 10", "uses.rend.steps.0.attack", "uses.rend.range", "uses.rend.cost")],
      [is("Slashing and Fire damage", "uses.rend.steps.0.damage")]
    ]
  },

  "undead-fortitude": {
    rule: 1,
    from: ["MM", 346],
    rules: [
      {
        when: "zero",
        if: { not: { any: [{ damage: "radiant" }, { critical: true }] } },
        do: [{ save: { ability: "con", dc: "5+taken", who: "self" }, onSuccess: [{ setHp: 1 }] }]
      }
    ],
    text: [
      [
        is("when damage brings it to 0", "rules.0.when"),
        is("a Constitution save, DC 5 + the damage", "rules.0.do.0.save"),
        is("not against Radiant damage or a Critical Hit", "rules.0.if")
      ],
      [is("1 Hit Point instead", "rules.0.do.0.onSuccess")]
    ]
  },

  "hold-person": {
    rule: 1,
    from: ["PHB", 286],
    uses: {
      use: {
        cost: "action",
        slot: 2,
        range: 60,
        targets: "slot-1",
        needs: { kind: "humanoid" },
        spell: { components: ["V", "S", "M"] },
        steps: [{ save: { ability: "wis", dc: "dc" }, onFail: [{ give: "held" }] }]
      }
    },
    states: {
      held: {
        lasts: { concentration: true, seconds: 60 },
        gives: { conditions: ["paralyzed"] },
        rules: [
          { when: "turnEnd", do: [{ save: { ability: "wis", dc: "dc", who: "self" }, onSuccess: [{ end: "this" }] }] }
        ]
      }
    },
    text: [
      [
        is(
          "a Humanoid within 60 feet",
          "uses.use.needs",
          "uses.use.range",
          "uses.use.cost",
          "uses.use.slot",
          "uses.use.spell"
        ),
        table("that the caster can see")
      ],
      [
        is(
          "Wisdom save, or Paralyzed while the spell lasts",
          "uses.use.steps.0",
          "states.held.gives",
          "states.held.lasts"
        )
      ],
      [is("a new save at the end of each of its turns", "states.held.rules.0")],
      [is("one more for each slot level above 2", "uses.use.targets")]
    ]
  },

  thunderwave: {
    rule: 1,
    from: ["PHB", 334],
    uses: {
      use: {
        cost: "action",
        slot: 1,
        spell: { components: ["V", "S"] },
        steps: [
          {
            each: { shape: "cube", feet: 15 },
            do: [forHalf("con", "dc", { dice: "(slot+1)d8", type: "thunder", shared: true }, [{ push: 10 }])]
          }
        ]
      }
    },
    text: [
      [story("what it looks like")],
      [
        is(
          "everybody in a 15-foot Cube makes a Constitution save",
          "uses.use.steps.0.each",
          "uses.use.steps.0.do.0.save",
          "uses.use.cost",
          "uses.use.slot",
          "uses.use.spell"
        )
      ],
      [
        is("2d8 Thunder damage, one roll for all", "uses.use.steps.0.do.0.onFail.0"),
        is("pushed 10 feet", "uses.use.steps.0.do.0.onFail.1")
      ],
      [is("half, and nothing else", "uses.use.steps.0.do.0.onSuccess")],
      [table("loose objects fly, and it can be heard from 300 feet away")],
      [is("+1d8 for each slot level above 1", "uses.use.steps.0.do.0.onFail.0.damage.dice")]
    ]
  },

  "divine-smite": {
    rule: 1,
    from: ["PHB", 265],
    uses: {
      use: {
        cost: "bonus",
        slot: 1,
        spell: { components: ["V"] },
        trigger: [{ when: "hit", if: { weapon: ["melee", "unarmed"] }, ask: "divine-smite" }],
        steps: [
          {
            damage: {
              dice: "(1+slot+more)d8",
              type: "radiant",
              withAttack: true,
              more: { dice: 1, if: { kind: ["fiend", "undead"] } }
            }
          }
        ]
      }
    },
    text: [
      [
        is(
          "right after a hit with a Melee weapon or an Unarmed Strike",
          "uses.use.trigger.0",
          "uses.use.cost",
          "uses.use.slot",
          "uses.use.spell"
        )
      ],
      [
        is(
          "2d8 Radiant damage, part of the attack",
          "uses.use.steps.0.damage.dice",
          "uses.use.steps.0.damage.withAttack",
          "uses.use.steps.0.damage.type"
        )
      ],
      [is("+1d8 against a Fiend or an Undead", "uses.use.steps.0.damage.more")],
      [is("+1d8 for each slot level above 1", "uses.use.steps.0.damage.dice")]
    ]
  },

  rage: {
    rule: 1,
    from: ["PHB", 51],
    points: { rage: "as the class table says; one back on a Short Rest, all on a Long Rest" },
    uses: {
      use: {
        cost: "bonus",
        pay: { rage: 1 },
        needs: { not: { selfArmor: "heavy" } },
        steps: [{ give: "raging", who: "self" }]
      },
      extend: { cost: "bonus", needs: { selfBears: "raging" }, steps: [{ extend: "raging" }] }
    },
    states: {
      raging: {
        lasts: { ...untilEndOfNext, seconds: 600 },
        gives: {
          resist: ["bludgeoning", "piercing", "slashing"],
          saveAdvantage: ["str"],
          checkAdvantage: ["str"],
          deny: ["spells", "concentration"]
        },
        rules: [
          { when: "hit", if: { ability: "str" }, do: [{ damage: { dice: "rage", type: "weapon", withAttack: true } }] },
          {
            when: ["attacked", "forcesSave"],
            if: { enemy: true, any: [{ ownTurn: true }, { ruling: ["rage.forced-save", "any-turn"] }] },
            after: "next",
            do: [{ extend: "raging" }]
          },
          { when: "incapacitated", do: [{ end: "this" }] },
          { when: "armorDonned", if: { selfArmor: "heavy" }, do: [{ end: "this" }] }
        ]
      }
    },
    text: [
      [story("what the feature is about")],
      [is("a Bonus Action, not in Heavy armor", "uses.use.cost", "uses.use.needs", "uses.use.steps.0")],
      [is("a number of uses", "uses.use.pay", "points.rage")],
      [is("that come back with rests", "points.rage")],
      [story("a heading")],
      [is("Resistance to three kinds of damage", "states.raging.gives.resist")],
      [is("more damage with Strength attacks", "states.raging.rules.0")],
      [
        is(
          "Advantage on Strength checks and saves",
          "states.raging.gives.saveAdvantage",
          "states.raging.gives.checkAdvantage"
        )
      ],
      [is("no Concentration and no spells", "states.raging.gives.deny")],
      [
        is("until the end of the next turn", "states.raging.lasts"),
        is("over with Heavy armor", "states.raging.rules.3"),
        is("or when Incapacitated", "states.raging.rules.2")
      ],
      [is("on a later turn it can be kept going", "states.raging.rules.1.after")],
      [is("by attacking an enemy", "states.raging.rules.1")],
      [is("by forcing an enemy to save", "states.raging.rules.1.when")],
      [is("by a Bonus Action", "uses.extend")],
      [is("each time to the end of the next turn", "states.raging.rules.1.do", "uses.extend.steps")],
      [is("10 minutes at most", "states.raging.lasts.seconds")]
    ]
  },

  "sneak-attack": {
    rule: 1,
    from: ["PHB", 129],
    rules: [
      {
        when: "hit",
        limit: "turn",
        if: {
          weapon: ["finesse", "ranged"],
          any: [{ rolledWith: "advantage" }, { helped: 5, not: { rolledWith: "disadvantage" } }]
        },
        do: [{ damage: { dice: "(sneak)d6", type: "weapon", withAttack: true } }]
      }
    ],
    text: [
      [story("what the feature is about")],
      [
        is("once per turn, on a hit", "rules.0.limit", "rules.0.when"),
        is("with a Finesse or Ranged weapon", "rules.0.if.weapon"),
        is("with Advantage", "rules.0.if.any.0")
      ],
      [is("the weapon's own kind of damage", "rules.0.do.0.damage.type")],
      [is("or with an able ally within 5 feet of the target and no Disadvantage", "rules.0.if.any.1")],
      [is("as many dice as the class table says", "rules.0.do.0.damage.dice")]
    ]
  },

  regeneration: {
    rule: 1,
    from: ["MM", 310],
    lingers: true,
    rules: [
      { when: "turnStart", if: { not: { selfBears: "stopped" } }, do: [{ heal: 15, who: "self" }] },
      { when: "hurt", if: { damage: ["acid", "fire"] }, do: [{ give: "stopped", who: "self" }] },
      { when: "turnStart", if: { selfAtZero: true, selfBears: "stopped" }, do: [{ die: true }] }
    ],
    states: { stopped: { lasts: untilEndOfNext } },
    text: [
      [is("15 Hit Points at the start of its turn", "rules.0")],
      [is("not on the turn after Acid or Fire damage", "rules.1", "states.stopped", "rules.0.if")],
      [
        is("0 Hit Points alone do not kill it", "lingers"),
        is("a turn that starts there without Regeneration does", "rules.2")
      ]
    ]
  },

  "vampire-spawn": {
    rule: 1,
    from: ["MM", 315],
    uses: {
      multiattack: {
        cost: "action",
        together: true,
        steps: [{ uses: [{ use: "vampire-spawn.claw", times: 2 }, { use: "vampire-spawn.bite" }] }]
      },
      claw: {
        cost: "attack",
        range: 5,
        steps: [
          {
            attack: { bonus: 6, reach: 5, weapon: ["melee"] },
            damage: [{ dice: "2d4+3", type: "slashing" }],
            onHit: [{ give: "grip", if: { ...smaller, bearersBelow: ["grip", 2], not: { bears: "grip" } } }]
          }
        ]
      },
      bite: {
        cost: "action",
        range: 5,
        needs: { any: [{ has: ["grappled", "incapacitated", "restrained"] }, { scene: "vampire-spawn.willing" }] },
        steps: [
          {
            save: { ability: "con", dc: 14 },
            onFail: [
              {
                blow: [
                  { dice: "1d4+3", type: "piercing" },
                  { dice: "3d6", type: "necrotic" }
                ],
                counts: "necrotic",
                then: [{ lowerMaximum: "amount" }, { heal: "amount", who: "self" }]
              }
            ]
          }
        ]
      }
    },
    states: {
      grip: {
        gives: { conditions: ["grappled"] },
        escape: 13,
        rules: [{ when: ["incapacitated", "died"], who: "source", do: [{ end: "this" }] }]
      }
    },
    text: [
      [is("two claws, then the bite", "uses.multiattack")],
      [is("+6 to hit, reach 5", "uses.claw.steps.0.attack", "uses.claw.range", "uses.claw.cost")],
      [is("2d4 + 3 Slashing damage", "uses.claw.steps.0.damage")],
      [
        is(
          "Medium or smaller: Grappled, escape DC 13",
          "uses.claw.steps.0.onHit.0",
          "states.grip.gives",
          "states.grip.escape"
        ),
        is("one creature for each of two claws", "uses.claw.steps.0.onHit.0.if"),
        is("a grapple ends with its grappler", "states.grip.rules.0")
      ],
      [
        is("Constitution save, DC 14, within 5 feet", "uses.bite.steps.0.save", "uses.bite.range", "uses.bite.cost"),
        is("only who is held or helpless, or willing", "uses.bite.needs")
      ],
      [is("Piercing and Necrotic damage", "uses.bite.steps.0.onFail.0.blow")],
      [
        is(
          "the Necrotic part lowers the maximum, and heals the vampire",
          "uses.bite.steps.0.onFail.0.then",
          "uses.bite.steps.0.onFail.0.counts"
        )
      ]
    ]
  },

  beholder: {
    rule: 1,
    from: ["MM", 36],
    uses: {
      multiattack: { cost: "action", steps: [{ uses: [{ use: "beholder.rays", times: 3 }] }] },
      rays: {
        cost: "action",
        range: 120,
        steps: [
          {
            table: { die: 10, again: true },
            rows: [
              [forHalf("wis", 16, { dice: "3d8", type: "psychic" }, [{ give: "charmed" }])],
              [{ save: { ability: "con", dc: 16 }, onFail: [{ give: "paralyzed" }] }],
              [forHalf("wis", 16, { dice: "4d6", type: "psychic" }, [{ give: "afraid" }])],
              [forHalf("con", 16, { dice: "4d8", type: "necrotic" }, [{ give: "slowed" }])],
              [forHalf("con", 16, { dice: "3d8", type: "poison" }, [{ give: "enervated" }])],
              [
                {
                  save: { ability: "str", dc: 16, succeeds: { size: "gargantuan" } },
                  onFail: [{ carry: 30 }, { give: "gripped" }]
                }
              ],
              [
                {
                  save: { ability: "wis", dc: 16, succeeds: { kind: ["construct", "undead"] } },
                  onFail: [{ give: "asleep" }]
                }
              ],
              [{ save: { ability: "con", dc: 16 }, onFail: [{ give: "stiffening" }] }],
              [forHalf("dex", 16, { dice: "8d8", type: "force", slays: "dust" })],
              [forHalf("dex", 16, { dice: "10d10", type: "necrotic", slays: "dead" })]
            ]
          }
        ]
      },
      wake: { cost: "action", range: 5, by: "anybody", needs: { bearsAny: "asleep" }, steps: [{ end: "asleep" }] }
    },
    states: {
      charmed: {
        lasts: { seconds: 3600 },
        gives: { conditions: ["charmed"] },
        rules: [{ when: "hurt", do: [{ end: "this" }] }]
      },
      paralyzed: {
        lasts: { seconds: 60 },
        gives: { conditions: ["paralyzed"] },
        rules: [
          { when: "turnEnd", do: [{ save: { ability: "con", dc: 16, who: "self" }, onSuccess: [{ end: "this" }] }] }
        ]
      },
      afraid: { lasts: untilEndOfNext, gives: { conditions: ["frightened"] } },
      slowed: { lasts: untilEndOfNext, gives: { halfSpeed: true, deny: ["reaction"], oneOf: true } },
      enervated: { lasts: untilEndOfNext, gives: { conditions: ["poisoned"], noHealing: true } },
      gripped: {
        lasts: { turn: "start", whose: "source" },
        gives: { conditions: ["restrained"] },
        rules: [{ when: "incapacitated", who: "source", do: [{ end: "this" }] }]
      },
      asleep: {
        lasts: { seconds: 60 },
        gives: { conditions: ["unconscious"] },
        rules: [{ when: "hurt", do: [{ end: "this" }] }]
      },
      stiffening: {
        gives: { conditions: ["restrained"] },
        rules: [
          {
            when: "turnEnd",
            after: "next",
            do: [
              {
                save: { ability: "con", dc: 16, who: "self" },
                onFail: [{ end: "this" }, { give: "stone" }],
                onSuccess: [{ end: "this" }]
              }
            ]
          }
        ]
      },
      stone: { gives: { conditions: ["petrified"] } }
    },
    text: (() => {
      const row = (n, ...more) => `uses.rays.steps.0.rows.${n}${more.map(x => `.${x}`).join("")}`;
      const save = n => [is("the save", row(n, "0.save"))];
      const halved = n => [is("half the damage", row(n, "0.onSuccess"))];
      return [
        [is("three rays", "uses.multiattack")],
        [
          is("one of ten at random, within 120 feet", "uses.rays.steps.0.table", "uses.rays.range", "uses.rays.cost"),
          is("never the same twice in a turn", "uses.rays.steps.0.table.again"),
          table("a target it can see")
        ],
        save(0),
        [
          is("Psychic damage and Charmed", row(0, "0.onFail"), "states.charmed.gives"),
          is("for an hour, or until hurt", "states.charmed.lasts", "states.charmed.rules.0")
        ],
        halved(0),
        save(1),
        [is("Paralyzed, with a new save each turn", row(1, "0.onFail"), "states.paralyzed")],
        [is("a minute at most", "states.paralyzed.lasts")],
        save(2),
        [is("Psychic damage and Frightened until the end of its next turn", row(2, "0.onFail"), "states.afraid")],
        halved(2),
        save(3),
        [is("Necrotic damage", row(3, "0.onFail"))],
        [is("half Speed, no Reactions, an action or a Bonus Action, until the end of its next turn", "states.slowed")],
        halved(3),
        save(4),
        [
          is(
            "Poison damage and Poisoned until the end of its next turn",
            row(4, "0.onFail"),
            "states.enervated.gives.conditions",
            "states.enervated.lasts"
          )
        ],
        [is("no healing meanwhile", "states.enervated.gives.noHealing")],
        halved(4),
        [is("the save; nothing for a Gargantuan creature", row(5, "0.save"))],
        [is("moved 30 feet, where the beholder wants", row(5, "0.onFail.0"))],
        [
          is(
            "Restrained until the beholder's next turn, or until it is Incapacitated",
            row(5, "0.onFail.1"),
            "states.gripped"
          )
        ],
        [table("what it does with objects")],
        [is("the save; nothing for a Construct or an Undead", row(6, "0.save"))],
        [is("Unconscious for a minute", row(6, "0.onFail"), "states.asleep.gives", "states.asleep.lasts")],
        [is("damage wakes it", "states.asleep.rules.0"), is("so does somebody near, with an action", "uses.wake")],
        save(7),
        [is("Restrained, and a second save at the end of its next turn", row(7, "0.onFail"), "states.stiffening")],
        [is("Petrified in its place", "states.stiffening.rules.0.do.0.onFail", "states.stone")],
        save(8),
        [is("Force damage", row(8, "0.onFail"))],
        [table("what it does to objects")],
        halved(8),
        [is("a creature at 0 Hit Points is dust", row(8, "0.onFail.0.damage.slays"))],
        save(9),
        [is("Necrotic damage", row(9, "0.onFail"))],
        halved(9),
        [is("a creature at 0 Hit Points dies", row(9, "0.onFail.0.damage.slays"))]
      ];
    })()
  },

  "hunters-mark": {
    rule: 1,
    from: ["PHB", 287],
    uses: {
      use: { cost: "bonus", slot: 1, range: 90, spell: { components: ["V"] }, steps: [{ give: "quarry" }] },
      move: { cost: "bonus", range: 90, needs: { bearerDown: "quarry" }, steps: [{ hand: "quarry" }] }
    },
    states: {
      quarry: {
        lasts: { concentration: true, seconds: { 1: 3600, 3: 28800, 5: 86400 } },
        gives: { tracked: ["perception", "survival"] },
        rules: [
          {
            when: "hit",
            who: "source",
            other: "self",
            do: [{ damage: { dice: "1d6", type: "force", withAttack: true } }]
          }
        ]
      }
    },
    text: [
      [is("a creature within 90 feet is the quarry", "uses.use"), table("one the caster can see")],
      [is("+1d6 Force damage on the caster's hits, while the spell lasts", "states.quarry.rules.0")],
      [is("Advantage on checks to find it", "states.quarry.gives")],
      [is("once it is at 0 Hit Points, a Bonus Action hands the mark on", "uses.move")],
      [is("8 hours with a level 3 slot, 24 with level 5", "states.quarry.lasts")]
    ]
  },

  "cloak-of-displacement": {
    rule: 1,
    from: ["DMG", 244],
    rules: [{ when: "hurt", do: [{ give: "seen", who: "self" }] }],
    states: {
      illusion: {
        always: true,
        offIf: { any: [{ selfBears: "seen" }, { selfSpeed: 0 }, { not: { attuned: "cloak-of-displacement" } }] },
        gives: { hardToHit: true }
      },
      seen: { lasts: { turn: "start" } }
    },
    text: [
      [
        is(
          "worn and attuned: Disadvantage on attacks against the wearer",
          "states.illusion.gives",
          "states.illusion.always",
          "states.illusion.offIf.any.2"
        )
      ],
      [
        is(
          "off after damage, until the wearer's next turn starts",
          "rules.0",
          "states.seen",
          "states.illusion.offIf.any.0"
        )
      ],
      [is("off at Speed 0", "states.illusion.offIf.any.1")]
    ]
  }
};

const condition = (name, more = {}) => ({ gives: { conditions: [name] }, ...more });
/** What holds for everybody: from the Rules Glossary, not from any one text. */
export const CORE = {
  zero: [{ settle: true }],
  states: {
    ...Object.fromEntries(
      ["blinded", "grappled", "poisoned", "prone", "restrained", "stunned", "unconscious"].map(name => [
        name,
        condition(name)
      ])
    ),
    dodging: { lasts: { turn: "start" }, gives: { hardToHit: true, saveAdvantage: ["dex"] } }
  },
  rules: [
    {
      when: "hurt",
      if: { concentrates: true, selfAtZero: false },
      do: [{ save: { ability: "con", dc: "max(10,floor(taken/2))", who: "self" }, onFail: [{ end: "concentration" }] }]
    },
    { when: "incapacitated", do: [{ end: "concentration" }] }
  ]
};

const weapon = (bonus, dice, type, kinds, ability, range) => ({
  uses: {
    use: {
      cost: "attack",
      range,
      steps: [
        {
          attack: { bonus, reach: kinds.includes("ranged") ? undefined : 5, weapon: kinds, ability },
          damage: [{ dice, type }]
        }
      ]
    }
  }
});
/** Plain things that the cases need around them. They are no part of the specification. */
export const PROPS = {
  fist: weapon(5, "1d12", "bludgeoning", ["unarmed"], "dex", 5),
  sword: weapon(5, "1d8+3", "slashing", ["melee"], "str", 5),
  axe: weapon(5, "1d12+3", "slashing", ["melee"], "str", 5),
  dagger: weapon(5, "1d4+3", "piercing", ["melee", "finesse"], "dex", 5),
  bow: weapon(5, "1d8+3", "piercing", ["ranged"], "dex", 150),
  sling: weapon(5, "1d4+2", "bludgeoning", ["ranged"], "dex", 30),
  fireball: {
    uses: {
      use: {
        cost: "action",
        slot: 3,
        range: 150,
        spell: { components: ["V", "S", "M"] },
        steps: [forHalf("dex", "dc", { dice: "(slot+5)d6", type: "fire", shared: true })]
      }
    }
  },
  "magic-missile": {
    uses: {
      use: {
        cost: "action",
        slot: 1,
        range: 120,
        targeting: true,
        spell: { components: ["V", "S"] },
        steps: [{ damage: { dice: "1d4+1", type: "force", shared: true } }]
      }
    }
  },
  "scorching-ray": {
    uses: {
      use: {
        cost: "action",
        rays: 3,
        range: 120,
        spell: { components: ["V", "S"] },
        steps: [
          { attack: { bonus: "spellAttack", weapon: ["spell", "ranged"] }, damage: [{ dice: "2d6", type: "fire" }] }
        ]
      }
    }
  },
  command: { uses: { use: { cost: "action", spell: { components: ["V"] }, steps: [{ note: "does as it is told" }] } } },
  "mind-trick": { uses: { use: { cost: "action", spell: { components: [] }, steps: [{ note: "a thought" }] } } },
  bless: {
    uses: {
      use: {
        cost: "action",
        slot: 1,
        spell: { components: ["V", "S", "M"] },
        steps: [{ give: "blessed", who: "self" }]
      }
    },
    states: { blessed: { lasts: { concentration: true, seconds: 60 } } }
  },
  cure: {
    uses: { use: { cost: "action", slot: 1, spell: { components: ["V", "S"] }, steps: [{ heal: "(2*slot)d8" }] } }
  },
  quick: { uses: { use: { cost: "bonus", steps: [{ note: "something quick" }] } } }
};
export const ALL = { ...PROPS, ...SHEETS, core: CORE };
