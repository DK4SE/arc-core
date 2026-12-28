/**
 * Prototype of the translator: the text of one trait or action of a monster in, a draft of a rule sheet out.
 * It only reads. Nothing in ARC uses it.
 *
 * Four passes:
 *   1. names     "the dragon", "it", "the target" become ‹self› and ‹target›, so that a sentence reads the same for all
 *   2. clauses   each sentence is cut up by a small grammar. A word that no rule of the grammar takes is left over
 *   3. sheet     what was understood is put together: uses, steps, states
 *   4. account   every sentence ends as understood, partly, story or unknown, with the words that were left over
 *
 * The grammar never guesses: a sentence is understood only when none of its words are left.
 */
import { sentences, STORY } from "./today.mjs";

const TYPES = "Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder";
const CONDITIONS =
  "Blinded|Charmed|Deafened|Frightened|Grappled|Incapacitated|Invisible|Paralyzed|Petrified|Poisoned|Prone|Restrained|Stunned|Unconscious";
const SIZES = "Tiny|Small|Medium|Large|Huge|Gargantuan";
const KINDS =
  "Aberration|Beast|Celestial|Construct|Dragon|Elemental|Fey|Fiend|Giant|Humanoid|Monstrosity|Ooze|Plant|Undead";
const COUNT = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const ABILITY = {
  Strength: "str",
  Dexterity: "dex",
  Constitution: "con",
  Intelligence: "int",
  Wisdom: "wis",
  Charisma: "cha"
};
const ABILITIES = Object.keys(ABILITY).join("|");
const LIMBS = { two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10 };
const SECONDS = { round: 6, minute: 60, hour: 3600, day: 86400 };
const low = s => s.toLowerCase();
const all = (text, names) => [...text.matchAll(new RegExp(`\\b(?:${names})\\b`, "g"))].map(m => low(m[0]));

/* 1. Names */

