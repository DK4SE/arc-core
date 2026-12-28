/** How much of an item ARC handles. Pure, so the same code judges compendiums in the game and in the tests. */
export const LEVELS = {
  rule: "Automated by a rule",
  text: "Understood from its description",
  data: "Resolved from its own data",
  effect: "Applies its own effects",
  passive: "Passive: the system's own data covers it",
  partly: "A part of its text is for the table",
  sheet: "A choice when a level is gained: the sheet keeps it",
  story: "Nothing that a fight asks for",
  manual: "By hand"
};
export function classify({ rules = 0, fromText = false, activities = [], effects = 0, passiveChanges = 0 }) {
  if (rules) return fromText ? "text" : "rule";
  const kinds = activities.map(a => a.type);
  if (kinds.some(k => ["attack", "save", "damage", "heal"].includes(k))) return "data";
  if (activities.some(a => a.effects)) return "effect";
  if (kinds.some(k => ["summon", "teleport", "transform", "enchant", "cast", "forward", "check"].includes(k)))
    return "data";
  if (passiveChanges || (effects && !activities.length)) return "passive";
  return "manual";
}
export function summarize(rows) {
  const count = {};
  for (const r of rows) count[r.level] = (count[r.level] ?? 0) + 1;
  return { total: rows.length, count };
}
