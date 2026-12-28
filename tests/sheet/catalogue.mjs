/**
 * The catalogue: the pieces a sheet is made of, and what each of them promises. It is the contract between whoever
 * writes a sheet and whoever plays it. Nothing comes in that none of the 21 cases needs. So far: the family of damage.
 *
 *   spelled   how the sheets of today write it. Several spellings of one thing are to become one piece
 *   takes     what it is given; `needs`: when it does nothing at all
 *   does      what comes out of it; `sets off`: the moments other rules can answer
 *   never     what must not happen, each with a proof that plays it
 *   game      whether ARC in Foundry does the same: `full`, `partly` or `no`, how that is known, and where
 *
 * What is known: `read` in the code, `simulated` by a test of the real engine, `foundry` in the real program, `table` in
 * a session with people. A piece of a sheet is never played by the game yet, whatever stands here.
 */
import assert from "node:assert/strict";
import { ALL } from "./sheets.mjs";
import { Table } from "./table.mjs";

export const LEVELS = ["read", "simulated", "foundry", "table"];

/* Two creatures and one piece, for the proofs */
const BODY = { hp: 40, ac: 10, at: [0, 0], team: 1 };
function scene(steps, { me = {}, foe = {}, dice = [], states = {} } = {}) {
  const sheets = { ...ALL, probe: { uses: { use: { cost: "free", steps } }, states } },
    who = { me: { ...BODY, player: true, ...me }, foe: { ...BODY, at: [5, 0], team: 2, ...foe } };
  return new Table({ who, dice }, sheets, { freeze: true });
}
const use = t => (t.play(["use", "me", "probe", { on: ["foe"] }]), t);
/** Which moments came, and how often. */
function heard(t) {
  const out = [],
    emit = t.emit.bind(t);
  t.emit = (when, ...rest) => (out.push(when), emit(when, ...rest));
  return out;
}
const sword = (parts, more) => [{ attack: { bonus: 5, reach: 5, weapon: ["melee"] }, damage: parts, ...more }];

