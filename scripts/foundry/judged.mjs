/** How much of one item on a sheet is carried out, judged by the code that plays it. The seals and the counts use it. */
import { account, leftOf, STORY } from "../engine/account.mjs";
import { classify } from "../engine/coverage.mjs";
import { strip } from "../engine/reader.mjs";
import { slips } from "../engine/traits.mjs";
import { setting } from "../shared.mjs";
import { actionOf, standsFor } from "./basic-actions.mjs";
import { rulesFor } from "./candidates.mjs";
import { onlyWords, textOf } from "./demands.mjs";
import { usesFor } from "./environment.mjs";
import { identifierOf } from "./facts.mjs";
import { planOf } from "./plans.mjs";
import { filled, htmlOf } from "./traits.mjs";

const activitiesOf = item => [...(item.system.activities ?? [])];
/**
 * Left out of the percentage, each by name. SHEET: a choice when a level is gained, or something dnd5e's own sheet
 * keeps (spell slots, proficiencies, spells always prepared, the number of a feature's dice). STORY: nothing a fight
 * asks for. What a fight could ask for and nobody carries out stays under "manual".
 */
const SHEET = new Set(
  `Divine Order: Protector|Primal Order: Warden|Improved Brutal Strike (2)|Primal Champion|Weapon Mastery|Bonus Proficiencies|Bonus Proficiency|Divine Domain
   |Expertise|Magical Discoveries|Magical Secrets|Spellcasting|Divine Order|Improved Blessed Strikes|Life Domain Spells
   |Circle of the Land Spells|Primal Order|Blessed Warrior|Druidic Warrior|Additional Fighting Style|Fighting Style
   |Lessons of the First Ones|Pact of the Tome|Body and Mind|Oath of Devotion Spells|Faithful Steed|Paladin's Smite
   |Slippery Mind|Deft Explorer|Draconic Spells|Metamagic|Contact Patron|Eldritch Invocations|Fiend Spells
   |Mystic Arcanum|Pact Magic|Evocation Savant|Scholar|Ability Score Improvement|Magic Initiate|Skilled|Abyssal|Chthonic
   |Infernal|Draconic Ancestry|Elven Lineage|Fiendish Legacy|Forest Gnome|Giant Ancestry|Gnomish Lineage|High Elf
   |Keen Senses|Otherworldly Presence|Skillful|Versatile|Black Dragon Ancestor|Blue Dragon Ancestor
   |Brass Dragon Ancestor|Bronze Dragon Ancestor|Copper Dragon Ancestor|Gold Dragon Ancestor|Green Dragon Ancestor
   |Red Dragon Ancestor|Silver Dragon Ancestor|White Dragon Ancestor`
    .split("|")
    .map(s => s.trim())
);
const TALES = new Set(
  `Beast Spells|Druidic|Thieves' Cant|Memorize Spell|Ritual Adept|Trance|Magnificent Mansion|Alarm|Arcane Lock|Augury|Awaken
   |Clone|Commune|Commune with Nature|Control Weather|Create Food and Water|Create or Destroy Water|Creation|Demiplane
   |Divination|Instant Summons|Druidcraft|Elementalism|Fabricate|Find Traps|Find the Path|Gate|Gentle Repose
   |Guards and Wards|Hallow|Identify|Illusory Script|Knock|Legend Lore|Tiny Hut|Locate Animals or Plants
   |Locate Creature|Locate Object|Magic Mouth|Mending|Message|Mirage Arcane|Move Earth|Passwall|Planar Ally
   |Prestidigitation|Purify Food and Drink|Reincarnate|Rope Trick|Sending|Simulacrum|Speak with Dead|Stone Shape
   |Amulet of Proof against Detection and Location|Apparatus of the Crab|Bag of Devouring|Bag of Holding
   |Bead of Nourishment|Instant Fortress|Mysterious Deck|Eyes of Minute Seeing|Folding Boat|Marvelous Pigments
   |Potion of Longevity|Efficient Quiver|Ring of Mind Shielding|Robe of Useful Items|Rod of Security|Rope of Climbing
   |Sovereign Glue|Feather Token (Swan Boat)|Feather Token (Tree)|Universal Solvent|Wand of Secrets|Well of Many Worlds
   |Pipe of Smoke Monsters|Talisman of the Sphere|Lantern of Revealing|Wand of Enemy Detection`
    .split("|")
    .map(s => s.trim())
);
/** A spell scroll without a spell is only a form to fill in. */
export const asideOf = name =>
  SHEET.has(name) || /^Spell Scroll, /.test(name) ? "sheet" : TALES.has(name) ? "story" : null;
