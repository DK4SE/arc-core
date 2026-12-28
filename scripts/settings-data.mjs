/**
 * Every setting, as data. Three windows are drawn from this list, settings.mjs registers it, and shared.mjs reads it.
 *   scope   "client": each person decides for themselves. The rest is the GM's, for the whole table
 *   table   a person's own, and the GM can decide it for everyone: what the mouse does and how rolls are made
 *   levels  its value in Essentials, Assisted and Full. Without them it is nobody's business but the user's: `default`
 *   asks    on, it asks more. The rest does more when it is on
 *   needs   means nothing while that other setting is off
 */
const WHEN = { always: "Always", combat: "In combat", never: "Never" };
export const SETTINGS = {
  enabled: {
    tab: "start",
    name: "ARC is on",
    hint: "For this whole world. The die with the eye in the token controls does the same.",
    type: Boolean,
    default: true
  },
  playerSaves: {
    tab: "rolls",
    group: "Dice",
    name: "Player saving throws",
    hint: "Roll them automatically, or let each player roll in the dnd5e dialog.",
    type: String,
    choices: { auto: "Roll automatically", ask: "Ask the player" },
    levels: ["ask", "ask", "auto"]
  },
  rollDialog: {
    tab: "rolls",
    group: "Dice",
    name: "Show the attack roll dialog",
    hint: "Lets you add a situational bonus or change the attack mode before each attack.",
    type: Boolean,
    levels: [true, false, false],
    asks: true
  },
  hitChance: {
    tab: "rolls",
    group: "Dice",
    name: "Show the chance to hit",
    hint: "Players can work out an enemy's Armor Class from it.",
    type: String,
    choices: { all: "Everyone", gm: "GM only" },
    levels: ["gm", "all", "all"]
  },
  quickUse: {
    tab: "rolls",
    group: "Using things",
    scope: "client",
    table: true,
    name: "Choose the spell slot first, and roll the rest",
    hint: "The level is asked as soon as you pick the spell, before the target. dnd5e's window does not open. Off: it opens after the target.",
    type: Boolean,
    levels: [false, true, true]
  },
  multiattack: {
    tab: "rolls",
    group: "Using things",
    scope: "client",
    table: true,
    name: "Carry out a Multiattack",
    hint: "Using Multiattack makes all its attacks, one after the other. Also features that say 'makes one Claw attack'.",
    type: String,
    choices: { same: "Same target while it is up", each: "Choose each target", never: "Never" },
    levels: ["never", "each", "same"]
  },
  ammo: {
    tab: "rolls",
    group: "Using things",
    scope: "client",
    table: true,
    name: "Ammunition of a shot",
    hint: "Asked only when more than one kind fits the weapon. The attack roll dialog has the same choice: with it, nothing else asks.",
    type: String,
    choices: { weapon: "The one chosen on the weapon", ask: "Ask at each shot" },
    default: "weapon"
  },
  knockOut: {
    tab: "rolls",
    group: "Using things",
    scope: "client",
    name: "Knock out instead of killing",
    hint: "Your melee attacks that would drop a creature to 0 HP leave it Unconscious with 1 HP.",
    type: Boolean,
    default: false
  },
  askSurprise: {
    tab: "rules",
    group: "The fight",
    name: "Ask who is surprised",
    hint: "When a fight begins. A surprised creature rolls Initiative with Disadvantage.",
    type: Boolean,
    levels: [false, true, true]
  },
  askTies: {
    tab: "rules",
    group: "The fight",
    name: "Ask who goes first in a tie",
    hint: "The players decide between their characters, and the GM wherever a monster is in it. Off: dnd5e's own order.",
    type: Boolean,
    levels: [false, true, true]
  },
  legendaryOffers: {
    tab: "rules",
    group: "The fight",
    name: "Offer Legendary Actions",
    hint: "At the end of another creature's turn, to whoever has uses left. The turn waits for the one that is chosen.",
    type: Boolean,
    levels: [false, true, true]
  },
  offerEnd: {
    tab: "rules",
    group: "The fight",
    name: "Offer to end the fight",
    hint: "Once all enemies are down. Asked again only when that changes.",
    type: Boolean,
    levels: [false, true, true]
  },
  economy: {
    tab: "rules",
    group: "The turn",
    name: "Count actions and attacks",
    hint: "In a fight: one action a turn, Extra Attack, Multiattack, the extra attack of Light weapons, Action Surge and Haste.",
    type: Boolean,
    levels: [false, true, true]
  },
  legality: {
    tab: "rules",
    group: "The turn",
    name: "Warn when the rules do not allow it",
    hint: "Action, Bonus Action or Reaction spent, a second spell slot in a turn, silence, antimagic, rage. It can still be used.",
    type: Boolean,
    levels: [false, true, true]
  },
  freeHands: {
    tab: "rules",
    group: "The turn",
    needs: "legality",
    name: "Count the hands",
    hint: "What is equipped is in hand: weapons, a shield, a torch that burns, and whoever is held. Somatic and Material components, two-handed weapons, a grapple and a new torch need one free. The Bar says so at any time; it asks only in a fight.",
    type: String,
    choices: { characters: "Characters", all: "Everyone", never: "Nobody" },
    levels: ["never", "characters", "characters"]
  },
  cover: {
    tab: "rules",
    group: "Cover, light and terrain",
    name: "Cover from the map",
    hint: "+2 or +5 to Armor Class and Dexterity saves behind walls. For a low wall, say how much it covers in the wall's own window.",
    type: Boolean,
    levels: [false, true, true]
  },
  coverCreatures: {
    tab: "rules",
    group: "Cover, light and terrain",
    name: "Creatures in the way give Half Cover",
    hint: "Off: shooting past an ally or an enemy is as easy as any other shot.",
    type: Boolean,
    levels: [false, false, true],
    needs: "cover"
  },
  light: {
    tab: "rules",
    group: "Cover, light and terrain",
    name: "Light and hiding affect who sees whom",
    hint: "On scenes with token vision: darkness, magical darkness, fog, senses and the Hide action.",
    type: Boolean,
    levels: [false, false, true]
  },
  plainView: {
    tab: "rules",
    group: "Cover, light and terrain",
    name: "Ending a turn in plain view ends hiding",
    hint: "A hidden creature may cross the open and strike. If its turn ends where an enemy can see it, it is found.",
    type: Boolean,
    levels: [false, false, true],
    needs: "light"
  },
  environment: {
    tab: "rules",
    group: "Cover, light and terrain",
    name: "Terrain that matters",
    hint: "Regions a GM marked as water, fog or a hazard, webs and oil that catch fire. Set it in the window of a region.",
    type: Boolean,
    levels: [false, false, true]
  },
  clearAreas: {
    tab: "rules",
    group: "Cover, light and terrain",
    name: "Remove instantaneous areas",
    hint: "The area of a Fireball leaves the map once it is resolved. Areas that last, such as Web, stay.",
    type: Boolean,
    levels: [false, true, true]
  },
  masteries: {
    tab: "rules",
    group: "Weapons",
    name: "Weapon Masteries",
    hint: "All of them. A single one is switched off under Spells and features.",
    type: Boolean,
    levels: [true, true, true]
  },
  askMasteries: {
    tab: "rules",
    group: "Weapons",
    name: "Ask before Push and Topple",
    hint: "The rules let the attacker leave them out. Off: they always happen.",
    type: Boolean,
    levels: [true, true, false],
    asks: true,
    needs: "masteries"
  },
  autoPush: {
    tab: "rules",
    group: "Weapons",
    name: "Move pushed and pulled creatures",
    hint: "Off: move them by hand. A Shove from the menu always moves its target.",
    type: Boolean,
    levels: [false, true, true]
  },
  markDead: {
    tab: "rules",
    group: "Life and death",
    name: "Mark creatures at 0 HP",
    hint: "Monsters become Dead, characters Unconscious. Undo reverts it.",
    type: Boolean,
    levels: [false, true, true]
  },
  deathSaves: {
    tab: "rules",
    group: "Life and death",
    name: "Death saving throws",
    hint: "Rolled when a dying character starts its turn. Damage at 0 HP counts as failed saves, and a very big hit kills.",
    type: Boolean,
    levels: [false, true, true]
  },
  falling: {
    tab: "rules",
    group: "Life and death",
    name: "Falling",
    hint: "In a fight, a creature with nothing to hold it lands, takes 1d6 for each 10 feet and falls Prone. Feather Fall and Slow Fall are offered.",
    type: Boolean,
    levels: [false, false, true]
  },
  ethereal: {
    tab: "rules",
    group: "Life and death",
    name: "Ethereal Plane",
    hint: "Ethereal creatures only affect, and are only affected by, each other. They go through walls, and coming back inside someone hurts.",
    type: Boolean,
    levels: [false, false, true]
  },
  reactions: {
    tab: "reactions",
    name: "Choices and Reactions",
    hint: "Who is asked when a rule spends something (Shield, Divine Smite, Lucky).",
    type: String,
    choices: { all: "Players and GM", players: "Players only", none: "Nobody: never offer them" },
    default: "all"
  },
  promptSeconds: {
    tab: "reactions",
    name: "Seconds to answer",
    hint: "A choice left unanswered counts as no.",
    type: Number,
    range: { min: 5, max: 60, step: 5, unit: " s" },
    levels: [30, 30, 20]
  },
  opportunity: {
    tab: "reactions",
    name: "Opportunity Attacks",
    hint: "Offered before a creature leaves reach. The owner decides.",
    type: Boolean,
    levels: [false, true, true]
  },
  promptWait: {
    tab: "reactions",
    name: "No time limit",
    hint: "Every question waits until it is answered. The fight waits with it.",
    type: Boolean,
    default: false
  },
  npcLegendary: {
    tab: "reactions",
    name: "Offer Legendary Resistance",
    hint: "The GM is asked when a monster that has it fails a save.",
    type: Boolean,
    levels: [true, true, true]
  },
  groundWalk: {
    tab: "movement",
    group: "The mouse",
    scope: "client",
    table: true,
    name: "Left-click the ground to walk there",
    hint: "Around walls and creatures. In combat the way shows under the mouse first, and the walk ends where the Speed does.",
    type: String,
    choices: WHEN,
    levels: ["never", "always", "always"]
  },
  clickAttack: {
    tab: "movement",
    group: "The mouse",
    scope: "client",
    table: true,
    name: "Left-click an enemy to attack",
    hint: "Makes the basic attack if the enemy is within reach. It never moves your token.",
    type: String,
    choices: WHEN,
    levels: ["never", "never", "combat"]
  },
  pathLook: {
    tab: "movement",
    group: "The mouse",
    scope: "client",
    name: "How the way is drawn",
    hint: "In a fight: green for the Speed, yellow for a Dash, red beyond.",
    type: String,
    choices: { squares: "Squares and a line", soft: "Soft circles", dots: "Small dots" },
    default: "squares"
  },
  gmClickAttack: {
    tab: "movement",
    group: "The mouse",
    scope: "client",
    gmOnly: true,
    name: "GM: left-click attacks too",
    hint: "Off: a GM's left click on an enemy selects it. The right-click menu works either way.",
    type: Boolean,
    default: false
  },
  moveLimit: {
    tab: "movement",
    group: "Moving",
    name: "In combat, stop at the Speed on the sheet",
    hint: "For right-clicks, drags and arrow keys, with the Speed of the way it moves: walk, fly, swim, climb or burrow. Outside combat movement is free.",
    type: Boolean,
    levels: [false, true, true]
  },
  pathPreview: {
    tab: "movement",
    group: "Moving",
    scope: "client",
    name: "Show the way under the mouse in combat",
    hint: "Green: what is left of the Speed. Yellow: with a Dash. Red: too far.",
    type: Boolean,
    levels: [false, true, true]
  },
  doorReach: {
    tab: "movement",
    group: "Moving",
    name: "Doors only from close by",
    hint: "A player opens, closes or unlocks a door only with a creature of theirs beside it. The GM always can.",
    type: Boolean,
    default: false
  },
  smoothWalk: {
    tab: "movement",
    group: "Moving",
    scope: "client",
    name: "Walk around corners without stopping",
    hint: "The token goes the whole way in one movement. Off: a short stop at every corner, where a click can end the walk.",
    type: Boolean,
    default: true
  },
  groundClick: {
    tab: "menu",
    group: "The right-click menu",
    scope: "client",
    table: true,
    name: "Right-click the ground for a menu",
    hint: "Every way of moving on the sheet, jumping, doors and actions.",
    type: String,
    choices: WHEN,
    levels: ["never", "always", "always"]
  },
  creatureMenu: {
    tab: "menu",
    group: "The right-click menu",
    scope: "client",
    name: "Right-click a creature for a menu",
    hint: "Attacks, following, conditions and more. Foundry's own buttons are in it too, and Alt and right-click opens them at once.",
    type: Boolean,
    levels: [false, true, true]
  },
  menuAttacks: {
    tab: "menu",
    group: "The right-click menu",
    scope: "client",
    name: "Attacks in the menu of a creature",
    hint: "Weapons, Unarmed Strike, Grapple, Shove and the like. Hold Shift before the click or while the menu is open.",
    type: String,
    choices: {
      shift: "Only with Shift",
      others: "At once for an enemy, with Shift for others",
      open: "At once for everyone"
    },
    default: "shift"
  },
  menuRed: {
    tab: "menu",
    group: "The right-click menu",
    scope: "client",
    name: "Attacks in red",
    type: Boolean,
    default: true
  },
  aimMode: {
    tab: "menu",
    group: "Aiming",
    scope: "client",
    table: true,
    name: "Choose targets on the map",
    hint: "With nobody targeted, an attack or a spell lets you click whom it is for.",
    type: Boolean,
    levels: [true, true, true]
  },
  keepTarget: {
    tab: "menu",
    group: "Aiming",
    scope: "client",
    name: "Whom you click stays targeted",
    hint: "The creature you attack, choose for a spell, or click without being able to select it. With Foundry's arrows around it, for everyone to see.",
    type: Boolean,
    default: true
  },
  attackLine: {
    tab: "menu",
    group: "Aiming",
    scope: "client",
    name: "Line from the attacker to the target",
    hint: "In a fight, with the mouse over someone. Its colour says how good the view is.",
    type: Boolean,
    default: true
  },
  anchorAreas: {
    tab: "menu",
    group: "Aiming",
    scope: "client",
    name: "Cones and lines start at the creature",
    hint: "The area of a breath weapon turns around it, after the mouse. Off: it is placed anywhere.",
    type: Boolean,
    levels: [false, true, true]
  },
  sheetAway: {
    tab: "menu",
    group: "Aiming",
    scope: "client",
    name: "Fold the sheet while a target is chosen",
    hint: "An attack or a spell used from the sheet leaves the map free, and the sheet comes back afterwards.",
    type: Boolean,
    default: true
  },
  releaseTargets: {
    tab: "menu",
    group: "Aiming",
    scope: "client",
    name: "Let go of the targets when the turn ends",
    hint: "At the end of a turn of one of your creatures.",
    type: Boolean,
    default: false
  },
  critMargin: {
    tab: "extras",
    group: "House rules",
    name: "Critical by a wide margin",
    hint: "A hit that beats the Armor Class by this much is a critical hit too. 0 turns it off.",
    type: Number,
    range: { min: 0, max: 20, step: 1, unit: "", zero: "Off" },
    default: 0
  },
  critTable: {
    tab: "extras",
    group: "House rules",
    name: "Critical hit table",
    hint: "A roll on a table of effects takes the place of the doubled dice.",
    type: String,
    choices: {
      never: "No: double the dice",
      ask: "The attacker chooses each time",
      always: "Always roll on the table"
    },
    default: "never"
  },
  fumble: {
    tab: "extras",
    group: "House rules",
    name: "Table for a natural 1",
    hint: "An attack that rolls a 1 also goes wrong in some way.",
    type: String,
    choices: { never: "No: it only misses", characters: "For characters", all: "For everyone" },
    default: "never"
  },
  flanking: {
    tab: "extras",
    group: "House rules",
    name: "Flanking",
    hint: "In melee, with an ally on the opposite side of the enemy and close to it. An old optional rule, not in the 2024 books.",
    type: String,
    choices: { never: "No", advantage: "Advantage", bonus: "+2 to hit" },
    default: "never"
  },
  worldClock: {
    tab: "extras",
    group: "House rules",
    name: "Time goes by outside combat",
    hint: "Six seconds of the world for six real ones, so torches burn down and spells end. Not while the game is paused.",
    type: Boolean,
    default: false
  },
  seals: {
    tab: "extras",
    group: "Character sheet",
    name: "Seals on the sheet",
    hint: "Beside each item: carried out by ARC, from its own data, in part, or by hand.",
    type: String,
    choices: { never: "No", gm: "Only for the GM", all: "For everyone" },
    default: "all"
  },
  textReader: {
    tab: "extras",
    group: "Advanced",
    name: "Read descriptions of unknown items",
    hint: "For homebrew in English. Only clauses that are fully understood are used.",
    type: Boolean,
    levels: [false, true, true]
  },
  liveEye: {
    tab: "extras",
    group: "Welcome window",
    scope: "client",
    name: "The eye in the die moves",
    hint: "Off: it stays open and still. It never moves when your computer asks for less motion.",
    type: Boolean,
    default: true
  },
  logLevel: {
    tab: "extras",
    group: "Advanced",
    scope: "client",
    name: "Tell the browser's console",
    hint: 'For whoever writes rules or modules. The window "What happened, and why" has the same, always.',
    type: String,
    choices: { errors: "Only errors", summary: "One line for each action", trace: "Every rule" },
    default: "errors"
  }
};
/** Name, icon, and what it is about. A fourth: the same for a player, who sees none of its table settings. */
export const TABS = {
  start: ["Start", "bolt", "How much ARC does by itself."],
  rolls: ["Rolls", "dice-d20", "Who rolls, and what is asked before it."],
  rules: ["Rules", "scale-balanced", "Which rules of the book ARC looks after."],
  reactions: ["Reactions", "rotate-left", "Who is asked, and how long the table waits."],
  movement: ["Movement", "computer-mouse", "What the mouse does on the map, and how far a creature goes."],
  menu: ["Menu and aiming", "crosshairs", "The right-click menu, and how a target is chosen."],
  extras: [
    "House rules",
    "flask",
    "What is not in the book, and what few tables need.",
    ["Advanced", "wrench", "For whoever writes rules or modules."]
  ],
  mechanics: ["Spells and features", "list-check", "One switch for each. All of them are on at first."]
};
/** How much is automatic. What each level turns on is in `levels`, above. */
export const LEVELS = {
  essentials: {
    name: "Essentials",
    icon: "feather",
    hint: "The table decides. The module does the sums.",
    does: ["Rolls, damage and effects", "Reactions are offered"],
    leaves: ["Movement, cover and light", "Counting actions", "Death saves"]
  },
  assisted: {
    name: "Assisted",
    icon: "handshake-angle",
    hint: "The usual rules, and the players roll their own saves.",
    does: ["Actions, movement and cover", "Opportunity Attacks", "Pushes, death saves"],
    leaves: ["Light and hiding", "Falling and terrain", "Rolling the players' saves"]
  },
  full: {
    name: "Full",
    icon: "bolt",
    hint: "Everything is on, and as little as possible is asked.",
    does: ["All of Assisted", "Light, hiding and falling", "Terrain and creatures in the way", "Every roll"],
    leaves: []
  }
};
const ORDER = Object.keys(LEVELS);
/** Until the GM chooses. */
export const FIRST_LEVEL = "assisted";
/** Kept, but not in the window as a setting of its own. */
export const KEPT = {
  level: FIRST_LEVEL,
  /** The version whose welcome window this person has seen. */
  welcomed: "",
  /** Identifiers of the mechanics this world switched off. */
  disabled: [],
  /** What the GM decided for everyone: { key: value }. Each person's own choice stays kept underneath. */
  table: {}
};
/** What a level decides. A house rule is the GM's own, whatever the level. */
export const LEVELED = Object.keys(SETTINGS).filter(k => SETTINGS[k].levels);
/** What the GM can decide for everyone. */
export const TABLE = Object.keys(SETTINGS).filter(k => SETTINGS[k].table);
/** How a setting comes: with a level, as that level has it. */
export function defaultOf(key, level = FIRST_LEVEL) {
  const { levels, default: plain = KEPT[key] } = SETTINGS[key] ?? {};
  return levels ? levels[ORDER.indexOf(level)] : plain;
}
/** A value in words, for the comparison of the levels. */
export function worded(key, value) {
  const { choices, range } = SETTINGS[key];
  return choices ? choices[value] : range ? `${value}${range.unit}` : value ? "On" : "Off";
}

/** A value from a file, or undefined when it does not fit the setting. */
export function valid(key, value) {
  const s = SETTINGS[key];
  if (!s) return undefined;
  if (s.type === Boolean) return typeof value === "boolean" ? value : undefined;
  if (s.choices) return Object.hasOwn(s.choices, value) ? value : undefined;
  const n = Number(value);
  return typeof value === "number" && n >= s.range.min && n <= s.range.max ? n : undefined;
}
