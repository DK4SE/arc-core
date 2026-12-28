/**
 * The account of a text: what became of each of its sentences. No reader says which words it used, so each sentence is
 * left out in turn, and when the readers then return the same, nobody heard it. Whatever nobody heard is told on the seal
 * and on the card. ARC may leave something to the table, but not without saying so.
 *
 *   system   an attack roll, a save, or their damage: dnd5e has it as data, no reader is needed
 *   rule     the part has a rule written by hand, or other code plays the sentence
 *   heard    without the sentence the result is another one
 *   story    nothing that a fight asks for
 *   told     nobody heard it, and the reader itself noticed
 *   silent   nobody heard it, and no reader noticed
 */
import { readClauses } from "./clauses.mjs";
import { readForms } from "./forms.mjs";
import { namedActions, onlyFor, passesAlways, readPlan, travel, whomSaid } from "./plans.mjs";
import { readRules } from "./reader.mjs";
import { behaviour, readTraits, readWeapon, runs, slips } from "./traits.mjs";
import { versions } from "./versions.mjs";

/** One sentence, or a part of a stat block that begins with a word such as "Failure:". */
export const sentences = text =>
  text
    .split(
      /(?<=[.!?])(?<!\bft\.)\s+(?=[A-Z])|(?<=[.!?:])\s+(?=\d+: [A-Z])|(?<=^\d+: [A-Z][\w' ]+\.)\s+|(?<!\b(?:First|Second|or))\s+(?=(?:Hit|(?:First |Second )?Failure(?: or Success)?|Success|Failure by \d+ or More): )/
    )
    .map(s => s.trim())
    .filter(Boolean);

const DAMAGE = String.raw`\d+(?: \(\d+d\d+(?: [+-] \d+)?\))? (?:\w+(?: or \w+)? damage(?: \([^)]*\bchoice\))?|damage of a type chosen by [^:.]*:[^.]*)`,
  SYSTEM = [
    /^(?:Melee|Ranged|Melee or Ranged) Attack Roll: /,
    /^\w+ Saving Throws?: DC \d+(?:, [^.]*)?\.$/,
    new RegExp(`^(?:Hit|Failure): ${DAMAGE}(?:(?:,)? (?:plus|and) ${DAMAGE})*\\.$`),
    /^Success: Half damage(?: only)?\.$/,
    /^Hit: (?:(?! and (?!\d)| if |, )[^.])*\bdamage(?: equal to (?:(?! and | if )[^.])*)?\.$/,
    /^Make an? (?:melee|ranged) spell attack\.$/i,
    /^On a (?:hit|failed save), the (?:target|creature) takes (?:(?! and | if )[^.])* damage(?: equal to (?:(?! and | if )[^.])*)?\.$/i
  ];
export const isSystem = sentence => SYSTEM.some(p => p.test(sentence));

const any = patterns => new RegExp(patterns.map(r => r.source).join("|"), "i");
/** Nothing that a rule of a fight could carry out. */
export const STORY = any([
  /can breathe\b|holds? its breath|\bmimic\b|telepath|\bcommunicate\b|shared? (?:a|no) language|sincerity/,
  /gains? a new body|returns to life|new body appears|\breforms\b|\brevives\b|its body (?:dissolves|disappears)|disintegrates into dust, leaving/,
  /sheds (?:Bright|Dim) Light|bright light in a [^.]*\bdim light\b|can't shape-shift\b|double damage to objects/,
  /knows the location of|knowing the Wish spell|pinpoint the location|senses (?:magic|the (?:direction|location))|knows if it hears a lie/,
  /space as narrow as|\bnarrow as 1 inch\b|can burrow through|disturb the material|caused by webs|ice or snow|icy surfaces/,
  /can't be (?:read|observed)|observe .* remotely|isn't transformed|stays in its current form|can't wear or carry/,
  /game statistics|the Wish spell|\ba Wish spell\b|communicates a wish|spell's stress|object or a creation of magical force/,
  /casting the Mending spell|Finishes a (?:Short|Long|Short or Long) Rest|proficiency in one skill|carrying capacity/,
  /\bafter (?:\d+d\d+|24|7) (?:hours|days)\b|\bin (?:\d+d\d+ (?:years|days)|24 hours)\b|\b\d+d10 years older\b|egg gestates/,
  /into the ethereal plane (?:when|while)|equipment behind|imitations|magically returns to [^.]*\bhand\b|has a (?:soul bag|magic(?:al)? (?:gem|rope))/
]);
/** "Running Water.", "3: Fear Ray.", and the line that only says what is thrown, before what it does. */
const HEADING = /^(?:\d+: [^.]+|(?:[A-Z][\w'-]*|of|the|to)(?: (?:[A-Z][\w'-]*|of|the|to))*(?: \([^)]*\))?)\.?$/,
  OPENING =
    /^The [\w' -]+? (?:hurls|lobs|sings|emits|releases|expels|falls|babbles|targets|throws a bomb|is surrounded by)\b[^.]*\.$/;
/** Carried out by code that looks at these very words, or true without doing anything. */
const PLAYED = any([
  // foundry/flow.mjs, foundry/grips.mjs
  /\bswallows an? \w+ or smaller target it is grappling\b/,
  // Nobody pays for what is dragged along.
  /\bneedn't spend extra movement to move a creature it is grappling\b|\bmoves with it, costing (?:it )?no extra movement\b/,
  // foundry/walk.mjs
  /\bcan (?:occupy another creature's space|enter an? (?:enemy|creature)'s space and stop there)\b/,
  // foundry/deeds.mjs
  /\bability checks made to escape this grapple have disadvantage\b/,
  // An activity of its own: dnd5e casts the spell, foundry/plans.mjs uses the other item
  /\buses Spellcasting to cast\b|\buses item \./
]);

export function hear(text, { activities, name, kind }, names = []) {
  const items = names.map(n => ({ name: n, ids: [] })),
    weapon = activities.some(a => a.type === "attack"),
    { unread, ...clauses } = readClauses(text, { friendly: !activities.some(a => a.type !== "utility") });
  const heard = [
    clauses,
    weapon ? readWeapon(text, activities) : readTraits(text, activities, "it"),
    readRules(text),
    kind === "trait" ? [slips(text), runs(text), behaviour(text)] : [travel(text), readPlan(text, items)],
    [onlyFor, whomSaid, passesAlways, namedActions, versions].map(f => f(text)),
    /shape-shift/i.test(name) ? readForms(text, names) : null
  ];
  const lost = [...(unread ?? []), ...(clauses.stages ?? []).flatMap(s => s.unread ?? [])];
  return { heard: JSON.stringify(heard, (k, v) => (k === "unread" ? undefined : v)), lost };
}
const bare = text =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * @param {{text, name, kind, activities}} part  a trait or an action. `kind`: "trait" for what nobody uses
 * @param {object} [more]  `names`: the other parts of the stat block. `byHand`: a rule was written for this one
 * @returns {{text, state}[]} in the order of the text
 */
export function account(part, { names = [], byHand = false } = {}) {
  const all = sentences(part.text),
    acts = part.activities.some(a => a.type !== "utility"),
    casts = part.activities.some(a => a.type === "cast"),
    { heard, lost } = hear(part.text, part, names),
    missed = lost.map(bare).filter(Boolean);
  const stateOf = (text, i) => {
    if (acts && isSystem(text)) return "system";
    if (casts && /\bcasts\b/i.test(text)) return "system";
    if (byHand || PLAYED.test(text)) return "rule";
    if (hear(all.filter((_, n) => n !== i).join(" "), part, names).heard !== heard) return "heard";
    if (STORY.test(text) || HEADING.test(text) || OPENING.test(text)) return "story";
    const me = bare(text);
    return missed.some(m => me.includes(m) || m.includes(me)) ? "told" : "silent";
  };
  return all.map((text, i) => ({ text, state: stateOf(text, i) }));
}
/** What is left for the table. */
export const leftOf = lines => lines.filter(l => ["told", "silent"].includes(l.state)).map(l => l.text);
