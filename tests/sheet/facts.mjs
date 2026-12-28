/**
 * The hard facts of the official text, one by one: dice, DCs, abilities, conditions, kinds of damage, distances. Each of
 * them has to be in a part of the sheet that the same piece of the text points at. Only where the texts are at hand.
 */
import { pieces } from "./texts.mjs";

const ABILITIES = {
  strength: "str",
  dexterity: "dex",
  constitution: "con",
  intelligence: "int",
  wisdom: "wis",
  charisma: "cha"
};
const CONDITIONS = "blinded|charmed|frightened|grappled|paralyzed|petrified|poisoned|restrained|unconscious";
const TYPES = "acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder";

function factsOf(text) {
  const found = [];
  const add = (what, pattern, as = x => x) => {
    for (const m of text.matchAll(pattern)) found.push([what, as(m[1].toLowerCase())]);
  };
  // A Rage, a Radiant damage that spares nobody: only what is dealt, made or given.
  add("save", /\b(str|dex|con|int|wis|cha) save:/g);
  add("save", /\b(\w+) saving throw\b(?!s)/g, x => ABILITIES[x]);
  add("dc", /\bsave: (\d+)/g);
  add("dice", /\((\d+d\d+(?: \+ \d+)?)\)/g, x => x.replaceAll(" ", ""));
  add("type", new RegExp(`\\b(${TYPES}) damage`, "gi"));
  add("condition", new RegExp(`\\b(${CONDITIONS})\\b(?: and \\w+)? conditions?\\b`, "gi"));
  add("escape", /\(escape (\d+)\)/g);
  add("feet", /\b(\d+)[- ](?:foot|feet)\b/g);
  return found.filter(([, value]) => value);
}
/** Values as a sheet writes them, wherever they stand in the parts that a piece of text points at. */
function saysIt(json, [what, value]) {
  const plain = json.replaceAll(" ", "");
  if (what === "save") return plain.includes(`"ability":"${value}"`);
  if (what === "dc") return plain.includes(`"dc":${value}`);
  if (what === "dice") return plain.includes(value);
  if (["type", "condition"].includes(what)) return plain.includes(`"${value}"`);
  return new RegExp(`:"?${value}\\b`).test(plain) || plain.split(/\D+/).includes(value);
}
/** What the text says and the sheet does not: ["piece 3: dice 2d6", …]. */
export function missing(sheets, id) {
  const sheet = sheets[id];
  const at = path => {
    const [from, rest] = path.includes(":") ? path.split(":") : [id, path];
    return rest.split(".").reduce((o, k) => o?.[k], sheets[from]);
  };
  return pieces(id).flatMap((text, i) => {
    const lines = sheet.text[i];
    if (!lines.some(l => l.state === "understood")) return [];
    // A state that a step gives belongs to that step.
    const cited = lines.flatMap(l => l.at ?? []).map(at),
      json = JSON.stringify(cited),
      given = [...json.matchAll(/"give":"([\w-]+)"/g)].map(m => sheet.states?.[m[1]]);
    return factsOf(text)
      .filter(fact => !saysIt(json + JSON.stringify(given), fact))
      .map(([what, value]) => `piece ${i}: ${what} ${value}`);
  });
}
