/**
 * The hardest question for the translator: are the sheets it writes good enough to play the cases? The parts of a monster
 * are translated from the text on this computer, put in place of the sheet written by hand, and every situation is played.
 */
import { CASES } from "./cases.mjs";
import { parts } from "./monsters.mjs";
import { ALL } from "./sheets.mjs";
import { translate } from "./translate.mjs";

/** Case → the monster, its parts under the names of the cases, and the states whose names a case speaks of. */
const FROM = {
  "giant-toad": ["Giant Toad", { Bite: "bite", Swallow: "swallow" }],
  "petrifying-gaze": ["Medusa", { "Petrifying Gaze": "use" }],
  "undead-fortitude": ["Zombie", { "Undead Fortitude": "use" }],
  regeneration: ["Troll", { Regeneration: "use" }],
  werewolf: ["Werewolf", { "Shape-Shift": "shape", Bite: "bite" }, { cursed: "curse" }],
  "vampire-spawn": ["Vampire Spawn", { Multiattack: "multiattack", Claw: "claw", Bite: "bite" }, { grappled: "grip" }],
  beholder: ["Beholder", { Multiattack: "multiattack", "Eye Rays": "rays" }, { "eye-rays": "rays" }],
  "legendary-dragon": [
    "Adult Red Dragon",
    {
      "Legendary Resistance": "",
      Multiattack: "multiattack",
      Rend: "rend",
      Pounce: "pounce",
      "Commanding Presence": "commanding-presence",
      "Fiery Rays": "fiery-rays"
    }
  ]
};
/** One sheet out of the parts of a monster, with the names that the cases use. */
export function translated(id) {
  const [monster, wanted, rename = {}] = FROM[id],
    mine = parts().filter(p => p.monster === monster),
    out = { rule: 1, from: ALL[id].from, uses: {}, states: {}, rules: [] };
  const bare = name => name.replace(/\s*\([^)]*\)/g, "");
  for (const p of mine) {
    const as = wanted[bare(p.name)];
    if (as === undefined) continue;
    const { sheet } = translate(
      p,
      mine.map(x => x.name)
    );
    const text = JSON.stringify(sheet, (key, v) => {
      if (key === "use" && typeof v === "string") return `${id}.${rename[v] ?? v}`;
      if (["give", "end", "bears"].includes(key) && rename[v]) return rename[v];
      if (key === "bearersBelow") return [rename[v[0]] ?? v[0], v[1]];
      return v;
    });
    const s = JSON.parse(text);
    for (const [name, use] of Object.entries(s.uses ?? {})) out.uses[name === "use" ? as : name] = use;
    for (const [name, state] of Object.entries(s.states ?? {})) out.states[rename[name] ?? name] = state;
    out.rules.push(...(s.rules ?? []));
    if (s.lingers) out.lingers = true;
  }
  // What Multiattack names costs one of its attacks. A spell that a text casts is a sheet of its own.
  const inMulti = JSON.stringify(out.uses.multiattack ?? {});
  for (const [name, use] of Object.entries(out.uses)) {
    if (use.steps[0]?.attack && inMulti.includes(`${id}.${name}"`)) use.cost = "attack";
    use.steps = use.steps.map(step => {
      if (!step.cast) return step;
      use.together = true;
      return { uses: [{ use: step.cast.replaceAll(" ", "-") }] };
    });
    const [other] = [use.swapFor ?? []].flat(),
      plan = use.steps.find(x => x.uses)?.uses;
    if (other && plan) {
      plan[0].swapped = false;
      plan.push({ use: other.cast?.replaceAll(" ", "-") ?? `${id}.${other.use ?? other}`, swapped: true });
    }
  }
  return out;
}
/** @returns {{id, situation, error: string|null}[]} */
export function playTranslated(play) {
  return Object.keys(FROM).flatMap(id => {
    const sheets = { ...ALL, [id]: translated(id) };
    return CASES[id].situations.map(situation => {
      try {
        play(situation, {}, sheets);
        return { id, situation: situation.id, error: null };
      } catch (error) {
        return { id, situation: situation.id, error: error.message.split("\n")[0] };
      }
    });
  });
}
