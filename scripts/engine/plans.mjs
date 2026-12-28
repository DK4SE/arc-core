/**
 * What a monster's text tells it to do with one use: "makes two Claw attacks and one Bite attack, or uses Breath twice".
 * Pure: text and names in, a plan out.
 */
const WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"],
  NUMBER = `(?:${WORDS.join("|")}|\\d+(?! ?-?(?:feet|foot|ft)))`,
  // "Three times" is how often, not how many attacks.
  START = `(?<!‹|\\bcan't )\\b(?:(${NUMBER})(?! times\\b)|(a number of|as many)|(uses?))\\b`,
  OFTEN = new RegExp(`\\b(${NUMBER}) times\\b`, "i");
const valueOf = word => WORDS.indexOf(word.toLowerCase()) + 1 || Number(word) || 0;
/** "Uses Eye Rays three times": how often. */
export const timesIn = text => (/\btwice\b/i.test(text) ? 2 : valueOf(OFTEN.exec(text)?.[1] ?? "one"));
const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "Bite (Bat Form Only)" is called Bite in the text. */
export const bareName = name =>
  String(name ?? "")
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/[’‘]/g, "'")
    .trim();
const mark = found => (found.length ? ` ${found.map(n => `‹${n}›`).join(" ")} ` : " ");

/** The text with ‹n› wherever it speaks of items[n]. items: [{ name, ids }], ids: what a link to it can hold. */
function markItems(text, items) {
  const names = items.map(i => bareName(i.name).toLowerCase());
  const linked = inside => {
    const said = inside.toLowerCase().trim(),
      of = test => items.map((_, n) => n).filter(test);
    const byId = of(n => items[n].ids.some(id => id && inside.includes(id)));
    return byId.length ? byId : of(n => names[n] === said);
  };
  let marked = text
    .replace(/[’‘]/g, "'")
    .replace(/(?:\[\[\/item ([^\]]+)\]\]|@UUID\[([^\]]+)\])(?:\{([^}]*)\})?/g, (_, link, uuid, label) => {
      const found = linked(link ?? uuid);
      return found.length ? mark(found) : ` ${label ?? link ?? ""} `;
    })
    .replace(/@\w+\[([^|\]]+)[^\]]*\](?:\{([^}]*)\})?/g, (_, name, label) => label ?? name);
  // The longest first: "Greater Claw" is not a Claw. "Attack" is a word of every such text.
  const written = [...new Set(names)].filter(n => n && !/^(?:multi)?attacks?$/.test(n));
  for (const name of written.sort((a, b) => b.length - a.length))
    marked = marked.replace(new RegExp(`(?<![\\w‹])${escaped(name)}s?(?![\\w›])`, "gi"), () =>
      mark(names.flatMap((n, i) => (n === name ? [i] : [])))
    );
  return marked.replace(/\s+/g, " ");
}
const itemsIn = part => [...new Set([...part.matchAll(/‹(\d+)›/g)].map(m => Number(m[1])))];

/** One way of doing it: its steps, in their order. */
function stepsOf(text) {
  const starts = [...text.matchAll(new RegExp(START, "gi"))];
  const steps = starts.map((m, i) => {
    const part = text.slice(m.index + m[0].length, starts[i + 1]?.index),
      uses = !!m[3];
    return {
      // Null: the text names no number.
      count: m[2] ? null : uses ? timesIn(part) : valueOf(m[1]),
      items: itemsIn(part),
      attack: !uses,
      open: /\battacks?\b/i.test(part)
    };
  });
  const named = steps.filter(s => s.items.length);
  // "Three attacks: one with its Bite and two with its Claws" counts them twice.
  const counted = named.some(s => s.attack),
    kept = steps.filter(s => s.items.length || (s.attack && s.open && !counted));
  return kept.map(({ count, items, attack }) => ({ count, items, attack }));
}

/**
 * @param {string} text  Without tags; links may stay in it
 * @param {Array<{name: string, ids: string[]}>} items
 * @returns {{ways: object[][], swap: {count: number, items: number[]}|null}}
 *   ways  what it can do, one or the other: lists of { count, items, attack }. No items: any attack it has
 *   swap  what may take the place of that many attacks
 */
