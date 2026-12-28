/**
 * The official monsters as an importer writes them into Foundry: whole words in place of the tags of the data. Read from
 * this computer when it is there, never kept here.
 */
import { readFile } from "./texts.mjs";

const SAVES = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma"
};
const ATTACKS = { m: "Melee", r: "Ranged", "m,r": "Melee or Ranged" };
const WORDS = {
  h: () => "Hit: ",
  hom: () => "Hit or Miss: ",
  atkr: x => `${ATTACKS[x] ?? "Melee"} Attack Roll:`,
  hit: x => (Number(x) < 0 ? x : `+${x}`),
  dc: x => `DC ${x}`,
  actSave: x => `${SAVES[x]} Saving Throw:`,
  actSaveFail: x => `${x ? `${{ 1: "First", 2: "Second" }[x]} ` : ""}Failure:`,
  actSaveSuccess: () => "Success:",
  actSaveSuccessOrFail: () => "Failure or Success:",
  actSaveFailBy: x => `Failure by ${x} or More:`,
  actTrigger: () => "Trigger:",
  actResponse: () => "Response:",
  recharge: x => `(Recharge ${!x || x === "6" ? "6" : `${x}-6`})`
};
export function prose(text) {
  for (let before; before !== text;) {
    before = text;
    text = text.replace(/\{@(\w+)(?: ([^{}]*))?\}/g, (_, tag, rest = "") => {
      const [first, , third] = rest.split("|");
      return WORDS[tag] ? WORDS[tag](first) : third || first;
    });
  }
  return text.replace(/\s+/g, " ").trim();
}
const flat = e =>
  typeof e === "string"
    ? [prose(e)]
    : [...(e.name ? [`${prose(e.name)}.`] : []), ...(e.entries ?? e.items ?? []).flatMap(flat)];
const KINDS = { trait: "", action: "action", bonus: "bonus", reaction: "reaction", legendary: "legendary" };
/** @returns {{monster, page, kind, cost, name, text, activities}[]} every trait and action of every monster */
export function parts() {
  return readFile("bestiary/bestiary-xmm.json")
    .monster.filter(m => !m._copy)
    .flatMap(m =>
      Object.entries(KINDS).flatMap(([kind, cost]) =>
        (m[kind] ?? []).map(e => {
          const text = (e.entries ?? []).flatMap(flat).join(" ");
          return {
            monster: m.name,
            page: m.page,
            kind,
            cost,
            name: prose(e.name ?? ""),
            text,
            activities: activitiesFor(text, cost)
          };
        })
      )
    );
}
/** What else a monster has, by name: a text speaks of it. */
export function namesOf(all) {
  const casts = new Set(
      readFile("bestiary/bestiary-xmm.json")
        .monster.filter(m => m.spellcasting)
        .map(m => m.name)
    ),
    names = new Map();
  for (const { monster, name } of all) {
    if (!names.has(monster)) names.set(monster, casts.has(monster) ? ["Spellcasting"] : []);
    names.get(monster).push(name);
  }
  return names;
}
/** What dnd5e makes of it: attacks, saves and their damage are data of the system, and no reader has to find them. */
function activitiesFor(text, cost) {
  const of = (type, pattern) => (pattern.test(text) ? [{ id: type, type, cost }] : []);
  const found = [...of("attack", /Attack Roll:/), ...of("save", /Saving Throw:/)];
  return found.length || !cost ? found : [{ id: "utility", type: "utility", cost }];
}
