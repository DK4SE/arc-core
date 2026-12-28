/**
 * How much damage gets through, in the order of the 2024 rules: first bonuses, reductions and multipliers, then
 * Resistance (half, rounded down, for each type), then Vulnerability (double). What holds damage back afterwards, such as
 * an Arcane Ward, takes the result. Every step says what it did, so that the card can show it. No Foundry here.
 */
import { reduceParts } from "./core-rules.mjs";

export const total = parts => parts.reduce((n, p) => n + p.value, 0);
/** Whole numbers that add up to the whole total, rounded down: halves of two types are not lost twice. */
function whole(parts) {
  let sum = 0,
    given = 0;
  return parts.map(p => {
    sum += p.value;
    const value = Math.floor(sum + 1e-9) - given;
    given += value;
    return { ...p, value };
  });
}

export class Reckoning {
  /**
   * [{ label, value }]: what was left after each step. The first is what was rolled. Shown in whole numbers, as at the
   * table; the calculation itself rounds only where the rule does.
   */
  steps = [];
  /** @param {Array<{value, type}>} parts */
  constructor(parts) {
    this.parts = parts.map(p => ({ ...p }));
    this.steps.push({ label: "Damage rolled", value: Math.floor(this.total) });
  }
  get total() {
    return total(this.parts);
  }
  #step(label, change) {
    this.parts = change(this.parts);
    const value = Math.floor(this.total + 1e-9);
    if (value !== this.steps.at(-1).value) this.steps.push({ label, value });
    return this;
  }
  /* First: whatever adds, takes away or multiplies */

  reduce(amount, label) {
    return this.#step(`−${amount} (${label})`, parts => reduceParts(parts, amount));
  }
  /** `mods`: one for each part, as a sheet has them. */
  modify(mods, label) {
    return this.#step(label, parts => parts.map((p, i) => ({ ...p, value: Math.max(0, p.value + (mods[i] ?? 0)) })));
  }
  multiply(times, label = times === 0.5 ? "Half damage, rounded down" : `×${times}`) {
    return this.#step(label, parts => parts.map(p => ({ ...p, value: p.value * times })));
  }
  add(part, label) {
    return this.#step(`+${part.value} (${label})`, parts => [...parts, part]);
  }
  /** Damage of these parts that does something else instead. `which`: (part, index) => boolean */
  drop(which, label) {
    return this.#step(label, parts => parts.map((p, i) => (which(p, i) ? { ...p, value: 0 } : p)));
  }
  /* Then Resistance, then Vulnerability */

  resist(which, label) {
    return this.#step(label, parts =>
      parts.map((p, i) => (which(p, i) ? { ...p, value: Math.floor(p.value / 2) } : p))
    );
  }
  double(which, label) {
    return this.#step(label, parts => parts.map((p, i) => (which(p, i) ? { ...p, value: p.value * 2 } : p)));
  }
  /* Last: whole numbers, and whatever stands in between */

  round() {
    return this.#step("Rounded down", whole);
  }
  hold(amount, label) {
    return this.reduce(Math.min(amount, this.total), label);
  }
}