const LINKS = new Set("of the a an and in with from".split(" "));
function withNames(text, monster) {
  const words = monster
    .split(/[^\p{L}'-]+/u)
    .filter(w => w && !LINKS.has(low(w)))
    .map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const name = new RegExp(
    `\\b[Tt]he (?:(?:${words.join("|")})(?: (?:of )?(?=(?:${words.join("|")})\\b))?)+(?!\\p{L})`,
    "giu"
  );
  return text.replace(name, "‹self›").replace(/\b[Tt]he target\b/g, "‹target›");
}

/* 2. Clauses. Every rule is [pattern, what it means]. A pattern begins where the last one ended. */

const DAMAGE = String.raw`(?:(\d+) \((\d+d\d+(?: [+-] \d+)?)\)|(\d+)) (${TYPES}) damage`;
const damageOf = (dice, flat, type) => ({ dice: (dice ?? flat).replaceAll(" ", ""), type: low(type) });

/** How long. `mine`: "its" speaks of ‹self› here, not of ‹target›. */
const DURATIONS = [
  [
    /^until the (start|end) of ‹self›'s next turn/,
    m => ({ turn: m[1], whose: "source", ...(m[1] === "end" ? { next: true } : {}) })
  ],
  [
    /^until the (start|end) of (?:its|‹target›'s) next turn/,
    m => ({ turn: m[1], ...(m[1] === "end" ? { next: true } : {}) })
  ],
  [/^until the end of the current turn/, () => ({ turn: "end" })],
  [/^for (\d+) (round|minute|hour|day)s?/, m => ({ seconds: m[1] * SECONDS[m[2]] })],
  [/^until the grapple ends/, () => ({ along: "grappled" })],
  [/^until this grapple ends/, () => ({ along: "grappled" })],
  [/^or until it takes damage/, () => ({ hurt: true })],
  [/^or until ‹self› has the Incapacitated condition/, () => ({ sourceUp: true })],
  [/^while it is (?:grappled|within the swarm's space)/i, () => null]
];
const ROLLS = [
  [/^attack rolls and ability checks|^ability checks and attack rolls/, ["attack", "check"]],
  [/^D20 Tests/, ["attack", "check", "save"]],
  [
    new RegExp(`^(${ABILITIES})-based D20 Tests`),
    m => [`${ABILITY[m[1]]}-attack`, `${ABILITY[m[1]]}-check`, `${ABILITY[m[1]]}-save`]
  ],
  [/^attack rolls against creatures other than ‹self›/, ["attack-others"]],
  [/^attack rolls/, ["attack"]],
  [/^ability checks/, ["check"]],
  [/^saving throws to maintain Concentration/, ["concentration"]],
  [/^saving throws/, ["save"]],
  [/^the next attack roll it makes before the (start|end) of (?:its|‹self›'s) next turn/, ["next-attack"]]
];
/** What a clause gives to ‹target›: part of a state, or a step of its own. */
const EFFECTS = [
  [
    new RegExp(
      `^(?:has|have) the ((?:${CONDITIONS})(?:,? (?:and )?(?:the )?(?:${CONDITIONS}))*) conditions?(?: instead of the (?:${CONDITIONS}) condition)?`
    ),
    m => ({ gives: { conditions: all(m[1], CONDITIONS) } })
  ],
  [new RegExp(`^(?:and )?the (${CONDITIONS}) condition`), m => ({ gives: { conditions: [low(m[1])] } })],
  [
    /^\(escape DC (\d+)\)(?: from (?:one|both|all) of (?:its )?(two|three|four|five|six|eight|ten) [\w-]+)?/,
    m => ({ escape: Number(m[1]), ...(m[2] ? { limbs: LIMBS[m[2]] } : {}) })
  ],
  [
    /^(?:its|‹target›'s) Hit Point maximum decreases by an amount equal to the (?:(\w+) )?damage taken/,
    m => ({ step: { lowerMaximum: "amount", counts: m[1] ? low(m[1]) : "all" } })
  ],
  [/^‹self› regains Hit Points equal to that amount/, () => ({ step: { heal: "amount", who: "self" } })],
  [/^gains (\d+) Exhaustion levels?/, m => ({ step: { exhaust: Number(m[1]) } })],
  [/^is moved up to (\d+) feet/, m => ({ step: { carry: Number(m[1]) } })],
  [/^can't (?:willingly )?move/, () => ({ gives: { speedZero: true } })],
  [
    /^(?:its|‹target›'s) AC decreases by (\d+)|^takes a -(\d+) penalty to AC/,
    m => ({ gives: { ac: -Number(m[1] ?? m[2]) } })
  ],
  [/^can't speak/, () => ({ gives: { deny: ["speech"] } })],
  [new RegExp(`^takes? (?:an extra )?${DAMAGE}`), m => ({ step: { damage: damageOf(m[2], m[3], m[4]) } })],
  [new RegExp(`^${DAMAGE}`), m => ({ step: { damage: damageOf(m[2], m[3], m[4]) } })],
  [new RegExp(`^plus ${DAMAGE}`), m => ({ step: { damage: damageOf(m[2], m[3], m[4]) } })],
  [/^is pushed up to (\d+) feet (?:straight )?away from ‹self›/, m => ({ step: { push: Number(m[1]) } })],
  [/^is pulled up to (\d+) feet (?:straight )?toward ‹self›/, m => ({ step: { pull: Number(m[1]) } })],
  [/^can't regain Hit Points/, () => ({ gives: { noHealing: true } })],
  [/^can't take Reactions/, () => ({ gives: { deny: ["reaction"] } })],
  [/^can't (?:make|take) Opportunity Attacks/, () => ({ gives: { deny: ["opportunity"] } })],
  [/^(?:its|‹target›'s) Speed is halved/, () => ({ gives: { halfSpeed: true } })],
  [/^(?:its|‹target›'s) Speed (?:is|is reduced to) 0/, () => ({ gives: { speedZero: true } })],
  [/^(?:its|‹target›'s) Speed (?:decreases|is reduced) by (\d+) feet/, m => ({ gives: { slower: Number(m[1]) } })],
  [
    /^(?:it )?can take either an action or a Bonus Action on its turn, (?:but )?not both/,
    () => ({ gives: { oneOf: true } })
  ],
  [/^subtracts \d+ \((\d+d\d+)\) from its damage rolls/, m => ({ gives: { lessDamage: m[1] } })],
  [/^is cursed/, () => ({ gives: { cursed: true } })],
  [/^dies/, () => ({ step: { die: true } })],
  [/^attack rolls against (?:it|‹target›) have Advantage/, () => ({ gives: { easyToHit: true } })],
  [
    /^(?:makes|repeats) (?:the|another) (?:save|saving throw) at the end of each of its turns, ending the effect on itself on a success/,
    () => ({ again: "each" })
  ],
  [
    new RegExp(
      `^repeats the save at the end of its next turn if it is still (?:${CONDITIONS}), ending the effect on itself on a success`
    ),
    () => ({ again: "next" })
  ],
  [
    new RegExp(`^until the end of its next turn,? (?:when|at which point) it repeats the save`),
    () => ({ again: "next" })
  ]
];
const JOIN = /^(?:, and |; and |, |; | and )(?:(?:it|‹target›|the creature) )?/;

/** Eats effects from the start of a text. `rest` is what it could not. */
function effectsOf(text) {
  const found = [];
  let rest = text.trim().replace(/^(?:‹target›|it|the creature) (?=\w)/i, ""),
    until = null;
  const lead = DURATIONS.map(([p, f]) => [
    new RegExp(p.source.replace("^", "^(?:U|u)").replace("(?:U|u)until", "(?:U|u)ntil"), "i"),
    f
  ]);
  for (const [p, f] of lead) {
    const m = p.exec(rest);
    if (m && rest[m[0].length] === ",") {
      until = f(m);
      rest = rest.slice(m[0].length + 2).replace(/^(?:‹target›|it) /, "");
      break;
    }
  }
  for (let going = true; going && rest && rest !== ".";) {
    going = false;
    for (const [pattern, means] of EFFECTS) {
      const m = pattern.exec(rest);
      if (!m) continue;
      found.push(means(m));
      rest = rest.slice(m[0].length);
      going = true;
      break;
    }
    const dis = /^has (Advantage|Disadvantage) on /.exec(rest);
    if (!going && dis) {
      const after = rest.slice(dis[0].length);
      for (const [p, what] of ROLLS) {
        const m = p.exec(after);
        if (!m) continue;
        found.push({ gives: { [low(dis[1])]: typeof what === "function" ? what(m) : what } });
        rest = after.slice(m[0].length);
        going = true;
        break;
      }
    }
    if (!going) break;
    // How long it lasts comes after what lasts, and holds for all that came before it and has no time of its own.
    let spaced = rest.replace(/^ /, "");
    for (const [p, f] of [...DURATIONS, ...DURATIONS.slice(-3)]) {
      const m = p.exec(spaced);
      if (!m || (f(m)?.turn === "end" && /^ (?:when|at which point)/.test(spaced.slice(m[0].length).replace(/^,/, ""))))
        continue;
      const lasts = f(m);
      if (lasts?.hurt) found.at(-1).wakes = true;
      else if (lasts?.sourceUp) found.at(-1).sourceUp = true;
      else if (lasts) for (const e of found) if ((e.gives || e.escape) && !e.lasts) e.lasts = lasts;
      rest = spaced.slice(m[0].length);
      spaced = rest.replace(/^ /, "");
    }
    const join = JOIN.exec(rest);
    if (join && rest.length > join[0].length) rest = rest.slice(join[0].length);
    else rest = rest.trim();
  }
  if (until) for (const e of found) if (e.gives && !e.lasts) e.lasts = until;
  return { found, rest: rest.replace(/^\.$/, "").trim() };
}

/** "If the target is a Medium or smaller creature": when a clause holds. */
const IFS = [
  [new RegExp(`^If ‹target› is an? (${SIZES}) or smaller creature, `), m => ({ sizeAtMost: low(m[1]) })],
  [new RegExp(`^If ‹target› is an? (${KINDS}), `), m => ({ kind: low(m[1]) })],
  [/^If ‹target› is a creature, /, () => ({ creature: true })],
  [
    /^If ‹self› moved (\d+)\+ feet straight toward (?:‹target›|it) immediately before the hit, /,
    m => ({ charged: Number(m[1]) })
  ],
  [
    new RegExp(
      `^If ‹target› is an? (${SIZES}) or smaller creature and ‹self› moved (\\d+)\\+ feet straight toward it immediately before the hit, `
    ),
    m => ({ sizeAtMost: low(m[1]), charged: Number(m[2]) })
  ],
  [new RegExp(`^While (${CONDITIONS}), `), m => ({ while: low(m[1]) })]
];
function conditional(sentence) {
  for (const [p, f] of IFS) {
    const m = p.exec(sentence);
    if (m) return { cond: f(m), rest: sentence.slice(m[0].length) };
  }
  return { cond: null, rest: sentence };
}

/* What ‹self› does with a use, or always */

const names = part =>
  part
    .split(/,? (?:and|or) |, /)
    .map(s =>
      s
        .replace(/^its /, "")
        .replace(/ (?:attacks?|actions?)$/, "")
        .trim()
    )
    .filter(Boolean);
/** "two Claw attacks and one Bite attack", "uses Dreadful Glare". */
function plan(text, known) {
  const uses = [];
  let rest = text;
  for (;;) {
    const m =
      /^(?:(?:it )?(?:makes|uses) )?(?:(one|two|three|four|five|six) )?((?:[A-Z][\w'-]*(?: (?:of|the|and) (?=[A-Z]))? ?)+)(attacks?\b)?(?: ?(twice|three times))?/.exec(
        rest
      );
    const name = m?.[2].trim();
    if (!name || !known.has(low(name)) || (m[3] && !m[1])) break;
    uses.push({
      use: low(name).replace(/[^a-z0-9]+/g, "-"),
      times: m[4] ? (m[4] === "twice" ? 2 : 3) : (COUNT[m[1]] ?? 1)
    });
    rest = rest.slice(m[0].length).trim();
    const join = /^(?:, and (?:it )?|, |and (?:it )?)(?=makes|uses|one|two|three|four|five|six|[A-Z])/.exec(rest);
    if (!join) break;
    rest = rest.slice(join[0].length);
  }
  return { uses, rest };
}
const SELF = [
  [
    /^‹self› randomly shoots .+? within (\d+) feet of itself \(roll (\d)d(\d+)(; reroll [^)]+)?\)[.:]$/,
    m =>
      m[2] === "1"
        ? {
            steps: [{ table: { die: Number(m[3]), ...(m[4] ? { again: true } : {}) }, rows: [] }],
            use: { range: Number(m[1]) }
          }
        : null
  ],
  [
    /^Trigger: ‹self› is hit by an? (melee )?attack roll(?: while holding a weapon)?\.$/,
    m => ({
      use: {
        trigger: [
          {
            when: "hitBy",
            ...(m[1] ? { if: { weapon: ["melee"] } } : {}),
            ask: "it",
            on: "self",
            ...(/weapon\.$/.test(m[0]) ? { armed: true } : {})
          }
        ]
      }
    })
  ],
  [
    /^Response: ‹self› adds (\d+) to its AC against that attack, possibly causing it to miss\.$/,
    m => ({ steps: [{ guard: Number(m[1]) }] })
  ],
  [
    /^‹self› shape-shifts (?:into|to resemble) (.+?),? or (?:it )?returns to its true form\.$/,
    m => ({ steps: [{ form: m[1] }] })
  ],
  [
    /^(?:‹self›|It) can replace one attack with a use of (?:\(A\) )?(.+?)(?:,? or (?:\(B\) )?(.+?))?\.$/,
    (m, known) => {
      const one = text => {
        const cast = /^Spellcasting to cast ([A-Z][\w' ]+?)(?: \(level (\d) version\))?$/.exec(text);
        return cast
          ? { cast: low(cast[1]), ...(cast[2] ? { level: Number(cast[2]) } : {}) }
          : known.has(low(text))
            ? { use: low(text) }
            : null;
      };
      const any = [m[1], m[2]].filter(Boolean).map(one);
      return any.every(Boolean) ? { use: { swap: 1, swapFor: any } } : null;
    }
  ],
  [
    /^If ‹self› has the Incapacitated condition, it can't use this trait\.$|^It can't use this trait if it has the Incapacitated condition\.$/,
    () => ({ offIf: { selfHas: "incapacitated" } })
  ],
  [
    /^‹self› makes (one|two|three|four|five|six) attacks, using ([^.]+?) in any combination\.$/,
    (m, known) => {
      const any = names(m[2]);
      return any.every(n => known.has(low(n)))
        ? { steps: [{ uses: [{ any: any.map(low), times: COUNT[m[1]] }] }] }
        : null;
    }
  ],
  [
    /^(?:‹self›|It) can replace (one|two|three) attacks? with (?:a|an) (?:use of )?([^.()]+?)(?: attack)?(?: if available)?\.$/,
    (m, known) => (known.has(low(m[2])) ? { use: { swap: COUNT[m[1]], swapFor: low(m[2]) } } : null)
  ],
  [
    /^‹self› (moves|flies|swims|burrows|climbs) up to (half )?its (?:(Fly|Swim|Climb|Burrow) )?Speed( without provoking Opportunity Attacks)?\.$/,
    m => ({
      steps: [{ walk: m[2] ? "half" : "full", ...(m[4] ? { safe: true } : {}), ...(m[3] ? { mode: low(m[3]) } : {}) }]
    })
  ],
  [
    /^‹self› (?:moves|flies) up to (half )?its (?:(Fly|Swim) )?Speed( without provoking Opportunity Attacks)?, and it (makes .+)\.$/,
    (m, known) => {
      const { uses, rest } = plan(m[4], known);
      return uses.length && !rest
        ? { steps: [{ walk: m[1] ? "half" : "full", ...(m[3] ? { safe: true } : {}) }, { uses }] }
        : null;
    }
  ],
  [
    /^‹self› teleports up to (\d+) feet to an unoccupied space it can see\.$/,
    m => ({ steps: [{ teleport: Number(m[1]) }] })
  ],
  [
    /^‹self› jumps up to (\d+) feet by spending (\d+) feet of movement\.$/,
    m => ({ steps: [{ leap: Number(m[1]) }], use: { feet: Number(m[2]) } })
  ],
  [
    /^(?:While in Dim Light or Darkness, )?‹self› takes the ([^.]+?) action\.$/,
    m => {
      const any = names(m[1]).map(low);
      if (!any.every(a => /^(?:dash|disengage|hide|dodge|search)$/.test(a))) return null;
      return {
        steps: [{ take: any }],
        ...(/^While/.test(m[0]) ? { use: { needs: { selfLight: ["dim", "dark"] } } } : {})
      };
    }
  ],
  [
    /^‹self› uses Spellcasting to cast ([A-Z][^.(]+?)(?: on itself)?(?: \(level (\d) version\))?\.$/,
    m => ({
      steps: [{ cast: low(m[1]), ...(m[2] ? { level: Number(m[2]) } : {}) }]
    })
  ],
  [
    /^(?:Failure or Success: )?(?:‹self›|It) can't take this action again until the start of its next turn\.$/,
    () => ({ use: { once: true } })
  ],
  [
    /^‹self› regains (\d+)(?: \((\d+d\d+(?: [+-] \d+)?)\))? Hit Points\.$/,
    m => ({ steps: [{ heal: m[2] ?? m[1], who: "self" }] })
  ]
];
const TRAITS = [
  [/^‹self› (?:explodes|bursts) when it dies\.$/, () => ({ block: "died" })],
  [
    /^‹self› can't regain Hit Points or gain Temporary Hit Points\.$/,
    () => ({ gives: { noHealing: true, noTemporary: true } })
  ],
  [
    /^If damage reduces ‹self› to 0 Hit Points, it makes a Constitution saving throw \(DC (\d+) plus the damage taken\) unless the damage is Radiant or from a Critical Hit\.$/,
    m => ({
      rule: {
        when: "zero",
        if: { not: { any: [{ damage: "radiant" }, { critical: true }] } },
        do: [{ save: { ability: "con", dc: `${m[1]}+taken`, who: "self" } }]
      }
    })
  ],
  [
    /^On a successful save, ‹self› drops to (\d+) Hit Point instead\.$/,
    (m, known, sheet) => {
      const step = sheet.rules.at(-1)?.do[0];
      if (!step?.save) return null;
      step.onSuccess = [{ setHp: Number(m[1]) }];
      return {};
    }
  ],
  [
    new RegExp(
      `^If ‹self› takes (${TYPES}) damage, it has Disadvantage on attack rolls and ability checks until the end of its next turn\\.$`
    ),
    m => ({
      rule: { when: "hurt", if: { damage: [low(m[1])] }, do: [{ give: "shaken", who: "self" }] },
      state: { shaken: { gives: { disadvantage: ["attack", "check"] }, lasts: { turn: "end", next: true } } }
    })
  ],
  [
    /^‹self› has Advantage on saving throws against spells and other magical effects\.$/,
    () => ({ gives: { saveAdvantage: ["magic"] } })
  ],
  [
    /^If ‹self› fails a saving throw, it can choose to succeed instead\.$/,
    () => ({ rule: { when: "saveFailed", ask: "resistance", pay: { resistance: 1 }, do: [{ succeed: true }] } })
  ],
  [
    /^‹self› has Advantage on an attack roll against a creature if at least one of ‹self›'s allies is within (\d+) feet of the creature and the ally doesn't have the Incapacitated condition\.$/,
    m => ({ gives: { attackAdvantage: { helped: Number(m[1]) } } })
  ],
  [
    /^‹self› (?:can )?(?:doesn't|don't) provoke an? Opportunity Attacks? when it flies out of an enemy's reach\.$/,
    () => ({ gives: { slips: "fly" } })
  ],
  [
    /^‹self› can climb difficult surfaces, including along ceilings, without needing to make an ability check\.$/,
    () => ({ gives: { climbsAnywhere: true } })
  ],
  [
    /^While in sunlight, (?:‹self›|it) has Disadvantage on (?:(ability checks and attack rolls|attack rolls and ability checks)|D20 Tests)\.$/,
    m => ({
      gives: { disadvantage: m[1] ? ["attack", "check"] : ["attack", "check", "save"] },
      offIf: { not: { selfLight: "sunlight" } }
    })
  ],
  [
    new RegExp(`^‹self› takes (\\d+) (${TYPES}) damage (?:when|if) it starts its turn in sunlight\\.$`),
    m => ({
      rule: {
        when: "turnStart",
        if: { selfLight: "sunlight" },
        do: [{ damage: { dice: m[1], type: low(m[2]), who: "self" } }]
      }
    })
  ],
  [
    /^‹self› regains (\d+) Hit Points at the start of each of its turns\.$/,
    m => ({ rule: { when: "turnStart", do: [{ heal: Number(m[1]), who: "self" }] } })
  ],
  [
    /^‹self› regains (\d+) Hit Points at the start of each of its turns if it has at least 1 Hit Point\.$/,
    m => ({
      rule: { when: "turnStart", if: { selfAtZero: false }, do: [{ heal: Number(m[1]), who: "self" }] }
    })
  ],
  [
    new RegExp(
      `^If ‹self› takes ([\\w ]+?) damage, this trait doesn't function (?:on|at the start of) (?:‹self›'s|its) next turn\\.$`
    ),
    m => ({
      rule: { when: "hurt", if: { damage: all(m[1], TYPES) }, do: [{ give: "stopped", who: "self" }] },
      unless: "stopped",
      state: { stopped: { lasts: { turn: "end", next: true } } }
    })
  ],
  [
    /^‹self› dies only if it starts its turn with 0 Hit Points and doesn't regenerate\.$/,
    () => ({
      lingers: true,
      rule: { when: "turnStart", if: { selfAtZero: true, selfBears: "stopped" }, do: [{ die: true }] }
    })
  ],
  [
    /^While Bloodied, ‹self› has Advantage on attack rolls\.$/,
    () => ({ gives: { advantage: ["attack"] }, offIf: { not: { selfBloodied: true } } })
  ],
  [
    /^‹self› has Advantage on attack rolls against any creature that doesn't have all its Hit Points\.$/,
    () => ({ gives: { attackAdvantage: { wounded: true } } })
  ],
  [
    new RegExp(
      `^Whenever ‹self› is subjected to (${TYPES}) damage, it regains a number of Hit Points equal to the (?:${TYPES}) damage dealt\\.$`
    ),
    m => ({ gives: { feedsOn: low(m[1]) } })
  ],
  [
    /^‹self› can move through (?:other creatures and objects|creatures and objects) as if they were Difficult Terrain\.$/,
    () => ({ gives: { passes: "difficult" } })
  ],
  [
    new RegExp(`^It takes \\d+ \\((\\d+d\\d+)\\) (${TYPES}) damage if it ends its turn inside an object\\.$`),
    m => ({
      rule: {
        when: "turnEnd",
        if: { insideObject: true },
        do: [{ damage: { dice: m[1], type: low(m[2]), who: "self" } }]
      }
    })
  ],
  [
    new RegExp(
      `^At the end of each of ‹self›'s turns, each creature (of ‹self›'s choice )?in a (\\d+)-foot Emanation originating from (?:‹self›|it) takes ${DAMAGE}\\.$`
    ),
    m => ({
      rule: {
        when: "turnEnd",
        do: [
          {
            each: { shape: "emanation", feet: Number(m[2]) },
            ...(m[1] ? { chosen: true } : {}),
            do: [{ damage: damageOf(m[4], m[5], m[6]) }]
          }
        ]
      }
    })
  ],
  [
    /^‹self›'s Long Jump is up to (\d+) feet and its High Jump is up to (\d+) feet with or without a running start\.$/,
    m => ({ gives: { jumps: [Number(m[1]), Number(m[2])] } })
  ],
  [
    /^‹self› needn't spend extra movement to move a creature it is grappling\.$/,
    () => ({ gives: { dragsFreely: true } })
  ]
];
/* 3 and 4. The sheet, and the account */

const SAVE = new RegExp(
  `^(?:Response:\\s*)?(${ABILITIES}) Saving Throw: DC (\\d+)(?: \\(‹target› succeeds automatically if it is (?:an? )?([^)]+)\\))?(?:, (.+))?\\.$`
);
const SURE = text => {
  const kinds = all(text, KINDS),
    [size] = all(text, SIZES);
  return kinds.length ? { kind: kinds } : size ? { size } : null;
};
const AREA =
  /^(?:each|any) (creature|enemy)(?: of ‹self›'s choice)? in an? (\d+)-foot(?:-(?:long|radius|wide))?,?(?: (\d+)-foot-wide)? (Cone|Line|Emanation|Sphere|Cube)( originating from (?:‹self›|it))?(?: centered on a point (?:‹self›|it) can see)?(?: within (\d+) feet)?$/i;
const ONE = new RegExp(
  `^(?:one|the triggering) (?:creature|target)(?: (?:‹self›|it) can see)?(?: (?:within|in) (\\d+) feet(?: of (?:‹self›|it|itself))?)?(?: (that (?:is willing or that )?has the (?:(?:${CONDITIONS})(?:, (?:or )?| or )?)+ condition))?$`
);
const ATTACK =
  /^(Melee|Ranged|Melee or Ranged) Attack Roll: \+(\d+)(?: \([^)]*\))?, (?:reach (\d+) (?:feet|ft\.?))?(?: or )?(?:range (\d+)(?:\/(\d+))? (?:feet|ft\.?))?$/;

/**
 * @param {{name, text, kind, cost, monster, page}} part
 * @param {string[]} siblings  Names of the other things this monster has
 */
export function translate(part, siblings = []) {
  const known = new Set(siblings.map(n => low(n.replace(/\s*\([^)]*\)/g, "")))),
    lines = [],
    sheet = { rule: 1, from: ["MM", part.page], uses: {}, states: {}, rules: [] };
  const use = { cost: part.cost === "legendary" ? "free" : part.cost || "free", steps: [] };
  if (part.cost === "legendary") Object.assign(use, { pay: { legendary: 1 }, needs: { ownTurn: false } });
  const recharge = /\(Recharge (\d)/.exec(part.name),
    daily = /\((\d+)\/Day/.exec(part.name);
  // "Bite (Wolf or Hybrid Form Only)"
  const forms = /\(([^)]+?) Form Only\)/.exec(part.name);
  if (forms) use.needs = { ...use.needs, selfForm: names(low(forms[1])) };
  if (recharge) use.recharge = Number(recharge[1]);
  if (daily) use.pay = { ...use.pay, daily: 1 };
  /** Where the effects of the next sentence go: a list of steps. And the state that "While Poisoned" speaks of. */
  let into = use.steps,
    save = null,
    state = null,
    home = use.steps,
    given = null;
  const put = (found, cond, list) => {
    const giving = found.filter(e => e.gives || e.escape || e.again);
    for (const e of found) if (e.step) list.push(cond ? { ...e.step, if: cond } : e.step);
    if (!giving.length) return true;
    if (!state && giving.every(e => e.again)) return false;
    // "While Poisoned, the target …": more of the state that is there already.
    if (cond?.while || giving.every(e => e.again || (e.lasts?.along && state))) {
      if (!state) return false;
      if (cond?.while && !state.gives.conditions?.includes(cond.while)) return false;
    }
    const joined = cond?.while || (state && giving.every(e => e.again || e.lasts?.along));
    if (!joined) {
      // Different times are different states.
      const id = `${idFor(giving, state)}${Object.keys(sheet.states).length ? Object.keys(sheet.states).length + 1 : ""}`;
      state = sheet.states[id] = { gives: {} };
      list.push(cond ? { give: id, if: cond } : { give: id });
    }
    const times = new Set(giving.filter(e => e.lasts && !e.lasts.along).map(e => JSON.stringify(e.lasts)));
    if (times.size > 1) return false;
    for (const e of giving) {
      for (const [k, v] of Object.entries(e.gives ?? {}))
        state.gives[k] = Array.isArray(v) ? [...new Set([...(state.gives[k] ?? []), ...v])] : v;
      if (e.escape) state.escape = e.escape;
      if (e.limbs) {
        // Each claw holds one creature.
        const giver = list.findLast(x => sheet.states[x.give] === state);
        giver.if = { ...giver.if, bearersBelow: [giver.give, e.limbs], not: { bears: giver.give } };
      }
      // The Rules Glossary, not this text: a grapple ends when the grappler is Incapacitated.
      if (e.escape && state.gives.conditions?.includes("grappled") && !state.rules)
        state.rules = [{ when: ["incapacitated", "died"], who: "source", do: [{ end: "this" }] }];
      if (e.wakes) (state.rules ??= []).push({ when: "hurt", do: [{ end: "this" }] });
      if (e.sourceUp) (state.rules ??= []).push({ when: "incapacitated", who: "source", do: [{ end: "this" }] });
      if (e.lasts && !e.lasts.along) state.lasts = { ...state.lasts, ...e.lasts };
      if (e.again) {
        if (!save) return false;
        const { ability, dc } = save,
          again = { save: { ability, dc, who: "self" }, onSuccess: [{ end: "this" }] };
        (state.rules ??= []).push({ when: "turnEnd", ...(e.again === "next" ? { after: "next" } : {}), do: [again] });
      }
    }
    return true;
  };
  const line = (text, state_, left = "") => lines.push({ text, state: state_, ...(left ? { left } : {}) });

  for (const text of sentences(part.text)) {
    const s = withNames(text, part.monster);
    if (STORY.test(text)) {
      line(text, "story");
      continue;
    }
    // "3: Fear Ray." opens the next row of a table of effects.
    const row = /^(\d+): [A-Z][\w' ]+\.$/.exec(s);
    if (row) {
      let step = use.steps.find(x => x.table);
      if (!step) use.steps.push((step = { table: { die: 0 }, rows: [] }));
      step.table.die = Number(row[1]);
      step.rows.push((home = []));
      [into, save, state, given] = [home, null, null, null];
      line(text, "understood");
      continue;
    }
    // Attack and save lines
    const attack = ATTACK.exec(s.replace(/\.$/, ""));
    if (attack) {
      const weapon = attack[1] === "Ranged" ? ["ranged"] : attack[1] === "Melee" ? ["melee"] : ["melee", "ranged"],
        step = {
          attack: { bonus: Number(attack[2]), ...(attack[3] ? { reach: Number(attack[3]) } : {}), weapon },
          damage: [],
          onHit: []
        };
      if (attack[4]) step.attack.range = Number(attack[4]);
      if (attack[5]) step.attack.long = Number(attack[5]);
      use.steps.push(step);
      into = step;
      line(text, "understood");
      continue;
    }
    const saves = SAVE.exec(s);
    if (saves) {
      save = { ability: ABILITY[saves[1]], dc: Number(saves[2]) };
      const step = {
          save: { ...save, ...(saves[3] ? { succeeds: SURE(saves[3]) } : {}) },
          ...(given ? { if: given } : {})
        },
        who = saves[4] ?? "",
        area = AREA.exec(who),
        one = ONE.exec(who);
      if (area)
        home.push({
          each: { shape: low(area[4]), feet: Number(area[2]), ...(area[1] === "enemy" ? { foes: true } : {}) },
          do: [step]
        });
      else (into.attack ? into.onHit : home).push(step);
      if (one?.[1]) use.range = Number(one[1]);
      if (one?.[2]) {
        const has = { has: all(one[2], CONDITIONS).map(low) };
        use.needs = { ...use.needs, ...(/willing/.test(one[2]) ? { any: [has, { scene: "willing" }] } : has) };
      }
      into = step;
      line(text, !who || area || one ? "understood" : "partly", !who || area || one ? "" : who);
      continue;
    }
    // The results of a save, or of a hit
    if (given && into.save) given = null;
    const branch = /^(Hit|First Failure|Second Failure|Failure|Success|Failure or Success): (.+)$/.exec(s);
    const self = !branch && [...SELF, ...(part.kind === "trait" || !part.cost ? TRAITS : [])];
    const made = self && self.reduce((got, [p, f]) => got ?? (p.exec(s) ? f(p.exec(s), known, sheet) : null), null);
    if (made || (branch?.[1] === "Failure or Success" && /can't take this action again/.test(s))) {
      const m = made ?? { use: { once: true } };
      if (m.steps) use.steps.push(...m.steps);
      if (m.use) Object.assign(use, m.use, m.use.needs ? { needs: { ...use.needs, ...m.use.needs } } : {});
      // "This trait doesn't function": all that it does by now.
      if (m.unless) for (const r of sheet.rules) r.if = { ...r.if, not: { selfBears: m.unless } };
      if (m.rule) sheet.rules.push(m.rule);
      if (m.offIf && !m.gives) {
        const off = Object.values(sheet.states).filter(x => x.always);
        if (!off.length) {
          line(text, "unknown", s);
          continue;
        }
        for (const x of off) x.offIf = m.offIf;
      }
      if (m.block) sheet.rules.push({ when: m.block, do: (home = []) });
      if (m.state) Object.assign(sheet.states, m.state);
      if (m.lingers) sheet.lingers = true;
      if (m.gives)
        sheet.states[`always${Object.keys(sheet.states).length || ""}`] = {
          always: true,
          gives: m.gives,
          ...(m.offIf ? { offIf: m.offIf } : {})
        };
      line(text, "understood");
      continue;
    }
    if (!branch && /^‹self› makes |^‹self› uses /.test(s)) {
      const { uses, rest } = plan(s.replace(/^‹self› /, "").replace(/\.$/, ""), known);
      if (uses.length) use.steps.push({ uses });
      line(text, uses.length ? (rest ? "partly" : "understood") : "unknown", rest);
      continue;
    }
    let body = s,
      list = null;
    if (branch) {
      body = branch[2];
      const which = branch[1];
      if (which === "Hit") list = into.attack ? into.onHit : null;
      else if (into.save) {
        if (which === "Success" && /^Half damage(?: only)?\.$/.test(body)) {
          const hurt = (into.onFail ?? []).filter(x => x.damage);
          into.onSuccess = hurt.map(x => ({ damage: { ...x.damage, half: true } }));
          line(text, hurt.length ? "understood" : "unknown", hurt.length ? "" : body);
          continue;
        }
        const key = {
          Failure: "onFail",
          "First Failure": "onFail",
          Success: "onSuccess",
          "Failure or Success": "always"
        }[which];
        if (key) list = into[key] ??= [];
        else {
          // The second failure belongs to the save that the state of the first one makes.
          const again = state?.rules?.find(r => r.do[0].save)?.do[0];
          if (again) list = again.onFail = [{ end: "this" }];
        }
      }
      if (!list) {
        line(text, "unknown", body);
        continue;
      }
      into.last = list;
      state = null;
      given = null;
    }
    list ??= into.last ?? (into.attack ? into.onHit : null);
    const auto = /^After (\d+) (minute|hour)s?, it succeeds automatically\.$/.exec(body);
    if (auto && state?.rules) {
      state.lasts = { ...state.lasts, seconds: auto[1] * SECONDS[auto[2]] };
      line(text, "understood");
      continue;
    }
    // What a ray that takes the last Hit Points does besides.
    const slain =
      /^(?:If ‹target› is a creature and this damage reduces it to 0 Hit Points, it (disintegrates into dust)|‹target› dies if the ray reduces it to 0 Hit Points)\.$/.exec(
        body
      );
    const hurts = slain && into.onFail?.find(x => x.damage);
    if (hurts) {
      for (const x of [...into.onFail, ...(into.onSuccess ?? [])])
        if (x.damage) x.damage.slays = slain[1] ? "dust" : "dead";
      line(text, "understood");
      continue;
    }
    const carried = /^‹self› moves ‹target› up to (\d+) feet in any direction\.$/.exec(body);
    if (carried && list) {
      list.push({ carry: Number(carried[1]) });
      line(text, "understood");
      continue;
    }
    const lasting = /^This effect lasts (.+)\.$/.exec(body),
      time = lasting && DURATIONS.map(([p, f]) => p.exec(lasting[1]) && f(p.exec(lasting[1]))).find(Boolean);
    if (time && state) {
      state.lasts = { ...state.lasts, ...time };
      line(text, "understood");
      continue;
    }
    if (
      /^(?:‹target›|It) repeats the save at the end of each of its turns, ending the effect on itself on a success\.$/.test(
        body
      ) &&
      state &&
      save
    ) {
      put([{ again: "each" }], null, list ?? []);
      line(text, "understood");
      continue;
    }
    const wake =
      /^(?:This effect ends for ‹target›|The condition ends) if (?:it|‹target›) takes damage( or a creature within 5 feet of it takes an action to wake it)?\.$/.exec(
        body
      );
    if (wake && state) {
      (state.rules ??= []).push({ when: "hurt", do: [{ end: "this" }] });
      if (wake[1])
        sheet.uses.wake = {
          cost: "action",
          range: 5,
          by: "anybody",
          steps: [{ end: Object.keys(sheet.states).find(k => sheet.states[k] === state) }]
        };
      line(text, "understood");
      continue;
    }
    let { cond, rest: clause } = conditional(body);
    if (/^it is subjected to the following effects?\.$/.test(clause) && cond) {
      given = cond;
      line(text, "understood");
      continue;
    }
    if (given && !cond?.while) cond = { ...given, ...cond };
    // "7 damage, or 10 damage if it is Bloodied": the one or the other.
    const other =
      branch?.[1] === "Hit" &&
      new RegExp(`^${DAMAGE}(, or|, plus) ${DAMAGE} if (‹self› is Bloodied|the attack roll had Advantage)\\.$`).exec(
        clause
      );
    if (other && into.attack) {
      const when = /Bloodied/.test(other[10]) ? { selfBloodied: true } : { rolledWith: "advantage" },
        [first, second] = [damageOf(other[2], other[3], other[4]), damageOf(other[7], other[8], other[9])];
      into.damage.push(other[5] === ", or" ? { ...first, if: { not: when } } : first, { ...second, if: when });
      line(text, "understood");
      continue;
    }
    const { found, rest } = list ? effectsOf(clause) : { found: [], rest: clause };
    // The damage of a hit is one blow, and belongs to the attack itself.
    if (branch?.[1] === "Hit")
      for (const e of [...found])
        if (e.step?.damage) {
          into.damage.push(e.step.damage);
          found.splice(found.indexOf(e), 1);
        }
    const some = found.length > 0 || (branch?.[1] === "Hit" && into.damage.length > 0);
    // Half of a sentence is not put on the sheet as if it were the whole.
    const ok = !rest && some && put(found, cond, list);
    line(text, ok ? "understood" : some ? "partly" : "unknown", ok ? "" : rest || clause);
  }
  // Two kinds of damage and something that counts one of them: a single blow.
  const oneBlow = steps => {
    const at = steps.findIndex(x => x.lowerMaximum);
    if (at < 0) return;
    const blows = steps.filter(x => x.damage),
      then = steps.slice(at).filter(x => !x.damage),
      [{ counts }] = then;
    delete then[0].counts;
    steps.splice(0, steps.length, ...(blows.length ? [{ blow: blows.map(x => x.damage), counts, then }] : then));
  };
  for (const step of use.steps) if (step.onFail) oneBlow(step.onFail);
  const tidy = o => {
    if (Array.isArray(o)) return o.map(tidy);
    if (!o || typeof o !== "object") return o;
    return Object.fromEntries(
      Object.entries(o)
        .filter(
          ([k, v]) => k !== "last" && !(Array.isArray(v) && !v.length && ["onHit", "damage", "onSuccess"].includes(k))
        )
        .map(([k, v]) => [k, tidy(v)])
    );
  };
  if (use.steps.length || use.once) sheet.uses.use = use;
  for (const key of ["uses", "states", "rules"]) if (!Object.keys(sheet[key]).length) delete sheet[key];
  return { sheet: tidy(sheet), lines };
}
function idFor(giving) {
  const { gives = {} } = giving.find(e => e.gives) ?? {};
  return (
    gives.conditions?.[0] ??
    { halfSpeed: "slowed", slower: "slowed", noHealing: "unhealing", cursed: "cursed" }[Object.keys(gives)[0]] ??
    "hindered"
  );
}