export const DAMAGE = {
  name: "Damage and Hit Points",
  /** What holds for every piece of the family, unless it says otherwise. */
  common: {
    decides: "nobody: it happens by itself. A choice belongs to the rule around it",
    undo: "amount: give the difference back, within the maximum of that moment",
    interrupt: "changed or stopped before it is taken, answered afterwards, never cut in the middle"
  },
  pieces: {
    damage: {
      does: "One blow: all its parts are taken at the same time, and count as one",
      spelled: ["step damage", "attack damage", "step blow"],
      takes: {
        dice: "a formula: dice, numbers, the slot, the level",
        type: "a type, that of the weapon, or one picked when it was cast",
        half: "after a save that was made; rounded down",
        shared: "one roll for everybody in an area",
        more: "more dice when a condition holds",
        withAttack: "joins the blow of the attack that set it off",
        slays: "at 0 Hit Points the creature is dead, or dust",
        then: "what depends on how much was taken, of all or of one type"
      },
      needs: "a creature that is there, and does not ignore this effect",
      sets: ["zero", "hurt", "dropped", "died"],
      never: {
        "Hit Points go below 0": () =>
          assert.equal(use(scene([{ damage: { dice: 90, type: "fire" } }])).see("hp foe"), 0),
        "a Critical Hit doubles what is not a die": () => {
          const t = use(scene(sword([{ dice: "1d8+3", type: "slashing" }]), { dice: [20, 9] }));
          assert.equal(t.see("hp foe"), 40 - 12);
          assert.equal(t.see("rolled"), "2d8");
        },
        "a success and Resistance are rounded together: each halves for itself": () => {
          const t = scene([{ damage: { dice: 15, type: "fire", half: true } }], { foe: { resist: ["fire"] } });
          assert.equal(use(t).see("hp foe"), 40 - 3);
        },
        "two parts of one type are rounded down twice": () => {
          const parts = [
            { dice: 5, type: "slashing" },
            { dice: 3, type: "slashing" }
          ];
          assert.equal(use(scene(sword(parts), { dice: [15], foe: { resist: ["slashing"] } })).see("hp foe"), 40 - 4);
        },
        "a blow of two types counts as two": () => {
          const t = scene(
              sword([
                { dice: 5, type: "slashing" },
                { dice: 3, type: "fire" }
              ]),
              { dice: [15] }
            ),
            moments = heard(t);
          use(t);
          assert.equal(moments.filter(m => m === "hurt").length, 1);
        },
        "damage of 0 counts as damage": () => {
          const t = scene([{ damage: { dice: 1, type: "fire", half: true } }]),
            moments = heard(t);
          use(t);
          assert.ok(!moments.includes("hurt"));
        }
      },
      game: {
        does: "full",
        known: "simulated",
        by: [
          ["damage", "the same result as dnd5e, whatever the sheet says"],
          ["damage", "each type is halved and rounded down by itself"],
          ["monster-texts", "who is reduced to 0 by it dies at once"],
          ["monster-texts", "a success halves the damage only when the text says so"]
        ],
        but: "That parts of one type are added up first is dnd5e's work, and only read in its code: the simulated Foundry does not do it"
      }
    },
    heal: {
      does: "Gives Hit Points back. Whoever was down for want of them gets up",
      spelled: ["step heal"],
      takes: { amount: "a formula, or how much was taken just before", who: "the target, or the one who acts" },
      needs: "a creature that is not dead, and that nothing keeps from healing",
      sets: [],
      never: {
        "more than the maximum": () =>
          assert.equal(use(scene([{ heal: 90 }], { foe: { max: 40, hp: 30 } })).see("hp foe"), 40),
        "it wakes the dead": () => {
          const t = scene([{ heal: 10 }]);
          t.play(["hurt", "foe", 90, "fire"]);
          use(t);
          assert.equal(t.see("hp foe"), 0);
          assert.equal(t.see("dead foe"), true);
        }
      },
      game: {
        does: "partly",
        known: "simulated",
        by: [
          ["phb2024", "Chill Touch blocks healing"],
          ["monsters", "a drained maximum, and the drainer that feeds on it"]
        ],
        but: "A dead creature gets Hit Points back too: the gap heal.dead of the audit"
      }
    },
    setHp: {
      does: "Hit Points become a number, whatever they were",
      spelled: ["step setHp"],
      takes: { number: "the new Hit Points", who: "the target, or the one who acts" },
      needs: "a creature that is there",
      sets: [],
      never: {
        "more than the maximum": () => assert.equal(use(scene([{ setHp: 90, who: "target" }])).see("hp foe"), 40),
        "it counts as damage": () => {
          const t = scene([{ setHp: 1, who: "target" }]),
            moments = heard(t);
          use(t);
          assert.ok(!moments.includes("hurt"));
        }
      },
      game: {
        does: "full",
        known: "simulated",
        by: [["legendary", "Hit Points that a feature sets stay within the maximum"]]
      }
    },
    lowerMaximum: {
      does: "The maximum drops, and what is above it is gone",
      spelled: ["step lowerMaximum"],
      takes: { amount: "a formula, or how much was taken just before" },
      needs: "a creature that is there",
      sets: [],
      never: {
        "a maximum below 0": () => assert.equal(use(scene([{ lowerMaximum: 90 }])).see("max foe"), 0),
        "Hit Points above the new maximum": () => assert.equal(use(scene([{ lowerMaximum: 15 }])).see("hp foe"), 25),
        "it goes by what was rolled, not by what was taken": () => {
          const blow = [
            { blow: [{ dice: 11, type: "necrotic" }], counts: "necrotic", then: [{ lowerMaximum: "amount" }] }
          ];
          assert.equal(use(scene(blow, { foe: { resist: ["necrotic"] } })).see("max foe"), 40 - 5);
        }
      },
      open: "Dying at a maximum of 0 is written in single texts, and in none of the 21 cases. The piece does not do it by itself",
      game: {
        does: "full",
        known: "simulated",
        by: [
          ["monsters", "a drained maximum, and the drainer that feeds on it"],
          ["legendary", "Harm lowers the maximum by the Necrotic damage taken"]
        ]
      }
    },
    die: {
      does: "The creature is dead, without damage",
      spelled: ["step die"],
      takes: {},
      needs: "a creature that is there",
      sets: ["died"],
      undo: "swapped: only when nothing else has changed its state since",
      never: {
        "it counts as damage": () => {
          const t = scene([{ die: true }]),
            moments = heard(t);
          use(t);
          assert.deepEqual(
            moments.filter(m => ["hurt", "died"].includes(m)),
            ["died"]
          );
        }
      },
      game: {
        does: "full",
        known: "simulated",
        by: [["traits", "Regeneration works, stops after fire, and keeps its owner from dying"]]
      }
    },
    resist: {
      does: "Damage of these types is halved, rounded down, for as long as the state lasts",
      spelled: ["gives resist"],
      takes: { types: "which types of damage" },
      needs: "the state is in force",
      sets: [],
      undo: "made: goes with its state",
      interrupt: "none: it changes a blow, and is no event itself",
      never: {
        "two sources halve twice": () => {
          const states = { hide: { gives: { resist: ["fire"] } } },
            t = scene([{ give: "hide" }, { damage: { dice: 20, type: "fire" } }], {
              states,
              foe: { resist: ["fire"] }
            });
          assert.equal(use(t).see("hp foe"), 30);
        },
        "it helps against another type": () => {
          const states = { hide: { gives: { resist: ["fire"] } } };
          assert.equal(
            use(scene([{ give: "hide" }, { damage: { dice: 20, type: "cold" } }], { states })).see("hp foe"),
            20
          );
        }
      },
      game: {
        does: "full",
        known: "simulated",
        by: [
          ["damage", "a reduction comes before Resistance, wherever the two come from, and Resistance counts once"],
          ["phb2024", "Aura of Warding halves Radiant damage once"]
        ]
      }
    },
    noHealing: {
      does: "No Hit Points come back, for as long as the state lasts",
      spelled: ["gives noHealing"],
      takes: {},
      needs: "the state is in force",
      sets: [],
      undo: "made: goes with its state",
      interrupt: "none: it stops healing, and is no event itself",
      never: {
        "healing gets through": () => {
          const states = { curse: { gives: { noHealing: true } } },
            t = scene([{ give: "curse" }, { heal: 10 }], { states, foe: { max: 40, hp: 20 } });
          assert.equal(use(t).see("hp foe"), 20);
        }
      },
      game: {
        does: "full",
        known: "simulated",
        by: [
          ["monsters", "a hit that forbids healing, as Plutonium writes it"],
          ["phb2024", "Chill Touch blocks healing"]
        ]
      }
    },
    lingers: {
      does: "At 0 Hit Points the creature is down and not dead: another rule of its own decides",
      spelled: ["sheet lingers"],
      takes: {},
      needs: "a creature that would die at 0",
      sets: ["dropped"],
      undo: "nothing to undo: it only keeps something from happening",
      interrupt: "stops the death that comes with 0 Hit Points",
      never: {
        "it saves from an effect that kills at 0": () => {
          const t = scene([{ damage: { dice: 90, type: "force", slays: "dust" } }], { foe: { has: ["regeneration"] } });
          assert.equal(use(t).see("dead foe"), true);
        }
      },
      game: {
        does: "full",
        known: "simulated",
        by: [["traits", "Regeneration works, stops after fire, and keeps its owner from dying"]]
      }
    }
  },
  /** The game can do these, and none of the 21 cases asks for them. They come in with the first case that does. */
  waiting: [
    "Vulnerability",
    "Immunity to a type",
    "Temporary Hit Points",
    "damage lowered by a number",
    "a ward that absorbs",
    "damage that heals"
  ]
};

