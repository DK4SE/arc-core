/** The arithmetic of the rules: hits, saves, reductions and class values. Pure; the rules themselves are in content/. */
/** Attack result. A natural 20 hits, a natural 1 misses. `wide`: a house rule, this much over the AC is a critical hit. */
export function judgeAttack({ total, ac, natural20, natural1, autoCrit = false, wide = 0 }) {
  const hit = natural20 || (!natural1 && total >= (ac ?? Infinity)),
    margin = total - (ac ?? 0);
  return { hit, critical: hit && (natural20 || autoCrit || (wide > 0 && margin >= wide)), margin };
}

/** Damage multiplier after a save. `evasion`: for Dexterity, or "any" ability. */
export function saveMultiplier({ success, onSave = "half", evasion = false, unharmed = false, ability }) {
  if (unharmed && success && onSave === "half") return 0;
  if (evasion && (evasion === "any" || ability === "dex") && onSave === "half") return success ? 0 : 0.5;
  if (!success) return 1;
  return { half: 0.5, none: 0, full: 1 }[onSave] ?? 0.5;
}

/** Take a flat amount off damage parts, first part first. Healing is untouched. */
export function reduceParts(parts, amount) {
  return parts.map(p => {
    const cut = Math.min(Math.max(p.value, 0), Math.max(amount, 0));
    amount -= cut;
    return { ...p, value: p.value - cut };
  });
}

/** Share healing among creatures, point by point, to whoever has the most room left. `rooms`: how much each can take. */
export function shareOut(total, rooms) {
  const given = rooms.map(() => 0),
    left = i => rooms[i] - given[i];
  for (let n = Math.floor(total); n > 0; n--) {
    const neediest = rooms.map((_, i) => i).reduce((a, b) => (left(b) > left(a) ? b : a), 0);
    if (!(left(neediest) > 0)) break;
    given[neediest]++;
  }
  return given;
}

/** Split N projectiles over the chosen targets, in order. */
export function spread(targets, count) {
  if (!targets.length) return [];
  return Array.from({ length: Math.max(count, targets.length) }, (_, i) => targets[i % targets.length]);
}

/** Values rules can use in formulas as @sw.… */
export function classValues(classes = {}) {
  const l = k => classes[k] ?? 0,
    step = (n, ...at) => at.filter(x => n >= x).length;
  return {
    sneak: Math.ceil(l("rogue") / 2),
    superiority: 8 + 2 * step(l("fighter"), 10, 18),
    psionic: 6 + 2 * step(Math.max(l("fighter"), l("rogue")), 5, 11, 17),
    martial: 6 + 2 * step(l("monk"), 5, 11, 17),
    bardic: 6 + 2 * step(l("bard"), 5, 10, 15),
    rage: 2 + step(l("barbarian"), 9, 16),
    aura: l("paladin") >= 18 ? 30 : 10,
    divineStrike: 1 + step(l("cleric"), 14),
    primalStrike: 1 + step(l("druid"), 15),
    brutal: 1 + step(l("barbarian"), 17)
  };
}
