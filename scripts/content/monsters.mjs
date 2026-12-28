/**
 * Traits of monsters that their text alone does not carry far enough. Traits of the free rules, by what they do;
 * most of a stat block is read from its own words: engine/traits.mjs and engine/clauses.mjs.
 */

/** Two points more, for itself or for someone near, once a roll has failed by as much. */
const helps = when => ({
  when,
  cost: "reaction",
  ask: true,
  spend: { uses: true },
  if: { missedByAtMost: 2, ...(when === "allySaveFailed" ? { otherWithin: 30 } : {}) },
  do: { bonus: "2" }
});
export const MONSTERS = {
  ...Object.fromEntries(
    ["ethereal-jaunt", "ethereal-stride"].map(id => [id, { when: "used", holder: "use", do: { crossPlanes: true } }])
  ),
  // The effects it holds are the speeds of each shape: the one that is picked brings its own.
  "shape-shift": [
    { when: "effects", holder: "use", do: { effectNamed: "(none)" } },
    { when: "used", holder: "use", do: { shapeShift: true } }
  ],
  "tree-stride": {
    when: "used",
    holder: "use",
    if: { not: { spell: true } },
    do: {
      teleport: 70,
      note: "from within 5 feet of one Large tree to within 5 feet of another, 60 feet from it at most."
    }
  },
  pursuit: {
    when: "used",
    holder: "use",
    // Its text uses Teleport, which is an item of its own and comes next.
    do: { note: "it has to arrive within 10 feet of the creature that triggered this." }
  },
  // Offered once the attack hits, when it still changes something. The ally's own Armor Class is what counts then.
  "redirect-attack": {
    when: "hitBy",
    cost: "reaction",
    ask: true,
    if: { sees: true, allyNearSelf: 5 },
    do: { decoy: { sizes: ["sm", "med"], within: 5 } }
  },
  // It goes where it likes first; the sand then flies around it there.
  "whirlwind-of-sand": [
    {
      when: "hitBy",
      cost: "reaction",
      ask: true,
      do: {
        ac: "2",
        teleport: 60,
        burst: {
          around: "self",
          within: 5,
          foes: true,
          effect: { name: "Whirlwind of Sand", status: ["blinded"], until: "sourceEnd" }
        }
      }
    },
    // Used by hand: the sand blinds the others, never the one it carries.
    { when: "effects", holder: "use", do: { effectNamed: "+2 AC" } }
  ],
  "deflect-missile": [
    {
      when: "hitBy",
      cost: "reaction",
      ask: true,
      if: { ranged: true, damageType: ["bludgeoning", "piercing", "slashing"] },
      do: { reduceDamage: "1d10 + @abilities.str.mod" }
    },
    // The attacker is who it goes back to. Somebody else: with the Save of the item, by hand.
    {
      when: "deflected",
      ask: true,
      label: "Deflect Missile: send it back",
      if: { otherWithin: 60, sees: true },
      do: { save: { ability: "dex", dcBest: ["str"], damage: { formula: "1d10 + @abilities.str.mod", type: "force" } } }
    }
  ],
  // The sphinx may also help a check, which here only its own rolls ask for.
  "burst-of-ingenuity": ["selfSaveFailed", "checkFailed", "allySaveFailed"].map(helps)
};