/** Every place where the sheets use a piece: { piece: { sheet names } }, and spellings that no piece claims. */
export function census(family = DAMAGE) {
  const words = {
      step: ["damage", "blow", "heal", "setHp", "lowerMaximum", "die"],
      gives: ["resist", "noHealing"],
      sheet: ["lingers"]
    },
    owner = new Map(Object.entries(family.pieces).flatMap(([name, p]) => p.spelled.map(s => [s, name]))),
    used = Object.fromEntries(Object.keys(family.pieces).map(name => [name, new Set()])),
    options = new Set(),
    unclaimed = new Set();
  const count = (spelling, sheet) =>
    owner.has(spelling) ? used[owner.get(spelling)].add(sheet) : unclaimed.add(spelling);
  function walk(o, sheet, key) {
    if (Array.isArray(o)) return o.forEach(x => walk(x, sheet, key));
    if (!o || typeof o !== "object" || ["if", "needs", "not"].includes(key)) return;
    for (const [word, v] of Object.entries(o)) {
      if (["text", "table"].includes(word) && key !== "steps") continue;
      if (key === "gives") words.gives.includes(word) && count(`gives ${word}`, sheet);
      else if (word === "damage" && "attack" in o) count("attack damage", sheet);
      // `die: 10` is a die of ten sides; `die: true` is the end of somebody.
      else if (words.step.includes(word) && !(word === "die" && v !== true)) count(`step ${word}`, sheet);
      if (word === "damage") for (const d of [v].flat()) Object.keys(d).forEach(k => options.add(k));
      if (word === "blow") ["then", ...v.flatMap(Object.keys)].forEach(k => options.add(k));
      walk(v, sheet, word);
    }
  }
  for (const [name, sheet] of Object.entries(ALL)) {
    for (const word of words.sheet) if (sheet[word]) count(`sheet ${word}`, name);
    const { text: _, ...rest } = sheet;
    walk(rest, name, "");
  }
  return { used, options, unclaimed };
}
