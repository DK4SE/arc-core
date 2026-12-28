/**
 * What the text of an attack or a save asks for before its conditions count: a size, a charge, a kind of creature,
 * a save after the hit, a second failure. Pure: text in, plain data out. What it does not understand it leaves out,
 * and then the item's own data decide.
 */
import { SIZES } from "./conditions.mjs";
import { strip } from "./reader.mjs";

const NAMES =
  "blinded|charmed|cursed|deafened|frightened|grappled|incapacitated|invisible|paralyzed|petrified|poisoned|prone|restrained|stunned|unconscious";
export const DAMAGE =
  "acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder";
const SIZE = { tiny: "tiny", small: "sm", medium: "med", large: "lg", huge: "huge", gargantuan: "grg" };
const TYPES =
  "aberration|beast|celestial|construct|dragon|elemental|fey|fiend|giant|humanoid|monstrosity|ooze|plant|undead";
const ABILITIES = "strength|dexterity|constitution|intelligence|wisdom|charisma";
const list = text =>
  text
    .toLowerCase()
    .split(/,|\bor\b|\bnor\b|\band\b/)
    .map(s => s.replace(/\b(?:an?|the)\b/g, "").trim())
    .filter(Boolean);

/**
 * Put values in place of dnd5e's lookups, such as [[lookup @target.affects.special activity=abc]]{word}.
 * `value(path, activityId)` gives the value, or nothing: then the word after it stays.
 */
export const fillLookups = (html, value) =>
  (html ?? "")
    // [[/damage average activity=abc]] names dice that are written somewhere else.
    .replace(
      /\[\[\/(?:damage|heal(?:ing)?)[^\]]*\bactivity=(\w+)[^\]]*\]\]/g,
      (whole, id) => value("dice", id) ?? whole
    )
    .replace(/\[\[lookup @([\w.]+)([^\]]*)\]\](?:\{([^}]*)\})?/g, (_, path, rest, word) => {
      const id = /activity=(\w+)/.exec(rest)?.[1],
        found = value(path, id) ?? word ?? "";
      // The save keeps the name of its activity, to be found again.
      return path.startsWith("save.dc") && id ? `${found} «${id}»` : String(found);
    });

