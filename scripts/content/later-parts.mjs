/**
 * What a spell does after it was cast, where the data of dnd5e or of an import asks for the slot, and often for the
 * action, once more. spell → part → what it costs: "action", "bonus", "reaction", or "" for nothing.
 * A part goes by its name, or by its kind when it has none. Read by foundry/later.mjs.
 */
export const LATER = {
  "armor-of-agathys": { "frost damage": "" },
  "aura-of-vitality": { "start of turn heal": "" },
  "banishing-smite": { "banishment save": "" },
  "blinding-smite": { "end of turn save": "" },
  "conjure-animals": { save: "" },
  "conjure-fey": { "teleport and attack": "bonus" },
  "cordon-of-arrows": { save: "" },
  "dimension-door": { damage: "" },
  "flaming-sphere": { save: "" },
  "fount-of-moonlight": { "blinding reaction": "reaction" },
  "guardian-of-faith": { save: "" },
  "hunger-of-hadar": { "start of turn damage": "", "end of turn save": "" },
  "lightning-arrow": { save: "" },
  "acid-arrow": { "lingering acid damage": "" },
  "melfs-acid-arrow": { "lingering acid damage": "" },
  "prismatic-spray": { "indigo save (con)": "", "violet save (wis)": "" },
  "searing-smite": { "start of turn save": "" },
  "staggering-smite": { "stun save": "" },
  "tashas-bubbling-cauldron": { "withdraw potion": "bonus" },
  "thunderous-smite": { "save vs. push": "" },
  "witch-bolt": { "bonus action damage": "bonus" },
  "wrathful-smite": { "frightened save": "" },
  "yolandes-regal-presence": { "emanation save": "" }
};

/** The same button casts it and goes on with it: it is paid again only when the caster no longer concentrates on it. */
export const GOES_ON = {
  "alter-self": { "aquatic adaptation": "action", "change appearance": "action", "natural weapons": "action" },
  "control-water": { "create whirlpool": "action", "flood, part, or redirect": "action" },
  "detect-thoughts": { "sense thoughts": "action", "probe deeper": "action" },
  "grasping-vine": { attack: "bonus" },
  scrying: { "create sensor": "" },
  telekinesis: { save: "action" },
  "vampiric-touch": { attack: "action" }
};
/** What casting it costs, where the data has no more than "special". */
export const CAST_WITH = { "plant-growth": { overgrowth: "action" } };
/** These take the place of what the spell did until now, so its Concentration begins again. */
export const REPLACES = new Set(["alter-self", "control-water"]);
