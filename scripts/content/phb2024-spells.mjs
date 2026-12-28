/** Player's Handbook 2024: spells whose behaviour goes beyond their own attack, save, damage and effects. */
import { foeZone, zone } from "./effects.mjs";

const lasting = (when, act, cond) => ({ when, holder: "effect", ...(cond ? { if: cond } : {}), do: act });
const uses = (act, cond) => ({ when: "used", holder: "use", ...(cond ? { if: cond } : {}), do: act });
const cures = (...statuses) => uses({ cureAll: statuses });
const failed = act => ({ when: "saveFailed", holder: "use", do: act });
const aura = (when, radius, act, cond) => ({ when, holder: "aura", radius, ...(cond ? { if: cond } : {}), do: act });
/** Several effects are listed; the caster picks. */
const ONE = { when: "effects", holder: "use", do: { oneEffect: true } };
const TOGETHER = { when: "effects", holder: "use", do: { allEffects: true } };
const named = (name, cond) => ({
  when: "effects",
  holder: "use",
  ...(cond ? { if: cond } : {}),
  do: { effectNamed: name }
});
/** Something the caster can repeat with a Bonus Action on each of its turns while concentrating. */
const eachTurn = (act, more = {}) => ({
  when: "turnStart",
  holder: "concentration",
  ask: true,
  cost: "bonus",
  if: { inCombat: true },
  ...more,
  do: act
});
const each = (ids, rules) => Object.fromEntries(ids.map(id => [id, rules]));
const VITALITY = { pick: { who: "ally", self: true, within: 30, down: true }, healOther: "2d6" };
const NO_REACTIONS = { source: "no-reactions", name: "No Reactions", until: "targetStart" };

/** How the target of a spell saves, whatever its own features say. */
const saves = (act, cond) => ({ when: "targeted", holder: "use", if: cond, do: { [act]: true } });
const FIGHTING = saves("advantage", { inCombat: true, hostile: true });
const forbids = (text, cond) => lasting("beforeUse", { forbid: text }, cond);
/** What a spell held with Concentration lets its caster do on every later turn. */
const reminder = text => ({
  when: "turnStart",
  holder: "concentration",
  if: { inCombat: true },
  do: { note: text }
});
/** For dnd5e, a creature that nothing can make fall. */
const ALOFT = [{ key: "system.traits.ci.value", type: "add", value: "falling" }];
const HELD_BY_MIND = {
  source: "telekinesis",
  name: "Telekinetic Grip",
  status: ["restrained"],
  until: "sourceEnd"
};
const FEATHER = { ask: true, cost: "reaction", spend: { spell: true }, do: { autoSucceed: true } };

/** One word, obeyed on its next turn. What it does by moving is for the table to move. */
const STILL = [{ key: "system.attributes.movement.multiplier", type: "override", value: "0" }];
const order = (word, note, { still, status, idle = true } = {}) => ({
  when: "saveFailed",
  holder: "use",
  ask: true,
  group: "command",
  label: `Command: ${word}`,
  do: {
    effect: {
      source: "command-word",
      name: `Command: ${word}`,
      until: "targetEnd",
      note,
      ...(still ? { changes: STILL } : {}),
      rules: [
        ...(status ? [lasting("turnStart", { status })] : [lasting("turnStart", { note })]),
        ...(idle ? [lasting("beforeUse", { forbid: `Command: ${note}` }, { cost: ["action", "bonus"] })] : [])
      ]
    }
  }
});

/** The effect of a spell that an importer left without one of its own. Its rules find it by the name of the spell. */
const unlessBrought = (effect, more = {}) => ({ ...failed({ effect }), if: { not: { bringsEffect: true } }, ...more });
const less = (key, value) => ({ key: `system.${key}`, type: "add", value });
const blindOrDeaf = status =>
  unlessBrought(
    { name: status === "blinded" ? "Blindness" : "Deafness", status: [status], seconds: 60 },
    { ask: true, group: "blindness-deafness", label: `Blindness/Deafness: ${status}` }
  );