/** dnd5e's own use of it pays with one thing and gives another back: Font of Magic, Magical Cunning. */
export const trades = item =>
  activitiesOf(item).some(a =>
    (a.consumption?.targets ?? []).some(t => /^\s*(?:-|max\(-|floor\(-|min\(-)/.test(String(t.value ?? "")))
  );

/** Played by code of their own instead of a rule: actions of a turn, sight, saves and movement. */
const ELSEWHERE = new Set(
  `two-extra-attacks three-extra-attacks thirsting-blade devouring-blade two-weapon-fighting deflect-energy
   naturally-stealthy darkness daylight fog-cloud darkness-aura eversmoking-bottle plant-growth ring-of-invisibility
   legendary-resistance flyby spider-climb incorporeal-movement jumper
   standing-leap running-leap aberrant-ground life-bond reactive reactive-heads multiple-heads aura-expansion
   improved-brutal-strike eldritch-master
   slippers-of-spider-climbing`.split(/\s+/)
);
const changes = effects => [...effects].reduce((n, e) => n + (e.system?.changes ?? e.changes ?? []).length, 0);
export function levelOf(item) {
  if (ELSEWHERE.has(identifierOf(item))) return "rule";
  const found = rulesFor(item, identifierOf(item));
  return classify({
    rules: found.rules.length,
    fromText: found.from === "description",
    activities: activitiesOf(item).map(a => ({ type: a.type, effects: a.effects?.length ?? 0 })),
    effects: [...item.effects].length,
    passiveChanges: changes(item.effects) + (Number(item.system.magicalBonus) ? 1 : 0)
  });
}
/** Lines of dnd5e's own that only repeat the numbers of the sheet. */
const NUMBERS = /^(?:(?:hit|attack|damage|save|heal(?:ing)?|check|average|extended|gt|format=long)\b[^a-z]*)+$/i;
const isNumbers = text => NUMBERS.test(text);
/** What becomes of each sentence of a monster's trait or action: engine/account.mjs. Nothing for all other items. */
function accountOf(item) {
  if (item.actor?.type !== "npc" || !["feat", "weapon"].includes(item.type) || !setting("textReader")) return [];
  const activities = activitiesOf(item).map(a => ({ id: a.id, type: a.type, cost: a.activation?.type ?? "" })),
    byHand = ELSEWHERE.has(identifierOf(item)) || levelOf(item) === "rule" || /^multiattack/i.test(item.name),
    names = [...(item.actor.items ?? [])].map(i => i.name),
    // What dnd5e tells the GM about its own data is no rule.
    text = strip(filled(item))
      .split(/\bFoundry Note\b/)[0]
      .trim(),
    heals = activities.some(a => a.type === "heal"),
    kind = activities.some(a => a.cost) ? "action" : "trait";
  if (byHand || !text) return [];
  return account({ text, name: item.name, kind, activities }, { names }).map(line =>
    isNumbers(line.text) || (heals && /\bregains? (?:a number of )?hit points\b/i.test(line.text))
      ? { ...line, state: "system" }
      : line
  );
}
/** The sentences that nobody carries out: the seal and the card say them. */
export const leftFor = item => leftOf(accountOf(item));

/** A monster's text is also a plan, one of the game's actions, or what a hit brings. */
export function monsterLevel(item) {
  const activities = activitiesOf(item),
    plain = levelOf(item);
  // dnd5e places the bat of a vampire as a creature of its own; the rest is for the GM.
  if (identifierOf(item) === "shape-shift" && activities.every(a => a.type === "summon")) return "partly";
  if (plain === "rule") return plain;
  const lines = accountOf(item),
    does = activities.length > 0 || lines.some(l => ["system", "rule", "heard"].includes(l.state));
  if (lines.length && lines.every(l => l.state === "story")) return "story";
  if (does && leftOf(lines).length) return "partly";
  const text = textOf(item),
    said = [...(text.hit ?? []), ...(text.stages ?? []).flatMap(s => s.clauses ?? [])].length > 0 || !!text.save;
  if (plain === "text" || said || planOf(item) || slips(strip(htmlOf(item))) || /^multiattack/i.test(item.name))
    return "text";
  if (activities.some(a => onlyWords(a) || actionOf(a))) return "text";
  return plain === "manual" && STORY.test(strip(htmlOf(item))) ? "story" : plain;
} /** Feats that are one of the game's actions, and gear that is only worn or eaten. */
const NAMED = /^(?:dash|disengage|hide|search)$/i,
  PLAIN = new Set(["clothing", "food"]);
const GEAR = ["weapon", "equipment", "consumable", "tool", "loot", "container"];
/** For an item on a sheet: a level of engine/coverage.mjs, or null for gear that does nothing. */
export function judge(item) {
  const monster = item.actor?.type === "npc" && (item.type === "feat" || item.type === "weapon"),
    level = monster ? monsterLevel(item) : levelOf(item);
  if (level !== "manual") return level;
  if (trades(item)) return "data";
  if (
    activitiesOf(item).some(
      a => usesFor(a) || standsFor(a) || (item.type === "feat" && NAMED.test(item.name) && actionOf(a))
    )
  )
    return "rule";
  if (PLAIN.has(item.system.type?.value) && !item.system.rarity) return null;
  if (Number(item.system.armor?.value) > 0) return "passive";
  if (GEAR.includes(item.type) && !activitiesOf(item).length) return null;
  return asideOf(item.name) ?? level;
}
