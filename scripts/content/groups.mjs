/** Where the settings window lists each mechanic. What is not here is a spell, or comes from another module. */
import { BASICS } from "./basics.mjs";
import { MASTERIES } from "./masteries.mjs";
import { BY_CLASS } from "./phb2024-classes.mjs";
import { FEATS } from "./phb2024-feats.mjs";
import { MORE_BY_GROUP } from "./phb2024-more.mjs";
import { MAGIC_ITEMS } from "./magic-items.mjs";
import { MONSTERS } from "./monsters.mjs";

const list = text => text.trim().split(/\s+/);
/** The tables sorted by what they do, not by class: which class each of their features belongs to. */
const ALSO = {
  "Rules for everyone": list("heroic-inspiration hide help-attack caltrops ball-bearings healers-kit"),
  Barbarian: list(`rage mindless-rage relentless-rage persistent-rage vitality-of-the-tree brutal-strike brutal-stagger
    brutal-sunder frenzy divine-fury reckless-attack zealous-presence intimidating-presence retaliation fanatical-focus`),
  Bard: list(`bardic-inspiration countercharm cutting-words peerless-skill superior-inspiration beguiling-magic
    leading-evasion`),
  Cleric: list(`divine-strike blessed-strikes blessed-strikes-divine-strike blessed-strikes-potent-spellcasting
    channel-divinity channel-divinity-cleric sear-undead warding-flare guided-strike disciple-of-life blessed-healer
    supreme-healing`),
  Druid: list(`elemental-fury elemental-fury-potent-spellcasting elemental-fury-primal-strike primal-strike lunar-form
    archdruid`),
  Fighter:
    list(`action-surge tactical-shift tactical-mind tactical-master heroic-warrior eldritch-strike studied-attacks indomitable survivor
    psionic-power parry-maneuver riposte precision-attack trip-attack pushing-attack menacing-attack goading-attack
    disarming-attack distracting-strike maneuvering-attack feinting-attack sweeping-attack`),
  Monk: list(`monks-focus flurry-of-blows open-hand-technique addled elemental-attunement elemental-epitome
    stunning-strike hand-of-harm deflect-attacks disciplined-survivor self-restoration perfect-focus
    uncanny-metabolism`),
  Paladin: list(`aura-of-protection aura-of-courage aura-of-devotion aura-of-warding undying-sentinel glorious-defense
    elder-champion vow-of-enmity natures-wrath abjure-foes restoring-touch`),
  Ranger: list(`foe-slayer hunters-prey superior-hunters-prey superior-hunters-defense horde-breaker colossus-slayer
    dreadful-strikes dread-ambusher precise-hunter shadowy-dodge natures-veil`),
  Rogue: list(`sneak-attack assassinate steady-aim uncanny-dodge cunning-strike improved-cunning-strike devious-strikes
    knocked-out homing-strikes rend-mind elusive stroke-of-luck evasion`),
  Sorcerer:
    list(`careful-spell heightened-spell subtle-spell distant-spell quickened-spell empowered-spell seeking-spell bend-luck
    tides-of-chaos elemental-affinity-acid elemental-affinity-cold elemental-affinity-fire
    elemental-affinity-lightning elemental-affinity-poison psychic-defenses`),
  Warlock: list(`eldritch-smite lifedrinker repelling-blast radiant-soul hurl-through-hell dark-ones-blessing
    dark-ones-own-luck beguiling-defenses`),
  Wizard: list(`empowered-evocation potent-cantrip sculpt-spells overchannel arcane-ward illusory-self
    spell-resistance`),
  "Feats and fighting styles": list(`thrown-weapon-fighting great-weapon-fighting dueling interception protection
    great-weapon-master savage-attacker crusher crusher-critical slasher slasher-critical piercer tavern-brawler
    charger shield-master defensive-duelist grappler sentinel mage-slayer telekinetic lucky heavy-armor-master
    elemental-adept-acid elemental-adept-cold elemental-adept-fire elemental-adept-lightning elemental-adept-thunder
    boon-of-irresistible-offense boon-of-combat-prowess boon-of-fate boon-of-recovery`),
  Species: list(`celestial-revelation fires-burn frosts-chill hills-tumble storms-thunder stones-endurance brave
    dwarven-resilience fey-ancestry relentless-endurance adrenaline-rush gnomish-cunning resourceful`),
  Monsters: list(`pack-tactics blood-frenzy bloodied-frenzy parry magic-resistance undead-fortitude`)
};
const SPELLS_GROUP = "Spells";
export const GROUPS = [
  "Rules for everyone",
  "Actions",
  "Weapon Masteries",
  ...Object.keys(BY_CLASS),
  "Feats and fighting styles",
  "Species",
  SPELLS_GROUP,
  "Monsters",
  "Magic items",
  "Other modules"
];

const PLACES = new Map();
const put = (ids, group) => ids.forEach(id => PLACES.has(id) || PLACES.set(id, group));
for (const [group, ids] of Object.entries(ALSO)) put(ids, group);
put(Object.keys(BASICS), "Rules for everyone");
put(Object.keys(MASTERIES), "Weapon Masteries");
for (const [group, table] of Object.entries(BY_CLASS)) put(Object.keys(table), group);
put(Object.keys(FEATS), "Feats and fighting styles");
put(Object.keys(MAGIC_ITEMS), "Magic items");
put(Object.keys(MONSTERS), "Monsters");
for (const [group, table] of Object.entries(MORE_BY_GROUP)) put(Object.keys(table), group);

const OURS = new Set([
  "basics",
  "masteries",
  "damage",
  "defence",
  "effects",
  "phb",
  "classes",
  "feats",
  "spells",
  "more",
  "magic",
  "monsters"
]);
export function groupOf({ id, rules, action }) {
  if (action) return "Actions";
  // Our own tables are named after their files; whatever another module registers has another source.
  return PLACES.get(id) ?? (rules.every(rule => !OURS.has(rule.source)) ? "Other modules" : SPELLS_GROUP);
}

/** Names that the identifier alone does not tell. */
const NAMES = {
  "basic-conditions": "Conditions change attack rolls",
  "basic-sight": "Unseen attackers and targets",
  "basic-range": "Long range, enemies within 5 ft and Heavy weapons",
  "basic-saves": "Conditions change saving throws",
  "basic-armor": "Armor without training",
  "basic-fire": "Burning: 1d4 fire each turn",
  "basic-water": "Fighting underwater",
  "basic-shelter": "Areas that keep spells out",
  "basic-held": "Damage shared with a creature that is held",
  grapple: "Grappled: Disadvantage against anyone but the grappler",
  ready: "Readied attack: when it can be made",
  "basic-legality": "What the rules do not allow",
  "help-attack": "Help: Advantage on the next attack"
};
/** An identifier drops the apostrophe. */
const OWNERS = new Set(
  list(`Commanders Hunters Natures Monks Physicians Ones Fires Frosts Hills Stones Storms Stalkers Crusaders Ottos Tashas
    Melfs Evards Jallarzis Yolandes Bigbys Mordenkainens`)
);
const SMALL = new Set(["of", "the", "and", "or", "to", "with", "against", "from", "into"]);
export function nameOf({ id, action }) {
  if (action) return action.label ?? id;
  if (NAMES[id]) return NAMES[id];
  const words = id.replace(/^mastery-/, "").split("-");
  return words
    .map((w, n) => (n && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .map(w => (OWNERS.has(w) ? w.replace(/s$/, "'s") : w))
    .join(" ");
}