export const SPELLS = {
  // Imported without effects
  "faerie-fire": unlessBrought({ name: "Faerie Fire", seconds: 60 }),
  bane: unlessBrought({
    name: "Bane",
    seconds: 60,
    changes: [
      ...["mwak", "rwak", "msak", "rsak"].map(way => less(`rolls.attack.${way}.bonus`, "-1d4")),
      less("rolls.ability.save.bonus", "-1d4")
    ]
  }),
  slow: unlessBrought({
    name: "Slow",
    seconds: 60,
    changes: [
      { key: "system.attributes.movement.multiplier", type: "multiply", value: "0.5" },
      less("attributes.ac.bonus", "-2"),
      less("abilities.dex.save.roll.bonus", "-2")
    ]
  }),
  banishment: unlessBrought({ name: "Banished", status: ["incapacitated"], seconds: 60 }),
  // No save: it is gone. planes.mjs keeps it out of reach.
  maze: {
    when: "used",
    holder: "use",
    do: {
      effect: { name: "Banished", seconds: 600, note: "Study action: Intelligence (Investigation) DC 20 to escape." }
    }
  },
  command: [
    order("Approach", "it moves toward the caster by the shortest way, and its turn ends within 5 feet.", {
      idle: false
    }),
    order("Drop", "it drops what it holds, and its turn ends.", { still: true }),
    order("Flee", "it spends its turn moving away by the fastest means."),
    order("Grovel", "it falls Prone, and its turn ends.", { still: true, status: "prone" }),
    order("Halt", "it does not move, and takes no action or Bonus Action.", { still: true })
  ],
  // How the target saves
  ...each(["charm-person", "charm-monster", "dominate-beast", "dominate-person", "dominate-monster"], FIGHTING),
  shatter: saves("disadvantage", { otherType: ["construct"] }),

  // Falling and rising
  "feather-fall": [
    { when: "falling", ...FEATHER },
    { when: "allyFalling", ...FEATHER, if: { allyNearSelf: 60 } },
    lasting("falling", { autoSucceed: true })
  ],
  levitate: [
    failed({ lift: 20, effect: { source: "levitate", name: "Held Aloft", seconds: 600, changes: ALOFT } }),
    lasting("aloft", { forbid: "It floats." }),
    // It comes down gently when the spell is over.
    lasting("ended", { effect: { source: "feather-fall", name: "Floating Down", until: "turnEnd" } })
  ],
  "reverse-gravity": [
    failed({
      lift: 100,
      effect: { source: "reverse-gravity", name: "Falling Upward", seconds: 60, changes: ALOFT },
      note: "it stops at the top of the area, or at a ceiling."
    }),
    lasting("aloft", { forbid: "It falls upward." })
  ],

  // What the target can no longer do
  befuddlement: forbids("Its mind is shattered: it cannot cast spells.", { spell: true }),
  "gaseous-form": forbids("It is a cloud of mist: it cannot attack or cast spells.", {
    any: [{ attack: true }, { spell: true }]
  }),
  "resilient-sphere": [
    failed({ effect: { source: "resilient-sphere", name: "Inside the Sphere", status: ["coverTotal"], seconds: 60 } }),
    forbids("Nothing passes through the sphere around it.", { any: [{ attack: true }, { spell: true }] })
  ],
  "contact-other-plane": failed({
    effect: { source: "contact-other-plane", name: "Shattered Mind", status: ["incapacitated"], seconds: 86400 }
  }),
  telekinesis: [
    failed({ effect: HELD_BY_MIND, note: "you can move it up to 30 feet, also into the air." }),
    {
      when: "turnStart",
      holder: "concentration",
      ask: true,
      label: "Telekinesis (your action)",
      if: { inCombat: true },
      do: {
        pick: { who: "enemy", within: 60 },
        save: { ability: "str", ...HELD_BY_MIND, note: "You can move it up to 30 feet, also into the air." },
        mark: "action"
      }
    }
  ],
  friends: [
    lasting("damagedBy", { endEffect: true }),
    {
      when: "used",
      holder: "concentration",
      if: { any: [{ attack: true }, { forcesSave: true }, { dealsDamage: true }], not: { item: ["friends"] } },
      do: { endEffect: true }
    }
  ],
  "compelled-duel": {
    when: "used",
    holder: "concentration",
    if: {
      hostile: true,
      any: [{ attack: true }, { spell: true }],
      not: [{ otherEffectMine: "compelled-duel" }, { item: ["compelled-duel"] }]
    },
    do: { endEffect: true }
  },
  "crown-of-madness": [
    lasting("turnStart", {
      note: "before it moves, it uses its action for a melee attack against a creature the caster picks."
    }),
    reminder("keep control with a Magic action, or the spell ends.")
  ],
  "grasping-vine": [
    {
      when: "hit",
      holder: "use",
      if: { otherMaxSize: "huge" },
      do: {
        effect: {
          source: "grasping-vine",
          name: "Held by the Vine",
          status: ["grappled"],
          seconds: 60,
          save: { ability: "str" }
        },
        note: "it is pulled up to 30 feet toward the vine."
      }
    },
    reminder("the vine can attack again with a Bonus Action.")
  ],
  "steel-wind-strike": uses({ note: "you can teleport next to one of the targets." }),
  "power-word-fortify": { when: "damage", holder: "use", do: { share: "even" } },

  // Only the creatures the caster chooses: allies are left out.
  ...each(["conjure-barrage", "conjure-volley", "destructive-wave", "word-of-radiance"], {
    when: "targeted",
    holder: "use",
    if: { not: { hostile: true } },
    do: { spare: "99" }
  }),

  // The spell is a summon for dnd5e, which leaves its own effect behind. It ends like Invisibility does.
  // The item of dnd5e heals 1 Hit Point with a Bonus Action. What is left of them after a day is thrown away by hand.
  goodberry: uses({
    conjure: { uuid: "Compendium.dnd5e.spells24.Item.phbutlMagicalBer", quantity: 10 },
    note: "the berries last 24 hours."
  }),
  "feign-death": [
    uses(
      {
        effect: {
          name: "Feign Death",
          status: ["blinded", "incapacitated"],
          seconds: 3600,
          changes: [{ key: "system.attributes.movement.multiplier", type: "override", value: "0" }]
        }
      },
      { not: { bringsEffect: true } }
    ),
    lasting("hurting", {
      resist: "acid bludgeoning cold fire force lightning necrotic piercing poison radiant slashing thunder".split(" ")
    }),
    lasting("afflicted", { immune: ["poisoned"] })
  ],
  // The weapon that was enchanted attacks at once.
  "true-strike": uses({ strike: { with: "enchanted", orNear: true } }, { activityName: "enchant" }),
  harm: failed({ lowerMaximum: "necrotic" }),
  mislead: uses({
    effect: { to: "self", source: "invisibility", name: "Mislead", status: ["invisible"], seconds: 3600 }
  }),

  // Kills
  disintegrate: {
    when: "kill",
    holder: "use",
    do: { status: ["dead"], note: "its body and what it carries turn to gray dust." }
  },
  "finger-of-death": {
    when: "kill",
    holder: "use",
    if: { otherType: ["humanoid"] },
    do: { note: "it rises at the start of your next turn as a Zombie that obeys you. Use Raise Zombie on the item." }
  },

  // Turn after turn
  "expeditious-retreat": [uses({ dash: true }), eachTurn({ dash: true })],
  "delayed-blast-fireball": {
    when: "turnEnd",
    holder: "concentration",
    if: { inCombat: true },
    do: { regain: { item: "delayed-blast-fireball", by: "1" } }
  },
  "call-lightning": reminder("you can call down another bolt with a Magic action (Lightning Strike)."),
  sunbeam: reminder("you can create a new beam with a Magic action."),
  "flaming-sphere": [
    reminder("you can move the sphere up to 30 feet with a Bonus Action."),
    ...zone("zoneTurnEnd", { around: 5 }),
    ...zone("zoneArrives", { around: 0 })
  ],
  "spiritual-weapon": reminder("you can move the weapon up to 20 feet and attack again with a Bonus Action."),
  ...each(["arcane-hand", "bigbys-hand"], reminder("you can move the hand and use it again with a Bonus Action.")),
  ...each(["arcane-sword", "mordenkainens-sword"], reminder("you can move the sword and attack with a Bonus Action.")),
  "storm-of-vengeance": reminder("the storm changes: use the entry of this turn on the item."),
  "time-stop": uses({ note: "you take {1d4 + 1} turns in a row. It ends if you affect another creature." }),

  // Conditions that end
  heal: cures("blinded", "deafened", "poisoned"),
  "mass-heal": cures("blinded", "deafened", "poisoned"),
  "power-word-heal": cures("charmed", "frightened", "paralyzed", "poisoned", "stunned"),
  "protection-from-poison": cures("poisoned"),
  "remove-curse": cures("cursed"),
  ...each(["revivify", "true-resurrection"], cures("dead", "unconscious")),
  // Four days of -1 each: a Long Rest takes one away.
  ...each(
    ["raise-dead", "resurrection"],
    [
      cures("dead", "unconscious"),
      TOGETHER,
      { when: "rested", holder: "effect", limit: "turn", if: { effectName: "sickness" }, do: { endEffect: true } }
    ]
  ),
  "dispel-magic": uses({ dispel: true }),

  // Its two damages are for a stone that breaks around the caster.
  "meld-into-stone": uses({
    noDamage: true,
    note: "if the stone is partly destroyed, the caster is expelled, Prone, and takes 6d6 Force damage; if it is destroyed, 50."
  }),
  // Copying another spell costs nothing more. Anything else wears the caster out.
  wish: [
    named("none"),
    {
      when: "used",
      holder: "use",
      ask: true,
      label: "Wish Stress (used for something other than copying a spell)",
      do: {
        effect: {
          to: "self",
          source: "wish-stress",
          name: "Wish Stress",
          changes: [{ key: "system.abilities.str.value", type: "override", value: "3" }]
        },
        note: "it lasts 2d4 days. Until a Long Rest, each spell cast deals 1d10 Necrotic per spell level to the caster, and there is a 33 percent chance of never casting Wish again."
      }
    }
  ],
  // The damage of its form comes later: when the target defies the order.
  geas: [
    { when: "used", holder: "use", do: { noDamage: true } },
    failed({ note: "whenever it goes directly against the order, 5d10 Psychic damage, once a day at most." })
  ],

  // One effect out of several
  "bestow-curse": [
    ONE,
    lasting("attack", { disadvantage: true }, { effectName: "attacks", otherIsOrigin: true }),
    lasting(
      "turnStart",
      {
        save: {
          ability: "wis",
          dc: "effect",
          name: "Cursed: takes the Dodge action",
          source: "cursed-dodge",
          status: ["dodging"],
          until: "targetStart",
          rules: [
            {
              when: "beforeUse",
              holder: "effect",
              if: { cost: ["action"] },
              do: { forbid: "The curse makes it take the Dodge action." }
            }
          ]
        }
      },
      { effectName: "actions" }
    ),
    {
      when: "hit",
      holder: "mark",
      if: { effectName: "resilience" },
      do: { addDamage: { formula: "1d8", type: "necrotic" } }
    }
  ],
  "blindness-deafness": [ONE, blindOrDeaf("blinded"), blindOrDeaf("deafened")],
  ...each(["enlarge-reduce", "imprisonment", "eyebite", "calm-emotions"], ONE),
  contagion: [ONE, lasting("save", { disadvantage: true }, { effectNamesAbility: true })],
  "ray-of-enfeeblement": [
    named("Brief Enfeeblement", { saved: true }),
    named("Enervated"),
    lasting("attack", { disadvantage: true, consume: true }, { effectName: "brief" })
  ],
  "flesh-to-stone": [
    unlessBrought({ name: "Turning to Stone", status: ["restrained"], seconds: 60 }),
    named("Unable to Move", { saved: true }),
    named("Turning to Stone")
  ],
  "power-word-stun": [named("Stunned", { otherMaxHp: 150 }), named("No Movement")],
  // "Grapple/Shove" is one or the other.
  "unarmed-strike": ONE,
  // Duplicates, or the days of a penalty: they come together.
  ...each(["mirror-image", "monks-focus"], TOGETHER),
  "divine-word": [
    named("Death", { otherMaxHp: 20 }),
    named("Blinded, Deafened, Stunned", { otherMaxHp: 30 }),
    named("Blinded, Deafened", { otherMaxHp: 40 }),
    named("Deafened", { otherMaxHp: 50 }),
    named("(none)")
  ],
  ...each(
    ["irresistible-dance", "ottos-irresistible-dance"],
    [named("Short Dance", { saved: true }), named("Irresistible Dance")]
  ),

  // Auras
  "aura-of-life": [
    aura("hurting", 30, { resist: ["necrotic"] }),
    aura("turnStart", 30, { healOther: "1" }, { selfStatus: ["unconscious"] }),
    // The Hit Point of its form is for whoever starts a turn with none.
    uses({ noDamage: true })
  ],
  "aura-of-purity": [
    named("none"),
    aura("hurting", 30, { resist: ["poison"] }),
    aura(
      "save",
      30,
      { advantage: true },
      { againstStatus: ["blinded", "charmed", "deafened", "frightened", "paralyzed", "poisoned", "stunned"] }
    )
  ],

  // Turn after turn
  // No action needed: when it is cast, and at the start of every turn.
  "aura-of-vitality": [
    uses(VITALITY, { not: { healing: true } }),
    { when: "turnStart", holder: "concentration", ask: true, if: { inCombat: true }, do: VITALITY }
  ],
  "witch-bolt": [
    ...["hit", "miss"].map(when => ({
      when,
      holder: "use",
      ...(when === "hit" ? { if: { not: { bringsEffect: true } } } : {}),
      do: { effect: { source: "witch-bolt", name: "Witch Bolt", seconds: 60 } }
    })),
    eachTurn({
      pick: { who: "enemy", within: 60, effect: "witch-bolt" },
      damageOther: { formula: "1d12", type: "lightning" }
    })
  ],
  "swift-quiver": [
    uses({ strike: { with: "basic", orNear: true, times: "2" } }),
    {
      when: "used",
      holder: "concentration",
      ask: true,
      cost: "bonus",
      if: { attack: true, weapon: true, ranged: true, ownTurn: true },
      do: { strike: { orNear: true, times: "2" } }
    }
  ],
  blink: [
    named("(none)"),
    uses({ effect: { to: "self", source: "blink", name: "Blink", seconds: 60 } }),
    lasting("turnEnd", {
      chance: {
        die: 6,
        atLeast: 4,
        do: {
          effect: { to: "self", source: "blinked", name: "Blinked Away", status: ["ethereal"], until: "sourceStart" }
        }
      }
    })
  ],
  haste: lasting(
    "ended",
    {
      effect: {
        source: "haste-lethargy",
        name: "Lethargy",
        status: ["incapacitated"],
        until: "targetEnd",
        changes: [{ key: "system.attributes.movement.multiplier", type: "override", value: "0" }]
      }
    },
    { not: { effectName: "lethargy" } }
  ),

  // Damage
  "power-word-kill": { when: "damage", holder: "use", if: { otherMaxHp: 100 }, do: { slay: true } },
  "chromatic-orb": {
    when: "damageRolled",
    holder: "use",
    if: { matchingDice: true },
    do: { strike: { target: "near", within: 30, ask: true } }
  },
  "lightning-arrow": ["hit", "miss"].map(when => ({
    when,
    ask: true,
    cost: "bonus",
    spend: { slot: 3 },
    if: { weapon: true, any: [{ ranged: true }, { thrown: true }] },
    do: {
      ...(when === "hit"
        ? { replaceDamage: { formula: "(@slot + 1)d8", type: "lightning" } }
        : { damageOther: { formula: "floor((@slot + 1)d8 / 2)", type: "lightning" } }),
      burst: { ability: "dex", formula: "(@slot - 1)d8", type: "lightning", within: 10, others: true }
    }
  })),
  "fount-of-moonlight": [
    lasting("hurting", { resist: ["radiant"] }, { bareEffect: true }),
    lasting(
      "hit",
      { addDamage: { formula: "2d6", type: "radiant" } },
      { melee: true, bareEffect: true, any: [{ weapon: true }, { unarmed: true }] }
    ),
    {
      when: "damagedBy",
      holder: "effect",
      ask: true,
      cost: "reaction",
      if: { otherWithin: 60, sees: true },
      do: { save: { ability: "con", status: ["blinded"], until: "sourceEnd" } }
    }
  ],
  "beacon-of-hope": {
    when: "damage",
    holder: "everyone",
    label: "Beacon of Hope",
    if: { healing: true, otherEffect: "beacon-of-hope" },
    do: { maximizeDamage: true }
  },

  // Penalties
  resistance: {
    when: "hurting",
    holder: "effect",
    limit: "turn",
    if: { effectNamesType: true },
    do: { lessen: "1d4" }
  },
  "heat-metal": lasting("attack", { disadvantage: true }),
  "synaptic-static": ["attack", "concentration"].map(when => lasting(when, { bonus: "-1d6" }, { bareEffect: true })),
  "starry-wisp": lasting("afflicted", { immune: ["invisible"] }),
  "arms-of-hadar": failed({ effect: NO_REACTIONS }),

  // Areas
  earthquake: [failed({ status: ["prone"], loseConcentration: true }), ...zone("zoneCasterTurnEnd")],
  "globe-of-invulnerability": {
    when: "zoneInside",
    holder: "zone",
    do: { effect: { name: "Globe of Invulnerability", status: ["spell-globe"] } }
  },
  "jallarzis-storm-of-radiance": [
    {
      when: "zoneInside",
      holder: "zone",
      do: { effect: { name: "Storm of Radiance", status: ["blinded", "deafened", "silenced"] } }
    },
    ...zone("zoneEnter zoneTurnEnd", { once: true })
  ],
  // The ability it was cast for: only with Eldritch Hex.
  hex: lasting("save", { disadvantage: true }, { originHas: ["eldritch-hex"], effectNamesAbility: true }),
  "yolandes-regal-presence": [
    failed({ status: ["prone"], push: 10 }),
    ...foeZone("zoneEnter zoneArrives zoneTurnEnd", { once: true })
  ],
  // The wall itself lets nobody through: this is the air that a broken section leaves.
  "wall-of-ice": zone("zoneEnter", { named: "Frigid Air" }),
  "conjure-animals": foeZone("zoneEnter zoneArrives zoneTurnEnd", { once: true, around: 10 }),
  silence: {
    when: "zoneInside",
    holder: "zone",
    do: {
      effect: {
        name: "Silence",
        status: ["silenced", "deafened"],
        changes: [{ key: "system.traits.di.value", type: "add", value: "thunder" }]
      }
    }
  },
  "antimagic-field": {
    when: "zoneInside",
    holder: "zone",
    do: { effect: { name: "Antimagic Field", status: ["antimagic"] } }
  }
};
