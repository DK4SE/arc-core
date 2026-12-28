/** Says in words how long an effect lasts, for the card. No Foundry here. */
const EVENTS = {
  targetStart: () => "until the start of its next turn",
  targetEnd: () => "until the end of its next turn",
  sourceStart: who => `until the start of ${who}'s next turn`,
  sourceEnd: who => `until the end of ${who}'s next turn`,
  turnEnd: () => "until the end of this turn",
  longRest: () => "until a Long Rest",
  shortRest: () => "until a Short Rest",
  combatEnd: () => "until the combat ends"
};
const SECONDS = [
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60]
];
const count = (n, unit) => `for ${n} ${unit}${n === 1 ? "" : "s"}`;

/** "for 1 minute", "until the end of its next turn". Null when no time is set. */
export function timeOf({ value, units = "seconds", expiry } = {}, source = "the attacker") {
  if (Object.hasOwn(EVENTS, expiry ?? "")) return EVENTS[expiry](source);
  if (value === null || value === undefined || !(Number(value) > 0)) return null;
  const n = Number(value);
  if (units !== "seconds") return count(n, units.replace(/s$/, ""));
  const [unit, size] = SECONDS.find(([, size]) => n >= size && n % size === 0) ?? ["second", 1];
  return count(n / size, unit);
}

/** What ends it besides time. Rules that hold only sometimes are left out: the card must not promise them. */
function endings({ rules = [], repeat, concentration, name = "" }) {
  const named = cond =>
      cond.not
        ? !!cond.not.effectName && !named(cond.not)
        : !!cond.effectName && name.toLowerCase().includes(cond.effectName.toLowerCase()),
    itsOwn = ({ if: cond }) =>
      !cond || (Object.keys(cond).length === 1 && (cond.any ? cond.any.some(named) : named(cond)));
  const always = rules.filter(r => r.holder === "effect" && itsOwn(r)),
    has = (when, word) => always.some(r => r.when === when && r.do?.[word]);
  const saves = when => repeat === when || has(when, "repeatSave"),
    out = [];
  if (concentration) out.push("Concentration");
  if (has("turnEnd", "endEffect")) out.push("ends with its turn");
  if (saves("turnStart")) out.push("saves again at the start of its turns");
  if (saves("turnEnd")) out.push("saves again at the end of its turns");
  if (rules.some(r => r.when === "turnEnd" && r.do?.repeatSave && r.if?.originOutOfSight))
    out.push("saves again at the end of a turn out of the caster's sight");
  if (has("damagedBy", "repeatSave")) out.push("saves again when it takes damage");
  if (has("damagedBy", "endEffect")) out.push("ends if it takes damage");
  return out;
}

/** @param {object} about  { duration, source, statuses, dc, rules, repeat, concentration, name }: `name` of the effect */
export function lasts({ duration, source, statuses = [], dc = null, along = null, inArea, escape, ...about }) {
  if (along) return `as long as ${along}`;
  const time = timeOf(duration, source),
    all = [time, ...endings(about)].filter(Boolean);
  if (statuses.includes("grappled")) all.push(`${all.length ? "or " : ""}until it escapes${dc ? ` (DC ${dc})` : ""}`);
  else if (escape && !inArea) all.push(`${all.length ? "or " : ""}until it breaks free (DC ${escape})`);
  if (inArea) all.push(`${all.length ? "or " : ""}until it breaks free${dc ? ` (DC ${dc})` : ""} or leaves the area`);
  if (all.length) return all.join(", ");
  return statuses.includes("prone") ? "until it stands up" : "until someone removes it";
}