export function readPlan(text, items) {
  const clean = String(text ?? "").replace(
    /\((?:level \d+|round)[^)]*\)|\[\[(?!\/|lookup\b)[^\]]*\]\](?:\{[^}]*\})?/gi,
    ""
  );
  const sentences = markItems(clean, items)
    .split(/\.\s*(?=[A-Z])/)
    .map(s => s.trim());
  const swaps = sentences.filter(s => /\breplace\b/i.test(s)),
    main = sentences.filter(s => !/\breplace\b/i.test(s)).join(". ");
  const ways = main
    .split(new RegExp(`,?\\s+or (?:it )?(?=(?:makes?|uses?|${NUMBER})\\b)`, "i"))
    .map(stepsOf)
    .filter(steps => steps.length);
  const others = swaps.flatMap(itemsIn),
    many = new RegExp(`replace (?:up to )?(${NUMBER})\\b`, "i").exec(swaps.join(" "));
  return { ways, swap: others.length ? { count: many ? valueOf(many[1]) : 1, items: [...new Set(others)] } : null };
}

/**
 * How a use takes its owner somewhere, also when it goes on to do more: "It moves up to half its Speed, and it makes one Claw
 * attack", "It teleports up to 60 feet", "It jumps up to 30 feet by spending 10 feet of movement".
 * @returns {{kind: "move", half, mode, safe, then}|{kind: "teleport", feet}|{kind: "leap", feet, cost}|null}
 */
