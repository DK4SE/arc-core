/**
 * Ready-made rules to start from, for homebrew. The rules window adds one as a form to fill in; another module can call
 * build("extra-damage", { formula: "2d6", type: "fire" }). `fields` says where each value goes.
 */
export const RECIPES = {
  "extra-damage": {
    label: "Extra damage on a hit, once per turn",
    rule: { when: "hit", limit: "turn", do: { addDamage: { formula: "1d6", type: "weapon" } } },
    fields: { formula: "do.addDamage.formula", type: "do.addDamage.type", limit: "limit" }
  },
  "save-on-hit": {
    label: "A hit asks for a save, or a condition",
    rule: { when: "hit", limit: "turn", do: { save: { ability: "con", dcBest: ["str"], status: ["prone"] } } },
    fields: { ability: "do.save.ability", status: "do.save.status", seconds: "do.save.seconds", dc: "do.save.dc" }
  },
  "push-on-hit": {
    label: "A hit pushes the target",
    rule: { when: "hit", limit: "turn", if: { otherMaxSize: "lg" }, do: { push: 10 } },
    fields: { feet: "do.push", size: "if.otherMaxSize" }
  },
  "damage-each-turn": {
    label: "Its effect deals damage at the start of each turn",
    rule: { when: "turnStart", holder: "effect", do: { damageSelf: { formula: "1d6", type: "fire" } } },
    fields: { formula: "do.damageSelf.formula", type: "do.damageSelf.type" }
  },
  "save-each-turn": {
    label: "Its effect ends on a save at the end of each turn",
    rule: { when: "turnEnd", holder: "effect", do: { repeatSave: {} } },
    fields: { when: "when" }
  },
  "advantage-while": {
    label: "Advantage on attacks while its effect lasts",
    rule: { when: "attack", holder: "effect", do: { advantage: true } },
    fields: {}
  },
  "hindered-while": {
    label: "Disadvantage on attacks while its effect lasts",
    rule: { when: "attack", holder: "effect", do: { disadvantage: true } },
    fields: {}
  },
  "resist-while": {
    label: "Resistance while its effect lasts",
    rule: { when: "hurting", holder: "effect", do: { resist: ["fire"] } },
    fields: { types: "do.resist" }
  },
  "aura-saves": {
    label: "Allies near it save better",
    rule: { when: "save", holder: "aura", radius: 10, do: { bonus: "@prof" } },
    fields: { radius: "radius", bonus: "do.bonus" }
  },
  "reaction-ac": {
    label: "Reaction: raise the AC against a hit",
    rule: { when: "hitBy", ask: true, cost: "reaction", spend: { uses: true }, do: { ac: "2" } },
    fields: { bonus: "do.ac" }
  },
  "reaction-reduce": {
    label: "Reaction: take less damage from a hit",
    rule: { when: "hitBy", ask: true, cost: "reaction", spend: { uses: true }, do: { reduceDamage: "1d10" } },
    fields: { formula: "do.reduceDamage" }
  },
  "reroll-save": {
    label: "Spend a use to roll a failed save again",
    rule: { when: "selfSaveFailed", ask: true, spend: { uses: true }, do: { reroll: { mode: "replace" } } },
    fields: {}
  },
  "kill-temp-hp": {
    label: "Temporary HP when it drops an enemy",
    rule: { when: "kill", if: { hostile: true }, do: { tempHp: "@prof" } },
    fields: { formula: "do.tempHp" }
  },
  "area-each-turn": {
    label: "Its area acts again on whoever starts a turn there",
    rule: { when: "zoneTurnStart", holder: "zone", do: { replay: {} } },
    fields: { when: "when" }
  }
};

/** A rule from a recipe, with these values in it. Unknown names are an error, so a typo does not go unnoticed. */
export function build(id, values = {}) {
  const recipe = RECIPES[id];
  if (!recipe) throw new Error(`There is no recipe called "${id}".`);
  const rule = structuredClone(recipe.rule);
  for (const [name, value] of Object.entries(values)) {
    const path = recipe.fields[name]?.split(".");
    if (!path) throw new Error(`"${id}" has no field "${name}". It has: ${Object.keys(recipe.fields).join(", ")}.`);
    const last = path.pop();
    path.reduce((at, key) => (at[key] ??= {}), rule)[last] = value;
  }
  return rule;
}
