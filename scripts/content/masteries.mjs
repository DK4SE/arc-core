/**
 * Weapon masteries. The holder "mastery" means: the weapon in use has it and its wielder may use it.
 * Formulas can use @mod, the ability modifier of the attack. A homebrew mastery is one more line here.
 */
const onHit = (act, more = {}) => ({ when: "hit", holder: "mastery", ...more, do: act });

export const MASTERIES = {
  "mastery-graze": {
    when: "miss",
    holder: "mastery",
    do: { damageOther: { formula: "max(0, @mod)", type: "weapon" } }
  },
  "mastery-push": onHit({ push: 10 }, { if: { otherMaxSize: "lg" } }),
  "mastery-topple": onHit({ save: { ability: "con", dc: "8 + @mod + @prof", status: ["prone"] } }),
  "mastery-slow": onHit({
    effect: {
      name: "Slowed",
      until: "sourceStart",
      changes: [{ key: "system.attributes.movement.bonus", type: "add", value: "-10" }]
    }
  }),
  "mastery-cleave": onHit(
    { strike: { target: "near", within: 5, noModifier: true, ask: true } },
    { limit: "turn", if: { melee: true } }
  ),

  // These two leave an effect, and the second rule says what that effect does.
  "mastery-sap": [
    onHit({ effect: { name: "Sapped", until: "sourceStart" } }),
    { when: "attack", holder: "effect", do: { disadvantage: true, consume: true } }
  ],
  "mastery-vex": [
    onHit({ effect: { name: "Vexed", until: "sourceEnd" } }),
    { when: "attack", holder: "mark", do: { advantage: true, consume: true } }
  ]
};