export function travel(text) {
  const leap = /\bjumps up to (\d+) (?:feet|ft) by spending (\d+) (?:feet|ft) of movement/i.exec(text);
  if (leap) return { kind: "leap", feet: Number(leap[1]), cost: Number(leap[2]) };
  const gone = /(?<!\bcan't |\bif [^.]{0,60})\bteleports?\b[^.]*?\bup to (\d+) (?:feet|ft)/i.exec(text);
  if (gone) return { kind: "teleport", feet: Number(gone[1]) };
  const walk =
    /(?<!\b(?:target|creature|ally) (?:can )?(?:also )?)\b(?:moves?|fl(?:y|ies)|swims?|burrows?|climbs?) up to (half )?its (?:(fly|swim|climb|burrow) )?speed([^.]*)(.*)/is.exec(
      text
    );
  if (!walk) return null;
  const after = `${/\band (?:then )?(?!it\b|the\b|makes?\b|can\b)([^,.]+)/i.exec(walk[3])?.[1] ?? ""}`.trim(),
    hides = /\bcan take the hide action\b/i.test(walk[4]);
  return {
    kind: "move",
    half: !!walk[1],
    mode: walk[2]?.toLowerCase() ?? "walk",
    safe: /without provoking opportunity attacks/i.test(walk[3]),
    then: hides ? "takes the Hide action if it wants" : after || null
  };
}

const STATES = "charmed|grappled|prone|restrained|incapacitated|poisoned|frightened|stunned|paralyzed|unconscious";
/**
 * Who a saving throw of a monster is for, when not for just anybody: "one creature that has 0 Hit Points", "one creature
 * Grappled by the chuul", "that is willing or that has the Grappled or Restrained condition".
 * @returns {{down?: true, statuses?: string[], willing?: true}|null}
 */
export function onlyFor(text) {
  const [who, ...rest] = text.split(/\bfailure:/i);
  if (!rest.length) return null;
  if (/\bthat has 0 hit points\b/i.test(who)) return { down: true };
  const said = new RegExp(`\\bthat (?:is|has)\\b[^.:]*?\\b(?:${STATES})\\b[^.:]*|\\b(?:${STATES}) by the\\b`, "i").exec(
    who
  )?.[0];
  if (!said) return null;
  const statuses = [...new Set(said.toLowerCase().match(new RegExp(STATES, "g")))];
  return { statuses, ...(/\bwilling\b/i.test(said) ? { willing: true } : {}) };
}

const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
/**
 * Whom a use is for, as its own words say: "one creature the insect can see within 10 feet", "each creature in a 5-foot
 * Emanation originating from the azer". An import writes "self" for the range of both.
 * @returns {{count: number, feet: number}|{around: number, foes: boolean}|{held: true}|null}  `held`: whoever it grapples
 *  `feet`: Infinity when it names no distance
 */
export function whomSaid(text) {
  if (/\beach creature grappled by (?:it|the)\b/i.test(text)) return { held: true };
  const head = /\bsaving throw\s*:\s*(?:DC\s*\d+|(?:DC equals )?your spell save DC)\s*,\s*([^.:]*)/i.exec(text)?.[1],
    said = head ?? /\beach (?:creature|enemy)\b[^.]*?\b(?:-foot emanation|within \d+ feet)\b[^.]*/i.exec(text)?.[0];
  if (!said) {
    // "The ettercap pulls one creature within 30 feet of itself that is Restrained by its Web Strand."
    const pulls =
      /^the [\w' -]+? (?:pulls|pushes|curses|targets) one (?:creature|enemy|target)\b[^.]*?\bwithin (\d+) feet\b/i.exec(
        text.trim()
      );
    return pulls ? { count: 1, feet: Number(pulls[1]) } : null;
  }
  const feet = Number(/\bwithin (\d+) feet\b/i.exec(said)?.[1]) || 0,
    wide = Number(/\b(\d+)-foot emanation\b/i.exec(said)?.[1]) || feet;
  if (/^(?:each|every|any) (?:\w+ ){0,4}?(?:creature|enemy)\b/i.test(said))
    return wide ? { around: wide, foes: /\benemy\b|\bof (?:its|the [^,.]*?) choice\b/i.test(said) } : null;
  if (!head) return null;
  const [, count] =
    /^(?:up to )?(one|two|three|four|five|six)\b[^,]*?\b(?:creatures?|enem(?:y|ies)|targets?|humanoids?|beasts?)\b/i.exec(
      said
    ) ?? [];
  if (count) return { count: NUMBERS[count.toLowerCase()], feet: feet || (/\bspace\b/i.test(said) ? 5 : Infinity) };
  return /^the (?:triggering|targeted) (?:creature|enemy)\b/i.test(said) ? { count: 1, feet: Infinity } : null;
}
/** "Shoots one of the following rays at a target it can see within 120 feet of itself": whom each of the rays can be for. */
export function shotAt(text) {
  const [, feet] =
    /\bone of the following\b[^.:]*? at a (?:creature|target)\b[^.:]*?\bwithin (\d+) feet\b/i.exec(text) ?? [];
  return feet ? { count: 1, feet: Number(feet) } : null;
}

const KIND =
  "(?:aberration|beast|celestial|construct|dragon|elemental|fey|fiend|giant|humanoid|monstrosity|ooze|plant|undead)s?";
const PASS = new RegExp(
  `\\b((?:${KIND}(?:, and |, | and ))*${KIND}) (?:automatically succeed on the save|succeed on the save automatically)`,
  "i"
);
/**
 * Who passes a save without a roll: "(the target succeeds automatically if it is a Construct or an Undead)",
 * "(demons automatically succeed on this save)". The kinds and sizes in lower case and in the singular.
 * An item or a spell writes it as "Constructs and Undead succeed on the save automatically".
 */
export function passesAlways(text) {
  const [, whom, who] =
    /\bsucceeds automatically if it is (?:an? )?([^).]*)|\(([\w ,]+?) (?:automatically succeed|succeed automatically)\b/i.exec(
      text
    ) ?? [];
  const [spared] = PASS.exec(text)?.slice(1) ?? [];
  return (whom ?? who ?? spared ?? "")
    .toLowerCase()
    .split(/,|\bor\b|\band\b/)
    .map(s =>
      s
        .trim()
        .replace(/^an? /, "")
        .replace(/(?<!s)s$/, "")
    )
    .filter(Boolean);
}

const TAKEN = ["dash", "disengage", "hide", "search"];
/** "While in Dim Light, the shadow takes the Hide action." → { ids, choice }. Null when it is about anything else. */
export function namedActions(text) {
  const said = /^(?:while in [^,.]*, )?(?:the |an? )?[\w' -]+? takes the ([^.]+?) actions?\.?$/i.exec(text.trim());
  if (!said) return null;
  const ids = said[1]
    .toLowerCase()
    .split(/,\s*(?:or |and )?(?:the )?|\s+(?:or|and)\s+(?:the )?/)
    .map(s => s.trim())
    .filter(Boolean);
  return ids.length && ids.every(id => TAKEN.includes(id))
    ? { ids, choice: ids.length > 1 && !/\band\b/i.test(said[1]) }
    : null;
}
