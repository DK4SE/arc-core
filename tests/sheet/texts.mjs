/**
 * The pieces of the official text each case has to account for. The text itself is never in this repository: it is
 * read from data on this computer, when there is any, and only the marks of its pieces are kept with the cases.
 */
import fs from "node:fs";
import { createHash } from "node:crypto";

const DATA = new URL("../../../plutonium/data/", import.meta.url);
export const readable = fs.existsSync(DATA);
const files = new Map();
export function readFile(path) {
  if (!files.has(path)) files.set(path, JSON.parse(fs.readFileSync(new URL(path, DATA), "utf8")));
  return files.get(path);
}
const monster = (name, ...wanted) =>
  wanted.flatMap(([list, start]) => {
    const found = readFile("bestiary/bestiary-xmm.json").monster.find(m => m.name === name);
    return found[list].filter(e => e.name?.startsWith(start)).flatMap(e => e.entries);
  });
const spell = name => {
  const found = readFile("spells/spells-xphb.json").spell.find(s => s.name === name),
    { condition } = found.time[0];
  return [...(condition ? [condition] : []), ...found.entries, ...(found.entriesHigherLevel ?? [])];
};
const feature = (file, name) => {
  const { classFeature = [], subclassFeature = [] } = readFile(`class/class-${file}.json`);
  return [...classFeature, ...subclassFeature].find(f => f.name === name && f.source === "XPHB").entries;
};
const item = name => readFile("items.json").item.find(i => i.name === name && i.source === "XDMG").entries;

const spirit = () => {
  const found = readFile("bestiary/bestiary-xphb.json").monster.find(m => m.name.startsWith("Bestial Spirit"));
  return [...found.trait, ...found.action].flatMap(e => e.entries);
};

/** Case → its text. Range, casting time and duration are fields of a sheet already, and are not counted here. */
const TEXTS = {
  "giant-toad": () => monster("Giant Toad", ["action", "Bite"], ["action", "Swallow"]),
  "quivering-palm": () => feature("monk", "Quivering Palm"),
  counterspell: () => spell("Counterspell"),
  shield: () => spell("Shield"),
  "aura-of-protection": () => feature("paladin", "Aura of Protection"),
  werewolf: () => monster("Werewolf", ["bonus", "Shape"], ["action", "Bite"]),
  "legendary-dragon": () =>
    monster("Adult Red Dragon", ["trait", "Legendary Res"], ["legendary", ""], ["action", "Multi"], ["action", "Rend"]),
  "undead-fortitude": () => monster("Zombie", ["trait", "Undead"]),
  "hold-person": () => spell("Hold Person"),
  "spirit-guardians": () => spell("Spirit Guardians"),
  thunderwave: () => spell("Thunderwave"),
  "summon-beast": () => [...spell("Summon Beast"), ...spirit()],
  beholder: () => monster("Beholder", ["action", "Multi"], ["action", "Eye"]),
  "divine-smite": () => spell("Divine Smite"),
  rage: () => feature("barbarian", "Rage"),
  "sneak-attack": () => feature("rogue", "Sneak Attack"),
  regeneration: () => monster("Troll", ["trait", "Regen"]),
  "petrifying-gaze": () => monster("Medusa", ["bonus", "Petr"], ["action", "Petr"]),
  "vampire-spawn": () => monster("Vampire Spawn", ["action", ""]),
  "hunters-mark": () => spell("Hunter's Mark"),
  "cloak-of-displacement": () => item("Cloak of Displacement")
};
const MARKERS = {
  h: "Hit: ",
  actSaveFail: "Failure: ",
  actSaveSuccess: "Success: ",
  actSaveSuccessOrFail: "Failure or Success: ",
  actSaveFail1: "First Failure: ",
  actSaveFail2: "Second Failure: "
};
const plain = text =>
  text
    .replace(
      /\{@(h|actSaveFail|actSaveSuccess|actSaveSuccessOrFail)(?: (\d))?\}/g,
      (_, tag, n) => MARKERS[tag + (n ?? "")]
    )
    .replace(/\{@atkr [^}]*\}/g, "Attack Roll:")
    .replace(/\{@actSave (\w+)\}/g, "$1 save:")
    .replace(/\{@\w+ ([^|}]*)[^}]*\}/g, "$1");
const flat = entry => (typeof entry === "string" ? [plain(entry)] : (entry.entries ?? entry.items ?? []).flatMap(flat));
/** A sentence, or a part of a stat block that begins with a word such as "Failure:". */
export const pieces = id =>
  TEXTS[id]()
    .flatMap(flat)
    .flatMap(text =>
      text.split(
        /(?<=[.!?])\s+(?=[A-Z])|(?<!\b(?:First|Second|or))\s+(?=(?:Hit|(?:First |Second )?Failure|Success|Failure or Success): )/
      )
    )
    .map(text => text.trim())
    .filter(Boolean);
/** What is left of a piece of text here: enough to notice that it changed, and nothing to read. */
export const markOf = text =>
  createHash("sha256").update(text.toLowerCase().replace(/\W+/g, " ").trim()).digest("hex").slice(0, 10);
export const CASES = Object.keys(TEXTS);
