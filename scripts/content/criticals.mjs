/**
 * An optional house rule: what a critical hit can bring instead of double dice. One line for each face of the die,
 * in the usual blocks. Off unless the GM turns it on in the settings.
 */
const effect = (name, source, more = {}) => ({ name, source, until: "sourceStart", ...more });
const extra = formula => ({ formula, type: "weapon" });

export const CRITICAL_TABLE = [
  { label: "Clean strike: full damage", do: { maximizeDamage: true } },
  { label: "Deep wound: 2d6 more damage", do: { addDamage: extra("2d6") } },
  { label: "Off its feet: 1d6 more damage and Prone", do: { addDamage: extra("1d6"), status: ["prone"] } },
  { label: "Thrown back: 1d6 more damage and pushed 10 ft", do: { addDamage: extra("1d6"), push: 10 } },
  {
    label: "Rattled: Disadvantage on its next attack",
    do: { addDamage: extra("1d6"), effect: effect("Rattled", "mastery-sap") }
  },
  {
    label: "Exposed: Advantage on the next attack against it",
    do: { addDamage: extra("1d6"), effect: effect("Exposed", "guiding-bolt") }
  },
  {
    label: "Hamstrung: half Speed",
    do: {
      addDamage: extra("1d6"),
      effect: effect("Hamstrung", "critical-hamstrung", {
        changes: [{ key: "system.attributes.movement.multiplier", type: "multiply", value: "0.5" }]
      })
    }
  },
  { label: "Second wind: the attacker gains 2d6 temporary HP", do: { maximizeDamage: true, tempHp: "2d6" } }
];
/** The other house rule, for a natural 1. What it does, it does to the attacker. */
const until = { until: "targetEnd" };
export const FUMBLES = [
  { label: "Unlucky: nothing worse than a miss" },
  {
    label: "Off balance: Advantage on the next attack against it",
    do: { effect: effect("Off balance", "guiding-bolt", until) }
  },
  { label: "Loose grip: Disadvantage on its next attack", do: { effect: effect("Loose grip", "mastery-sap", until) } },
  { label: "Stumble: it falls Prone", do: { status: ["prone"] } }
];
export const criticalRule = face => {
  const { label, do: act } = CRITICAL_TABLE[face - 1] ?? CRITICAL_TABLE[0];
  return { when: "hit", label, do: act };
};