/** "If the target is a Large or smaller creature and …": what has to be true. Null when nothing is asked. */
export function demandOf(condition) {
  if (!condition) return null;
  const text = condition.toLowerCase(),
    demand = {};
  const size = /\b(tiny|small|medium|large|huge) or smaller\b/.exec(text),
    charge = /moved (?:at least )?(\d+)\+? ?(?:feet|ft\.?)(?: or more)? straight/.exec(text),
    not = /non-(\w+)/.exec(text) ?? /(?:isn't|is not|other than) (.+?)(?= creature|,|$)/.exec(text),
    only = new RegExp(`\\bis an? (${TYPES})\\b`).exec(text),
    has = new RegExp(`target (?:already )?(?:has the|is) (${NAMES})\\b`).exec(text);
  if (size) demand.maxSize = SIZE[size[1]];
  if (charge) demand.charge = Number(charge[1]);
  if (not) demand.not = list(not[1]);
  if (only) demand.only = only[1];
  if (has) demand.has = has[1];
  if (/\breduced to 0 hit points|\breduces (?:it|the target|the creature) to 0 hit points/.test(text))
    demand.dropped = true;
  const weak = /has (\d+) hit points or fewer/.exec(text);
  if (weak) demand.maxHp = Number(weak[1]);
  if (/\bhad advantage on the attack\b/.test(text)) demand.advantage = true;
  return Object.keys(demand).length ? demand : null;
}
/** When it ends, if the sentence says so in turns or in time. */
function lengthOf(sentence) {
  const turn =
      /(?:until|before) the (start|end) of (its|the target's|the creature's|your|the [\w -]+?(?:'s'?)?) next turn/i.exec(
        sentence
      ),
    time = /\b(?:for|effects? lasts?) (\d+) (minute|hour|day)s?\b/i.exec(sentence),
    // Of the very turn it is having: the gaze of a chain devil.
    now = /\buntil the end of (?:(?:its|the target's|the creature's) (?:current )?|the current )turn\b/i.test(sentence);
  if (/\buntil your next turn\b/i.test(sentence)) return { until: "sourceStart" };
  if (turn) {
    const whose = /^(its|the target's|the creature's)$/i.test(turn[2]) ? "target" : "source";
    return { until: whose + (turn[1].toLowerCase() === "start" ? "Start" : "End") };
  }
  if (now) return { until: "turnEnd" };
  if (/\buntil the song ends\b/i.test(sentence)) return { endless: true };
  return time ? { seconds: Number(time[1]) * { minute: 60, hour: 3600, day: 86400 }[time[2].toLowerCase()] } : {};
}

/** What a sentence does to its target besides damage and conditions. */
const MARKS = {
  noHealing: /can't regain (?:any )?hit points/i,
  still: /speed (?:is|becomes|is reduced to|reduced to) 0\b/i,
  halved: /speed is (?:halved|reduced by half)/i,
  noReactions: /can't (?:take|make|use) (?:any )?(?:bonus actions (?:or|and) )?reactions?\b/i,
  noBonus: /can't (?:take|make|use) (?:any )?(?:reactions (?:or|and) )?bonus actions/i,
  noOpportunity: /can't (?:make|take) (?:any )?opportunity attacks/i,
  disadvantage: /disadvantage on (?:the|its) next attack roll/i,
  advantage: /next attack roll (?:made )?against (?:(?:the|this) target|it)\b.*\badvantage/i,
  weakened: /disadvantage on (?:(?:ability checks|saving throws),? and )?(?:all )?(?:attack rolls|d20 tests)/i,
  exposed:
    /(?<!next )attack rolls (?:made )?against (?:the target|the creature|it) (?:have|has|are made with) advantage/i,
  oneAction: /can take (?:either )?(?:only )?(?:an|one) action or (?:a|one) bonus action[^.]*\bnot both\b/i
};
/** Dice of a text: "3 (1d6)", "24 (damage 7d6 type=poison)". */
const DICE = "\\(?(?:damage |r |roll )?(\\d+d\\d+(?: ?[+-] ?\\d+)?)[^)a-z]*(?:type=\\w+)?[^)]*\\)?";
const abilitiesIn = text => ABILITIES.split("|").filter(a => new RegExp(`\\b${a}\\b`, "i").test(text));
const short = names => names.map(a => a.slice(0, 3));
/** Marks that say more than yes or no. */
function measured(sentence, friendly) {
  const marks = {};
  const slower =
    /speed (?:decreases|is (?:reduced|decreased)) by (\d+) (?:feet|ft)/i.exec(sentence) ??
    /reduces? (?:the target's|its) speed by (\d+) (?:feet|ft)/i.exec(sentence);
  if (slower) marks.slower = Number(slower[1]);
  // "Disadvantage on Strength-based attack rolls, Strength checks, and Strength saving throws"
  const listed = new RegExp(
    `disadvantage on ((?:(${ABILITIES})(?:-based)? (?:attack rolls|(?:ability )?checks|saving throws)(?:,? and |, )?){2,})`,
    "i"
  ).exec(sentence);
  const worse = /disadvantage on ([^.]*?)(saving throws|ability checks|checks|d20 tests)/i.exec(sentence);
  if (/disadvantage on [^.]*maintain (?:its )?concentration/i.test(sentence))
    marks.burden = { kinds: ["concentration"], abilities: [] };
  else if (listed && abilitiesIn(listed[1]).length === 1)
    marks.burden = {
      kinds: Object.entries({ save: /saving/i, check: /check/i, attack: /attack/i }).flatMap(([kind, said]) =>
        said.test(listed[1]) ? [kind] : []
      ),
      abilities: short(abilitiesIn(listed[1]))
    };
  else if (worse) {
    const all = short(abilitiesIn(worse[1])),
      kinds = /d20 tests/i.test(worse[2]) ? ["save", "check", "attack"] : [/saving/i.test(worse[2]) ? "save" : "check"];
    // "Perception checks" speaks of a skill, not of an ability.
    if (all.length || !/\w{4,} (?:\([\w ]*\) )?$/.test(worse[1].replace(/\b(?:rolls|and|all|any)\b/gi, "")))
      marks.burden = { kinds, abilities: all };
  }
  const armor =
    /(?:[-−–](\d+) penalty to (?:its )?(?:ac|armor class))|(?:(?:ac|armor class) (?:decreases|is reduced|is decreased) by (\d+))/i.exec(
      sentence
    );
  if (armor) marks.ac = Number(armor[1] ?? armor[2]);
  const guarded = /\bits (?:ac|armor class) increases by (\d+)/i.exec(sentence);
  if (guarded && friendly) marks.guarded = Number(guarded[1]);
  // "The targets have Advantage on attack rolls and saving throws", "it gains 10 Temporary Hit Points and has Advantage …"
  const favoured =
    /(?:\btargets? (?:has|have|gains?)|\bgains? [^.]*\band (?:has|gains?)|\bally [^.]*\bgains?) advantage on ([^.]*)/i.exec(
      sentence
    )?.[1];
  if (favoured && friendly && !/^(?:the|its) next\b/i.test(favoured)) {
    const attack = /attack rolls|d20 tests/i.test(favoured),
      save = /saving throws|d20 tests/i.test(favoured);
    if (attack || save) marks.favoured = { attack, save };
  }
  const less =
    new RegExp(`subtracts? (?:\\d+ )?${DICE} from ([^.]*)`, "i").exec(sentence) ??
    new RegExp(`rolls? ${DICE} whenever it makes ([^.]*?) and subtracts the number`, "i").exec(sentence);
  if (less) {
    const on = Object.entries({
      attack: /attack|d20/i,
      save: /saving|d20/i,
      check: /check|d20/i,
      damage: /damage roll/i
    })
      .filter(([, pattern]) => pattern.test(less[2]))
      .map(([kind]) => kind);
    if (on.length) marks.minus = { dice: less[1], on };
  }
  return marks;
}
/** "It takes 5 (1d10) Fire damage at the start of each of its turns", or of each of the turns of what has swallowed it. */
function ongoingOf(whole) {
  // "… takes 21 (6d6) Force damage at the start of each of its turns, is suffocating, and repeats the save …"
  const sentence = whole.replace(/,? and repeats the sav.*$/is, "");
  const own = /\bat the (start|end) of (?:each of )?(?:its|the target's|the creature's) (?:next )?turns?\b/i.exec(
      sentence
    ),
    theirs = own ? null : /\bat the (start|end) of each of [\w' -]{2,60}['’]s? turns\b/i.exec(sentence),
    when = own ?? theirs,
    hurt = new RegExp(`\\b(?:takes?|loses?) (?:an extra )?(?:\\d+ )?${DICE} ?(${DAMAGE})?`, "i").exec(sentence);
  if (!when || !hurt || /\brepeat|\bsav(?:e|ing)\b/i.test(sentence)) return null;
  // A wound that bleeds: Hit Points are lost, and nothing reduces that.
  if (/\bloses?\b[^.]*\bhit points\b/i.test(sentence)) {
    const other = theirs ? { theirs: true } : {};
    return { formula: hurt[1], when: when[1].toLowerCase(), ...other };
  }
  const type = hurt[2] ?? new RegExp(`type=(${DAMAGE})`, "i").exec(sentence)?.[1];
  if (!type) return null;
  // Acid and Fire in the stomach of a remorhaz.
  const more = new RegExp(`^[^.]*?\\bplus (?:\\d+ )?${DICE} ?(${DAMAGE})?`, "i").exec(sentence.slice(hurt.index)),
    second = more && (more[2] ?? new RegExp(`type=(${DAMAGE})`, "i").exec(more[0].split(/\bplus\b/i).at(-1))?.[1]);
  return {
    formula: hurt[1],
    type: type.toLowerCase(),
    when: when[1].toLowerCase(),
    ...(theirs ? { theirs: true } : {}),
    ...(second ? { more: { formula: more[1], type: second.toLowerCase() } } : {})
  };
}
/** Those marks, each with its number of feet or `true`. Without an end nobody would know when to take them away. */
function marksOf(sentence, timed, friendly) {
  const marks = {};
  if (timed) {
    for (const [mark, pattern] of Object.entries(MARKS)) if (pattern.test(sentence)) marks[mark] = true;
    if (/can't move\b(?! away| closer| or| to)/i.test(sentence)) marks.still = true;
    Object.assign(marks, measured(sentence, friendly));
  }
  const ongoing = ongoingOf(sentence);
  if (ongoing) marks.ongoing = ongoing;
  if (/\bcan't cast spells with a verbal component/i.test(sentence)) marks.mute = true;
  const rest = /\bgains? no benefits? from finishing (?:an? )?(short or long|long or short|short|long) rests?\b/i.exec(
    sentence
  );
  if (rest) marks.restless = ["short", "long"].filter(kind => rest[1].toLowerCase().includes(kind));
  // Swallowed: the jaws let go of it.
  if (/\b(?:no longer|isn't) grappled\b|\bthe grappled conditions? ends?\b/i.test(sentence)) marks.freed = true;
  // "By an amount equal to the Necrotic damage taken": the amount is known once the damage is dealt.
  const amount = new RegExp(`equal to (?:the |that )?(?:(${DAMAGE}) )?(?:damage|amount)`, "i").exec(sentence),
    kind = amount?.[1]?.toLowerCase() ?? "any";
  if (amount && /hit point maximum (?:decreases|is (?:reduced|decreased)) by/i.test(sentence)) marks.maximum = kind;
  // "The target's Hit Point maximum decreases by 14 (4d6)." Every 24 hours is another matter.
  const drops = new RegExp(`hit point maximum decreases by (?:\\d+ )?${DICE}`, "i").exec(sentence);
  if (drops && !/\b24 hours\b|\bsubsequent failures?\b/i.test(sentence)) marks.maximum = { dice: drops[1] };
  if (amount && /(?<!target )(?<!can't )regains? (?:a number of )?hit points equal to/i.test(sentence))
    marks.feeds = kind;
  if (
    /\bdies\b[^.]*\b(?:if|when)\b[^.]*\breduce[sd]? (?:it |the target |the creature )?to 0\b/i.test(sentence) ||
    /\breduces? (?:it|the target|the creature) to 0 hit points\b[^.]*\bdies\b/i.test(sentence)
  )
    marks.slain = true;
  if (
    /\bnonmagical (?:metal )?armor\b[^.]*\btakes? an? (?:permanent and )?(?:cumulative )?[-−–]1 penalty to the ac/i.test(
      sentence
    )
  )
    marks.corroded = true;
  if (/\bobject takes an? [-−–]1 penalty to the ac it offers\b/i.test(sentence)) marks.rusted = true;
  // "The target dies, and the wisp regains 10 (3d6) Hit Points."
  const fed = new RegExp(`\\band the (?!target|creature)[\\w' -]{2,40}? regains (?:\\d+ )?${DICE}`, "i").exec(sentence);
  if (fed) marks.feeds = { dice: fed[1] };
  const drained = new RegExp(`\\b(${ABILITIES}) score (?:decreases|is reduced) by (?:\\d+ )?${DICE}`, "i").exec(
    sentence
  );
  if (drained) marks.drained = { ability: drained[1].slice(0, 3).toLowerCase(), dice: drained[2] };
  if (
    /\b(?:monster|(?:^|and )the [\w' -]+|, the [\w' -]+|it) attaches (?:itself )?to (?:it|the target)\b/i.test(sentence)
  )
    marks.attached = true;
  const tired = /gains? (?:(\d+|one|two|three|an?) )?(?:levels? of )?exhaustion\b/i.exec(sentence);
  if (tired) marks.exhaustion = Number(tired[1]) || { two: 2, three: 3 }[tired[1]?.toLowerCase()] || 1;
  const moved =
    /(?:target|creature|it) is (push|pull)ed (?:up to )?(\d+) (?:feet|ft)/i.exec(sentence) ??
    /\bor be (push|pull)ed (?:up to )?(\d+) (?:feet|ft)/i.exec(sentence) ??
    /\b(push|pull)(?:e?s)? (?:the target|it) (?:up to )?(\d+) (?:feet|ft)/i.exec(sentence) ??
    /\b(pull)s\b[^.]*?\bup to (\d+) (?:feet|ft)[^.]*?\bstraight toward (?:it|the)/i.exec(sentence);
  if (moved) marks.push = Number(moved[2]) * (moved[1].toLowerCase() === "pull" ? -1 : 1);
  return marks;
}

/** "It can't be Charmed or Frightened", "a creature that is Poisoned": nothing here is given to the target. */
const TAKEN = new RegExp(
  `\\bunless [^.]*|\\bcan't benefit from [^.]*|\\bis invisible to [^.]*|\\bimmun(?:e|ity) to [^.]*|\\bceases? to (?:be|have)\\b.*?(?=[.;]|, and |$)|\\bthis (?!target|creature)[\\w' -]+ is cursed\\b|\\bthe grappled conditions? ends?\\b|\\bno longer (?:is |has )?(?:the )?(?:${NAMES})\\b|(?:\\b(?:can't|cannot|not)|n't) (?:be|have|gain)\\b.*?(?=[.;]| until | while |, and |$)|\\b(?:(?:that|who)|if [^.,;]{1,40}?) (?:is|has|are|have)(?: the)? (?:${NAMES})\\b`,
  "gi"
);
const GIVES = new RegExp(
  `(?<!\\bif (?:the target|it) )\\b(?:(?:has|have|gains?) the|is|are|be|becomes?|becoming|knocked|falls?)(?: also| magically| instantly)? (${NAMES})\\b((?:,? (?:and|has|is|the|also|knocked))*,? (?:${NAMES})\\b)*`,
  "gi"
);
const MORE = new RegExp(`\\b(?:and|or|the) (${NAMES}) condition`, "gi");
const NAMED = new RegExp(`\\b(?:${NAMES})\\b`, "gi");
/** "… or until the beholder has the Incapacitated condition": that is about whoever holds it, not about the target. */
const WHILE_ABLE = /,? (?:or )?until the (?!target\b|creature\b)[\w' -]+? has the incapacitated condition/gi;
/** The conditions a sentence gives. "Grappled (escape DC 13) and Restrained" gives both. */
function given(sentence) {
  const text = sentence
      .replace(WHILE_ABLE, "")
      .replace(TAKEN, "")
      .replace(/ ?\([^)]*\)/g, ""),
    found = [...text.matchAll(GIVES)].flatMap(m => m[0].match(NAMED)).concat([...text.matchAll(MORE)].map(m => m[1]));
  if (/\bhas total cover against\b/i.test(text)) found.push("coverTotal");
  if (/\bis suffocating\b|\bunable to breathe\b|\bcan't breathe\b|\bat risk of suffocati/i.test(text))
    found.push("suffocation");
  // Fire Bolt sets fire to what nobody wears or carries, not to whom it hits.
  if (!/\bobjects?\b/i.test(text) && /\b(?:starts? burning|catch(?:es)? fire|ignites?\b)/i.test(text))
    found.push("burning");
  return [...new Set(found.map(name => (name === "coverTotal" ? name : name.toLowerCase())))];
}

const COUNTS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** "From one of two pincers": how many creatures it can hold like that, each with one of them. */
function limbsOf(sentence) {
  const [, all, count, name] =
    /\bfrom (?:(both|all)|one) of (?:(?:its|the [^ ]+) )?(\w+)(?: (\w+))?/i.exec(sentence) ?? [];
  if (all) return { count: 1, name: "limbs" };
  const number = COUNTS.indexOf(count?.toLowerCase());
  return number > 0 ? { count: number, name: name ?? "limbs" } : null;
}

/** "Petrified, instead of Restrained, for 24 hours": what it is not goes away, and the time stays. */
const INSTEAD_OF = new RegExp(`,? \\binstead of the (?:${NAMES}) condition\\b,?|\\binstead of\\b.*`, "is");

/** One sentence that gives conditions, or null. */
function clauseOf(whole, outside = {}) {
  // It has just been swallowed: this is what being swallowed means.
  const attached = /^while (?:attached|the [\w' -]+ is attached),/i.test(whole),
    begun = whole.replace(/^instead, (?=at the (?:start|end) of each of )/i, ""),
    drains = begun !== whole,
    sentence = begun.replace(
      /^while (?:swallowed|engulfed|grafted|attached|in the whirlwind|the [\w' -]+ is attached),\s*/i,
      ""
    );
  // The cloaker and the rug: half of what hurts them hurts whoever they hold.
  if (/\bhalves the damage it takes\b.*\bthe target takes the same amount\b/i.test(sentence)) {
    const along = /\bgrappling the target\b/i.test(sentence) ? { along: "grappled" } : {};
    return { statuses: [], marks: { shares: true }, ...along, demand: null, escape: null };
  }
  // "If the cursed target drops to 0 Hit Points, it instead becomes a Werewolf under the DM's control and has 10 Hit Points."
  const reborn =
    /^if the cursed (?:target|creature) drops to 0 hit points, it instead becomes an? ([\w' -]+?) under [^.]*?\bhas (\d+) hit points\b/i.exec(
      sentence
    );
  if (reborn) {
    const marks = { reborn: { as: reborn[1], hp: Number(reborn[2]) } };
    return { statuses: [], marks, along: "cursed", demand: null, escape: null };
  }
  // "While Poisoned, the target has the Unconscious condition": it comes and goes with the other one.
  const lead = new RegExp(
    `^(?:while (?:the target is |it is |(?:it|the target) has the |(?=cursed\\b))?(${NAMES})(?: condition)?(?: in this way| by [\\w' -]+)?|until (?:this|the) (poison|effect|condition|grapple|curse) ends),`,
    "i"
  ).exec(sentence);
  // "At the start of each of its turns, the Restrained target takes 21 (6d6) Thunder damage."
  const suffers = new RegExp(
    `^at the (?:start|end) of each of its turns, the (${NAMES}) (?:target|creature)\\b`,
    "i"
  ).exec(sentence);
  // "The cursed target can't regain hit points."
  const marked = new RegExp(`^the (${NAMES}) (?:target|creature) (?:can't|is|has)\\b`, "i").exec(sentence);
  // "… the target is also Unconscious while Poisoned in this way", unless the same sentence poisons it.
  const after = new RegExp(` while (${NAMES})(?: in this way)?\\.?$`, "i").exec(sentence),
    behind = after && !given(sentence.slice(0, after.index)).includes(after[1].toLowerCase()) ? after : null;
  // "The target can't take Reactions until the curse ends."
  const cursed =
    / until (?:the|this) curse ends\.?$/i.test(sentence) && !given(sentence).includes("cursed") ? "cursed" : null;
  const along =
    (lead ?? suffers ?? marked ?? behind)?.[1]?.toLowerCase() ??
    cursed ??
    (lead ? ({ grapple: "grappled", curse: "cursed" }[lead[2].toLowerCase()] ?? "it") : null);
  // These speak of another moment than the hit itself: "If the worm takes 30 damage", "If the worm dies".
  if (/^if (?!the (?:target|creature)\b|it\b)[^,]*?\b(?:takes \d+ damage|dies)\b/i.test(sentence)) return null;
  // It averts its eyes: a choice, not something that is done to it.
  if (/\baverts? its eyes\b/i.test(sentence)) return null;
  // "While attached, it doesn't attack. Instead, at the start of each of its turns, the target loses 5 Hit Points."
  const clung = attached || drains;
  if (!along && !drains && /^(?:while (?!wounded)|whenever|when|at the|instead|once|as an?|after)/i.test(sentence))
    return null;
  const [, condition, then] =
    /^(if (?:(?:the )?target|the creature|it|th(?:is|e) damage reduces)\b.*?),\s*((?:it|its|the|and)\b.*)$/is.exec(
      sentence
    ) ?? [];
  // "Instead of the Restrained condition" takes one away.
  const said = (then ?? sentence).replace(INSTEAD_OF, ""),
    found = given(said).filter(name => name !== along);
  const own = lengthOf(said),
    length = own.until || own.seconds || own.endless || along ? own : timeOf(outside),
    limbs = found.includes("grappled") ? limbsOf(said) : null,
    asked = demandOf(condition ?? /\bif (?:tiny|small|medium|large|huge) or smaller\b/i.exec(said)?.[0]),
    demand = limbs ? { ...asked, limbs } : asked,
    marks = marksOf(said, along || length.until || length.seconds || length.endless, outside.friendly);
  const ending = demand?.maxHp
    ? /^(?:and )?(?:it|the target|the creature) (drops to 0 hit points|dies)\b/i.exec(said)
    : null;
  if (ending) marks[/dies/i.test(ending[1]) ? "dies" : "drops"] = true;
  if (demand?.dropped && /\bdies\b/i.test(said)) marks.slain = true;
  if (demand?.dropped && /\b(?:becomes|is) stable\b/i.test(said)) marks.stable = true;
  if (!found.length && !Object.keys(marks).length) return null;
  return {
    statuses: found,
    ...(Object.keys(marks).length ? { marks } : {}),
    ...(along ? { along } : {}),
    demand,
    escape: Number(/escape DC (\d+)/i.exec(said)?.[1]) || null,
    // "… can give it the Grappled condition instead of dealing damage": one or the other.
    ...(clung || /\bwhile the [\w' -]+ is attached\b/i.test(said) ? { clung: true } : {}),
    // "… and it is Poisoned until the grapple ends", said in one breath with the grapple itself.
    ...(!along && found.includes("grappled") && /\buntil the grapple ends\b/i.test(said) ? { tied: "grappled" } : {}),
    ...(/\binstead of dealing damage\b/i.test(sentence) ? { instead: true } : {}),
    ...(said.search(WHILE_ABLE) >= 0 ? { whileAble: true } : {}),
    ...(/\bfor the same duration\b/i.test(said) ? { same: true } : {}),
    ...length
  };
}
const sentences = text => text.split(/(?<=[.!?])\s*(?=[A-Z])/).map(s => s.trim());
const timeOf = ({ until, seconds, endless }) => ({
  ...(until ? { until } : {}),
  ...(seconds ? { seconds } : {}),
  ...(endless ? { endless } : {})
});
/** "This effect lasts until the end of its next turn", "It repeats the save …": a time that another sentence gives. */
function outsideOf(all) {
  const said = all.find(s => /^(?:otherwise, )?(?:this|these|the) effects? lasts?\b/i.test(s));
  if (said) return lengthOf(said);
  const closes = all.map(s => /^the wound closes after (\d+) (minute|hour)/i.exec(s)).find(Boolean);
  if (closes) return { seconds: Number(closes[1]) * (closes[2].toLowerCase() === "hour" ? 3600 : 60) };
  // The bite of a death dog festers for days.
  if (all.some(s => /\brepeats? the sav\w* every 24 hours\b/i.test(s))) return { endless: true };
  if (!all.some(s => /\brepeats? the sav/i.test(s))) return {};
  // The whirlwind of a djinni holds until a save says otherwise.
  // "A nonmagical object is destroyed after spending 1 minute engulfed": not about creatures.
  return all.some(s => /\b1 minute\b/i.test(s) && !/\bobject is destroyed\b/i.test(s))
    ? { seconds: 60 }
    : { endless: true };
}
/** What comes along with another condition lasts as long as that one. */
/** "The githzerai's choice of (A) the Charmed condition … or (B) the Prone condition": two sentences, and one of them. */
const OPTION = /^(.*?)[\w' -]*\bchoice of \(A\) (.*?),? or \(B\) (.*)$/is;
/** "The Charmed or Poisoned condition (pixie's choice) until …". */
const EITHER = new RegExp(`^(.*?)\\bthe (${NAMES}) or (${NAMES}) condition \\([^)]*\\bchoice\\)(.*)$`, "is");
const apart = sentence => {
  const [, head, one, other, tail] = EITHER.exec(sentence) ?? [];
  if (one) return [head, ...[one, other].map(name => `The target has the ${name} condition${tail}`)];
  const [, before, first, second] = OPTION.exec(sentence) ?? [];
  return first ? [before, `The target has ${first}.`, `The target has ${second}`] : [sentence];
};
/** "… has a condition determined by rolling 1d4: on a 1, Charmed; on a 2, Frightened": the die picks one of them. */
function byDie(sentence) {
  const [, die, rows] = /\bhas a condition determined by rolling 1d(\d+):(.*)$/is.exec(sentence) ?? [];
  if (!die) return null;
  return [...rows.matchAll(new RegExp(`\\bon a (\\d+), (${NAMES})\\b`, "gi"))].map(([, side, name]) => ({
    statuses: [name.toLowerCase()],
    demand: null,
    escape: null,
    option: side,
    die: Number(die),
    ...lengthOf(sentence)
  }));
}
const optional = (sentence, outside) => {
  const rolled = byDie(sentence);
  if (rolled) return rolled;
  const parts = apart(sentence);
  if (parts.length === 1) return [clauseOf(sentence, outside)];
  const size = /\bprovided the target is (an? \w+ or smaller creature)/i.exec(sentence);
  return parts.slice(1).map((s, i) => {
    const c = clauseOf(s, outside);
    if (c) c.option = "AB"[i];
    if (c && i && size) c.demand = demandOf(`if the target is ${size[1]}`);
    return c;
  });
};
/** "One of the following effects: Captivated (Forager Only). …. Fearful (Hunter Only). …": the name of each part. */
const HEADING = /^(?:.*\beffects?:\s*)?([A-Z][\w'-]*(?: [A-Z][\w'-]*){0,3})(?: \([^)]*\))?\.$/s;
const CHOOSES = /\bone of the following effects:\s*[A-Z]|\bsong's effect:\s*[A-Z]/;
/** The parts of such a text: { name, sentences }. Empty when there is nothing to choose. */
function partsOf(text) {
  if (!CHOOSES.test(text)) return [];
  const parts = [];
  for (const s of sentences(text.slice(text.search(CHOOSES)))) {
    const name = HEADING.exec(s)?.[1];
    // "Frightening. 10 (2d6 + 3) Psychic damage": a number does not begin a sentence of its own.
    const joined = /^([A-Z][\w'-]*)\. \d/.exec(s)?.[1];
    if (name ?? joined) parts.push({ name: name ?? joined, sentences: joined ? [s] : [] });
    else parts.at(-1)?.sentences.push(s);
  }
  return parts.length > 1 ? parts : [];
}
/** What each of these does to Hit Points: [{ name, damage: { formula, type }|null }]. */
export const choicesOf = text =>
  partsOf(text).map(({ name, sentences }) => {
    const [whole, formula, type] = new RegExp(`${DICE} ?(${DAMAGE})?`, "i").exec(sentences.join(" ")) ?? [],
      kind = type ?? new RegExp(`type=(${DAMAGE})`, "i").exec(whole ?? "")?.[1];
    return { name, damage: formula && kind ? { formula, type: kind.toLowerCase() } : null };
  });
const clauses = (text, friendly = false) => {
  const all = sentences(text),
    outside = { ...outsideOf(all), friendly },
    parts = partsOf(text),
    named = (c, s) => {
      const part = parts.find(p => p.sentences.includes(s));
      return c && part ? { ...c, option: part.name } : c;
    },
    found = all.flatMap(s => optional(s, outside).map(c => named(c, s))).filter(Boolean),
    out = [];
  for (const c of found) {
    const before = out.at(-1);
    out.push(
      c.along ? { ...timeOf(before ?? {}), ...c, along: c.along === "it" ? (before?.statuses[0] ?? "it") : c.along } : c
    );
  }
  return out;
};
/** A sentence speaks of something that happens to somebody, beyond the damage itself. */
const HAPPENS =
  /\b(?:target|creature|it|its)\b.*\b(?:can't|dies|loses|swallow\w*|engulf\w*|absorb\w*|attache?[sd]?|teleport\w*|transported|drops|decreases|reduced|disadvantage|advantage|penalty|subtracts?|regains?|gains|becomes?|transforms?|must|is (?:pulled|pushed|moved|trapped))\b/i;
/** Said elsewhere, or for the table to know: repeating a save, how to get free, what a success does. */
const ELSEWHERE =
  /\brepeats? the sav|\bsucceeds? automatically|half (?:as much )?damage|\bmust (?:succeed|make)\b|following (?:effect|saving throw)|\baction to\b|^(?:the \w+ )?can (?:breathe|move)|\bextra\b|^success|\breduces (?:that score|its strength|its hit point maximum|the target's hit point maximum) to 0\b|^the wound closes\b|\brandomly determined creature\b|\bcan have only one\b|\baverts? its eyes\b|\bcan attack only the target but\b|^armor is destroyed if\b|\bbody is then absorbed\b|\bgains the target's memories\b|\bexplodes when it dies\b|\bgains a new body\b|\breturns to life in\b|^while in (?:sunlight|an? \d+-foot emanation)\b/i;
/** What the text says and nobody carries out. For the card: better a line to read than silence. */
function unreadIn(text, friendly = false) {
  const all = sentences(text),
    outside = { ...outsideOf(all), friendly };
  // "The target is engulfed. An engulfed target is …": the second one is read.
  const told = s => {
    const word =
      /\b(?:is|swallows the target|becomes|inside [^.]*? space and) (swallowed|engulfed|grafted)\b[^.]*\.?$/i.exec(
        s
      )?.[1];
    return !!word && !/^if\b/i.test(s) && all.some(x => new RegExp(`^(?:an? |while )${word}\\b`, "i").test(x));
  };
  return all
    .filter(s => !told(s))
    .map(s =>
      s.replace(/^.*?\bHit:\s*/i, "").replace(/^(?:(?:attack|damage)(?: average)? extended[.,]?\s*)+(?:and )?/i, "")
    )
    .filter(s => HAPPENS.test(s) && !ELSEWHERE.test(s) && !clauseOf(s, outside))
    .map(s => (s.length > 160 ? `${s.slice(0, 157)}…` : s));
}

/** The older way: "On a failed save, …", "If the saving throw fails by 5 or more, …", one sentence after the other. */
function olderStages(text) {
  // "The restrained creature must repeat the saving throw at the end of its next turn, becoming petrified on a failure."
  const told = text.replace(
    /(\brepeat the saving throw at the end of its next turn), becoming (\w+) on a failure[^.]*\./i,
    "$1. On a failure, the target is $2."
  );
  const [first = "", ...rest] = sentences(told),
    stages = [{ kind: "fail", by: 0, said: [first] }];
  let again = false;
  for (const s of rest) {
    // Sleep: the save again comes when the first condition ends.
    if (/\bfails the second save\b/i.test(s)) {
      stages.push({ kind: "second", by: 0, said: [s.replace(/^[^,]*,\s*/, "")] });
      continue;
    }
    if (/\bmust repeat the saving throw at the end of its next turn\b/i.test(s)) {
      again = true;
      stages.findLast(x => x.kind === "fail").said.push(s);
      continue;
    }
    if (again && /^on a failure,/i.test(s)) {
      stages.push({ kind: "second", by: 0, said: [s.replace(/^[^,]*,\s*/, "")] });
      continue;
    }
    // "If it fails by 5 or more, it is petrified at once. Otherwise, a creature that fails the save is restrained."
    const less = /^otherwise, an? (?:creature|target) that fails the save /i.exec(s)?.[0],
      worst = stages.findLast(x => x.kind === "by");
    if (less && worst) {
      stages.push({ kind: "fail", by: 0, less: worst.by, said: [`The target ${s.slice(less.length)}`] });
      continue;
    }
    const by = /\bfails? (?:the save |the saving throw )?by (\d+) or more/i.exec(s)?.[1];
    if (by) stages.push({ kind: "by", by: Number(by), said: [s.replace(/^if\b[^,]*,\s*/i, "")] });
    else if (/^on a (?:success|successful)/i.test(s)) stages.push({ kind: "success", by: 0, said: [s] });
    else if (/^(?:on a fail|if (?:the|this) sav\w+(?: throw)? fails)/i.test(s))
      stages.push({ kind: "fail", by: 0, said: [s.replace(/^[^,]*,\s*/, "")] });
    else stages.at(-1).said.push(s);
  }
  return stages.map(({ kind, by, less, said }) => ({
    kind,
    by,
    ...(less ? { less } : {}),
    clauses: clauses(said.join(" ")),
    repeats: /\brepeats? the sav/i.test(said.join(" ")),
    unread: unreadIn(said.join(" "))
  }));
}
/** "24 (7d6) poison damage on a failed save, or half as much": for a save that is only words. */
export function damageOf(text) {
  // What it takes on its later turns is no damage of the save itself.
  const now = sentences(text)
      .filter(s => !/^at the (?:start|end) of each of\b/i.test(s))
      .join(" "),
    found = new RegExp(`${DICE} ?(${DAMAGE})? damage`, "i").exec(now),
    type = found?.[2] ?? new RegExp(`type=(${DAMAGE})`, "i").exec(found?.[0] ?? "")?.[1];
  return type ? { formula: found[1], type: type.toLowerCase(), half: /\bhalf\b/i.test(text) } : null;
}

/** "It otherwise takes 24 (4d8 + 6) Piercing damage plus 36 (8d8) Radiant damage": all of it, as { formula, type }. */
export function otherwiseDamage(text) {
  const said = /\botherwise\b(.*?)(?:(?:success|failure or success)\s*:|$)/is.exec(text)?.[1] ?? "";
  return [...said.matchAll(new RegExp(`${DICE} ?(${DAMAGE})?`, "gi"))]
    .map(([whole, formula, type]) => ({
      formula,
      type: (type ?? new RegExp(`type=(${DAMAGE})`, "i").exec(whole)?.[1])?.toLowerCase()
    }))
    .filter(d => d.type);
}

const STAGE = /(first failure|second failure|failure by (\d+) or more|failure or success|failure|success)\s*:/gi;
const KINDS = { "first failure": "fail", failure: "fail", "failure or success": "always", success: "success" };

/** What belongs to the first save of a text: a second breath, or what makes the monster spit it out, comes after. */
function firstSave(text, save) {
  const all = sentences(text),
    at = all.findIndex((s, i) => i > 0 && (/^[A-Z]\w+ Breath\.$/.test(s) || save.test(s)));
  return at < 0 ? text : all.slice(0, at).join(" ");
}
/** [[/save ability=wis dc=22]] becomes "DC 22 wisdom saving throw". */
const spellOutSaves = html =>
  (html ?? "").replace(/\[\[\/save ([^\]]*)\]\](?:\{[^}]*\})?(?:\s*(?:saving throw|save)\b)?/gi, (whole, inside) => {
    const short = /\b(str|dex|con|int|wis|cha)/i.exec(inside)?.[1].toLowerCase(),
      dc = /\b(?:dc=)?(\d+)\b/i.exec(inside)?.[1],
      ability = ABILITIES.split("|").find(a => short && a.startsWith(short));
    const id = /\bid=(\w+)/.exec(inside)?.[1];
    return ability && dc ? `DC ${dc} ${ability} saving throw${id ? ` «${id}»` : ""}` : whole;
  });

/** "Immune to this ghast's Stench for 24 hours": { seconds }, and `kin` when it is "the Stench of all troglodytes". */
function immunityIn(text) {
  const [said] = /\bimmune to [^.]*\bfor \d+ (?:minute|hour|day)s?\b/i.exec(text) ?? [];
  return said ? { ...lengthOf(said), ...(/\bof all\b/i.test(said) ? { kin: true } : {}) } : null;
}

/**
 * @param {string} html  The description, with its lookups already filled in
 * @param {{friendly?: boolean}} [how]  `friendly`: it hurts nobody, so "it gains" speaks of whoever it is used on
 * @returns {{hit: object[], save: object|null, alone: object|null, stages: object[], extra: object|null, heal: string|null}}
 *   hit     what the hit itself gives: { statuses, marks?, demand, escape, until?, seconds? }
 *   save    the save a hit asks for: { id, ability, dc, demand }
 *   alone   the same for a use that is a save and nothing else
 *   heal    the formula of "the target regains Hit Points equal to"
 *   stages  what the save gives: { kind: "fail" | "by" | "second" | "always" | "success", by, clauses, repeats }
 *   extra   the demand for more damage after a charge
 */
export function readClauses(html, { friendly = false } = {}) {
  const text = strip(spellOutSaves(html)),
    heading = new RegExp(`(${ABILITIES}) saving throw\\s*:\\s*(?:DC )?(\\d+)?[^«]{0,20}(?:«(\\w+)»)?`, "i"),
    inline = new RegExp(
      `(?:(?:must (?:succeed on|make)|force (?:it|the target|the creature) to make|(?<!\\bmonster )makes) an? )(?:DC (\\d+) )?(${ABILITIES}) saving throw(?: «(\\w+)»)?`,
      "i"
    );
  const head = heading.exec(text),
    // "If the worm takes 30 damage from a creature inside it, the worm must succeed on …": its own save, not the target's.
    own1 = head ? null : inline.exec(text),
    old = own1 && /(?:^|\. ?)if [^.,]*\btakes \d+ damage\b[^.]*$/i.test(text.slice(0, own1.index)) ? null : own1,
    at = (head ?? old)?.index ?? text.length,
    before = text.slice(0, at);
  const marks = head ? [...text.slice(at).matchAll(STAGE)] : [],
    after = old ? firstSave(text.slice(at).replace(/ «\w+»/g, ""), inline) : text.slice(at);
  const stages = marks.map((m, i) => {
    const body = after.slice(m.index + m[0].length, marks[i + 1]?.index),
      name = m[1].toLowerCase(),
      kind = m[2] ? "by" : name === "second failure" ? "second" : KINDS[name];
    const repeats = /repeats? the save/i.test(body);
    // "If it has 20 Hit Points or fewer, it falls asleep. Otherwise, it takes 18 damage": one or the other.
    const either =
      /\botherwise, (?:it|the target|the creature) takes\b|\b(?:it|the target|the creature) otherwise takes\b/i.test(
        body
      );
    const found = { kind, by: Number(m[2]) || 0, clauses: clauses(body), repeats, unread: unreadIn(body) };
    return either ? { ...found, either } : found;
  });
  // "…or be Poisoned for 1 hour", as older books write it.
  if (old) stages.push(...olderStages(after));

  // "To escape, the target must make a DC 10 Strength (Athletics) check": a number of its own, not that of the save.
  const out = /\bto escape\b[^.]*?\[\[\/(?:skill|check)[^\]]*?\b(\d+)\b[^\]]*\]\]/i.exec(html ?? "")?.[1];
  // "… can make a DC 20 Strength (Athletics) check to try to break the restraint"
  const loose = out ?? /\[\[\/(?:skill|check)[^\]]*?\bdc=(\d+)\b[^\]]*\]\] to try to break\b/i.exec(html ?? "")?.[1];
  if (loose)
    for (const c of stages.flatMap(s => s.clauses))
      if (c.statuses.some(s => ["grappled", "restrained"].includes(s))) c.escape ??= Number(loose);

  const own = sentences(before),
    lead = old ? before.slice(before.lastIndexOf(". ") + 1).trim() : (own.at(-1) ?? "");
  // The save belongs to the hit only when the sentence before it says so.
  const chained = old
    ? /^(?:if .*?)?(?:the target|the creature|it|and)\b/i.test(lead) || /\bthe target$/i.test(lead)
    : /subjected to the following effect|must make the following saving throw/i.test(lead);
  const later = /^(?:whenever|when|at the|while)\b/i.test(lead);
  const damage =
    head || old ? damageOf(head ? (/\bfailure:(.*)/i.exec(after)?.[1] ?? "") : (sentences(after)[0] ?? "")) : null;
  let save = null;
  if ((head || old) && chained && !later) {
    const ability = (head ? head[1] : old[2]).slice(0, 3).toLowerCase(),
      dc = Number(head ? head[2] : old[1]) || null;

    const demand = demandOf(/^if .*?(?=, |$)/i.exec(lead)?.[0]);
    save = { id: (head ?? old)[3] ?? null, ability, dc, demand, ...(damage ? { damage } : {}) };
  }
  const alone =
    (head || old) && !save
      ? {
          ability: (head ? head[1] : old[2]).slice(0, 3).toLowerCase(),
          dc: Number(head ? head[2] : old[1]) || null,
          id: (head ?? old)[3] ?? null,
          demand: null,
          ...(damage ? { damage } : {})
        }
      : null;
  const heal = /target regains [^.[]{0,60}equal to (?:<[^>]+>|\s)*\[\[\/r(?:oll)? ([^\]#]+)/i.exec(
    (html ?? "").replace(/@\w+\[[^\]]*\]/g, "")
  );
  // "Each of its allies within 60 feet can't be Charmed or Frightened until the end of its next turn."
  const guard = /\ballies within (\d+) feet[^.]*?\bcan't be ([^.]*)/i.exec(text);
  const allies = guard && {
    within: Number(guard[1]),
    statuses: [...new Set((guard[2].match(NAMED) ?? []).map(s => s.toLowerCase()))],
    // "Its next turn" is that of whoever gives the order.
    until: { start: "sourceStart", end: "sourceEnd" }[/until the (start|end) of/i.exec(guard[2])?.[1]] ?? null
  };
  // "If it fails by 5 or more, it is also Paralyzed for the same duration."
  const first = stages.find(s => s.kind === "fail")?.clauses[0];
  for (const c of stages.flatMap(s => s.clauses)) if (c.same) Object.assign(c, timeOf(first ?? {}));
  const more = own.find(s => /\bstraight\b/i.test(s) && /\bextra\b|, or\b[^.]*\bif\b/i.test(s));
  return {
    hit: clauses(before, friendly),
    save,
    alone,
    stages,
    extra: more ? demandOf(more.split(/, (?:it|the target)/i)[0]) : null,
    heal: heal?.[1].trim() ?? null,
    unread: unreadIn(before, friendly),
    allies: allies?.statuses.length && allies.until ? allies : null,
    again: /\bcan't take this action again until the start of its next turn/i.test(text),
    immune: immunityIn(text)
  };
}

/**
 * The part of a text that belongs to one of its saves: the second breath of a dragon, the third roar of a sphinx. Plain
 * text, for readClauses. Null when nobody can tell which part that is.
 * @param {{id?: string, ability?: string, name?: string}} save  the activity it is for
 */
export function sectionOf(html, { id, ability = "", name = "" }) {
  const all = sentences(strip(spellOutSaves(html))),
    asks = new RegExp(
      `\\b(?:(?:must (?:succeed on|make)|force (?:it|the target|the creature) to make) an? [^.]*?(?:${ABILITIES}) saving throw|(?:${ABILITIES}) saving throw\\s*:)`,
      "i"
    ),
    label = s => /^(?:[A-Z][\w']* ){1,3}?[A-Z][\w']*\.$/.test(s);
  const parts = [];
  let start = 0;
  all.forEach((s, i) => {
    if (!asks.test(s)) return;
    // Its heading and the line that describes it come along.
    const above = all.slice(start, i).findLastIndex(label),
      from = above >= 0 ? start + above : i;
    if (parts.length) parts.at(-1).to = from;
    parts.push({ from, to: all.length, title: above >= 0 ? all[start + above] : "", said: s });
    start = i + 1;
  });
  if (parts.length < 2) return null;
  const only = found => (found.length === 1 ? found[0] : null),
    part =
      only(parts.filter(p => id && p.said.includes(`«${id}»`))) ??
      only(parts.filter(p => name && p.title && p.title.toLowerCase().startsWith(name.toLowerCase()))) ??
      only(parts.filter(p => ability && new RegExp(`\\b${ability}\\w* saving throw`, "i").test(p.said)));
  return part && all.slice(part.from, part.to).join(" ");
}
/** The first clause that speaks of any of these conditions. */
export const clauseFor = (found, statuses) => found.find(c => c.statuses.some(s => statuses.includes(s)));

/**
 * Does a creature that rolled `margin` against the DC get this effect of a save?
 * @returns {{due: boolean, second?: boolean, until?: string, seconds?: number}}
 */
export function afterSave(stages, { name = "", statuses = [] }, { success, margin }) {
  const named = Number(/\bfail(?:ure|s)?(?: by)? (\d+)/i.exec(name)?.[1]) || 0,
    of = kind => stages.filter(s => s.kind === kind && clauseFor(s.clauses, statuses));
  const timing = stage => timeOf(clauseFor(stage.clauses, statuses));
  const by = of("by")[0],
    far = named || by?.by || 0,
    failed = of("fail")[0];
  if (success) return { due: true };
  if (far && margin <= -far && by) return { due: true, ...timing(by) };
  if (named) return { due: margin <= -named };
  if (failed) return { due: !(failed.less && margin <= -failed.less), ...timing(failed) };
  if (by) return { due: false };
  return of("second").length ? { due: false, second: true } : { due: true };
}

/**
 * Why a creature does not meet a demand, in a few words. Null when it does.
 * `facts`: { size, kinds, statuses, hp, charge, held }. `charge` null means nobody knows how far it moved. `held`: how many
 * others the attacker already holds with this attack.
 */
export function unmet(
  demand,
  { size = 2, kinds = [], statuses = new Set(), hp = 1, charge = null, held = 0, advantage = false }
) {
  if (!demand) return null;
  const { maxSize, only, not, has, dropped, maxHp } = demand,
    is = word => kinds.some(k => new RegExp(`\\b${word.replace(/[^\w -]/g, "")}`, "i").test(k));
  if (maxSize && size > SIZES.indexOf(maxSize)) return "it is too big";
  if (only && !is(only)) return `it is not a ${only}`;
  const spared = not?.find(is);
  if (spared) return `it is ${spared}`;
  if (has && !statuses.has(has)) return `it is not ${has}`;
  if (dropped && hp > 0) return "it is not at 0 HP";
  if (maxHp && hp > maxHp) return `it has more than ${maxHp} HP`;
  if (demand.advantage && !advantage) return "the attack had no Advantage";
  if (demand.limbs && held >= demand.limbs.count) return `all of its ${demand.limbs.name} already hold somebody`;
  if (demand.charge && charge !== null && charge < demand.charge) return `no ${demand.charge} ft straight at it first`;
  return null;
}

/**
 * Feet moved straight at a creature just now. `path`: the cells it stood on, the last one is where it is.
 * `target`: { i, j, w, h } in cells. A step aside of one cell is still straight.
 */
export function straightRun(path, target, unit = 5) {
  const steps = (a, b) => Math.max(Math.abs(a.i - b.i), Math.abs(a.j - b.j)),
    off = (v, from, length) => Math.max(from - v, 0, v - (from + length - 1)),
    away = c => Math.max(off(c.i, target.i, target.h ?? 1), off(c.j, target.j, target.w ?? 1));
  const here = path.at(-1);
  let walked = 0,
    best = 0;
  for (let n = path.length - 2; here && n >= 0; n--) {
    walked += steps(path[n], path[n + 1]);
    const direct = steps(path[n], here),
      closer = away(path[n]) - away(here);
    if (walked > direct + 1 || closer < direct - 1) break;
    best = Math.max(best, direct);
  }
  return best * unit;
}
