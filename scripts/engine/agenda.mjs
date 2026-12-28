/**
 * In which order the rules of one moment act, and which of them exclude each other. No Foundry here.
 *   after, before  identifiers: this rule acts after, or before, theirs, when both act at this moment
 *   priority       a higher number goes first. It never breaks an `after`
 *   conflicts      identifiers this rule does not go together with: the one that comes first stays
 *   requires       identifiers that have to act at this moment too
 * Without any of these, rules keep the order they were found in.
 */
const list = v => [v ?? []].flat();
export const AGENDA_KEYS = ["priority", "after", "before", "conflicts", "requires"];
const special = ({ rule }) => AGENDA_KEYS.some(key => rule[key] !== undefined);

/** @returns the same candidates, in order. A circle cannot be satisfied: those keep the order they came in. */
export function inOrder(found) {
  if (found.length < 2 || !found.some(special)) return found;
  const waits = found.map((c, i) =>
    found.flatMap((other, j) =>
      j !== i && (list(c.rule.after).includes(other.identifier) || list(other.rule.before).includes(c.identifier))
        ? [j]
        : []
    )
  );
  const left = new Set(found.keys()),
    out = [];
  while (left.size) {
    const free = [...left].filter(i => !waits[i].some(j => left.has(j))),
      from = free.length ? free : [...left].slice(0, 1);
    const next = from.reduce((best, i) =>
      (found[i].rule.priority ?? 0) > (found[best].rule.priority ?? 0) ? i : best
    );
    left.delete(next);
    out.push(found[next]);
  }
  return out;
}
/** Do these two exclude each other? */
export const clash = (a, b) =>
  a !== b && (list(a.rule.conflicts).includes(b.identifier) || list(b.rule.conflicts).includes(a.identifier));

/**
 * Leave out what conflicts with an earlier rule, or needs one that is not there. `dropped(c, code, detail)` hears of it.
 * Before anyone was asked, a rule with a choice is only an offer: it excludes nothing until it is `decided`.
 */
export function compatible(found, dropped = () => {}, { decided = false } = {}) {
  if (!found.some(special)) return found;
  const kept = [],
    counts = c => decided || !c.rule.ask;
  for (const c of found) {
    const against = counts(c) && kept.find(other => counts(other) && clash(c, other)),
      missing = list(c.rule.requires).find(id => !found.some(other => other.identifier === id));
    if (against) dropped(c, "CONFLICT", against.identifier);
    else if (missing) dropped(c, "MISSING_REQUIREMENT", missing);
    else kept.push(c);
  }
  return kept;
}
/** A circle of "after" and "before" among [identifier, rule] pairs of the same moment, as a list of identifiers, or null. */
export function circle(pairs) {
  const next = new Map(),
    add = (from, to) => next.set(from, (next.get(from) ?? new Set()).add(to));
  for (const [id, rule] of pairs) {
    for (const other of list(rule.after)) add(id, other);
    for (const other of list(rule.before)) add(other, id);
  }
  const done = new Set();
  const visit = (id, path) => {
    if (path.includes(id)) return [...path.slice(path.indexOf(id)), id];
    if (done.has(id)) return null;
    for (const other of next.get(id) ?? []) {
      const found = visit(other, [...path, id]);
      if (found) return found;
    }
    done.add(id);
    return null;
  };
  for (const id of next.keys()) {
    const found = visit(id, []);
    if (found) return found;
  }
  return null;
}
