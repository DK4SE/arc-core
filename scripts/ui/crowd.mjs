/**
 * Many creatures and one spell: a table with one row for each of them, instead of a line for each save, each wound and
 * each death. Reads what the lines say about themselves (`about`, see log.mjs). No Foundry here.
 */

/** From this many creatures on. */
const MANY = 3;
const sameDamage = line => JSON.stringify(line.damage);
const sameSave = ({ about: { save } }) => `${save.ability}|${save.dc}`;
/** The largest group of lines that agree, one for each creature. Empty when they are too few. */
function largest(lines, keyOf) {
  const groups = new Map();
  for (const line of lines) {
    const key = keyOf(line),
      group = groups.get(key) ?? groups.set(key, new Map()).get(key);
    // A second save of the same creature is another matter, and stays a line of its own.
    if (!group.has(line.about.of)) group.set(line.about.of, line);
  }
  const most = [...groups.values()].reduce((a, b) => (b.size > a.size ? b : a), new Map());
  return most.size >= MANY ? most : new Map();
}

/**
 * @param {object[]} lines  the lines of a card
 * @returns {Array<object|{rows: object[], save, damage}>} the same lines, with those of the crowd put into one table
 */
export function gathered(lines) {
  const told = lines.filter(l => l.about?.of),
    saves = largest(
      told.filter(l => l.about.save),
      sameSave
    ),
    wounds = largest(
      told.filter(l => l.about.lost !== undefined && l.damage && (!saves.size || saves.has(l.about.of))),
      sameDamage
    ),
    members = saves.size ? saves : wounds;
  if (!members.size) return lines;
  const rows = new Map([...members].map(([of, { about }]) => [of, { name: about.name }])),
    inside = new Set();
  const put = (line, what) => {
    Object.assign(rows.get(line.about.of), what);
    inside.add(line);
  };
  for (const line of saves.values()) put(line, { save: line.about.save, text: line.text });
  for (const line of wounds.values()) put(line, { lost: line.about.lost, steps: line.steps });
  for (const line of told) {
    const row = rows.get(line.about.of);
    if (!row || !wounds.size) continue;
    if (line.about.lost === 0 && !line.damage && row.lost === undefined) put(line, { lost: 0 });
    if (line.about.fate && row.lost !== undefined) put(line, { fate: line.about.fate });
  }
  const table = {
    rows: [...rows.values()],
    save: [...saves.values()][0]?.about.save ?? null,
    damage: [...wounds.values()][0]?.damage ?? null
  };
  const first = lines.findIndex(l => inside.has(l));
  return lines.flatMap((line, i) => (i === first ? [table] : inside.has(line) ? [] : [line]));
}
