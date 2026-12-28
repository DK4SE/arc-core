<img src="../../assets/strip.webp" alt="" width="100%">

<p align="center"><a href="../../README.md">Home</a> · <a href="../README.md">Documents</a> · <a href="README.md">Overview</a> · <b>Rules</b> · <a href="api.md">API</a> · <a href="testing.md">Testing</a> · <a href="cases.md">Cases</a> · <a href="decisions.md">Decisions</a> · <a href="rule-sheet.md">Rule sheet</a></p>

# Writing rules

Everything is a block: **when** something happens, **if** something is true, **do** this.

```js
"sneak-attack": { when: "hit", limit: "turn", if: { … }, do: { addDamage: { formula: "…", type: "weapon" } } }
```

| To add                                                                    | Write one block in                                                                                                                        |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Something every creature follows (conditions, range, what is not allowed) | `scripts/content/basics.mjs`                                                                                                              |
| A weapon mastery                                                          | `scripts/content/masteries.mjs`                                                                                                           |
| An action without an item, for the right-click menu (Grapple, Help)       | `scripts/content/actions.mjs`                                                                                                             |
| A feature or spell that adds damage                                       | `scripts/content/damage.mjs`                                                                                                              |
| Attack modifiers, reactions, rerolls, saves                               | `scripts/content/defence.mjs`                                                                                                             |
| Effects over time and areas                                               | `scripts/content/effects.mjs`                                                                                                             |
| More of the 2024 Player's Handbook: classes, feats and species, spells    | `scripts/content/phb2024-classes.mjs`, `phb2024-feats.mjs`, `phb2024-spells.mjs`, `phb2024-more.mjs` (and `phb2024.mjs`, the first batch) |

Magic items are in `scripts/content/magic-items.mjs`. Traits of monsters need no list: `scripts/engine/traits.mjs` reads them.

In the rules window of an item, **Start from** offers ready-made rules (extra damage, a save each turn, a Reaction that raises the AC…) as a form to fill in. They are in `scripts/content/recipes.mjs`.

Words worth knowing for bigger features:

| Word                                                                         | Does                                                                                                                       | Example                                            |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `when: "casting"`                                                            | Choices before a spell is rolled                                                                                           | Metamagic, Overchannel                             |
| `when: "aiming"`                                                             | Choices before an attack is rolled                                                                                         | Brutal Strike, Feinting Attack                     |
| `strike`                                                                     | Makes one more attack, on the same creature or one nearby                                                                  | Riposte, Cleave, Flurry of Blows                   |
| `splash`, `burst`                                                            | Damage to one more creature, or a save for everyone near                                                                   | Sweeping Attack, Ice Knife                         |
| `rerollDice`                                                                 | Rolls the lowest damage dice again                                                                                         | Empowered Spell, Piercer                           |
| `resist`, `absorb`, `immune`                                                 | Protects from damage or conditions, also from an aura                                                                      | Aura of Warding, Arcane Ward, Aura of Courage      |
| `group: "name"`                                                              | Only one choice of the group at a time. `pickMore` raises that number, `waive` makes one free                              | Metamagic, Improved Cunning Strike, Relentless     |
| `pick`                                                                       | The rule is about other creatures than the one at hand: who, how far, how many                                             | Rally, Bulwark of Force                            |
| `foes: true` on an aura                                                      | Burdens enemies instead of helping allies                                                                                  | Corona of Light, Elder Champion                    |
| `when: "allyMissed"`, `"allyDropped"`, `"attackNearby"`, `"otherTurnStart"`  | Something happened to someone else                                                                                         | Guided Strike, Soul of Vengeance, Holy Nimbus      |
| `when: "ended"`                                                              | The effect is over                                                                                                         | Haste                                              |
| `when: "zoneInside"`                                                         | A condition for as long as someone is in the area                                                                          | Silence                                            |
| `replaceDamage`, `retype`, `slay`                                            | Other dice, another type, or no roll at all                                                                                | Lightning Arrow, Transmuted Spell, Power Word Kill |
| `when: "targeted"` with `advantage` or `disadvantage`                        | How this target saves against this spell                                                                                   | Charm Person in a fight, Shatter on a Construct    |
| `when: "reached"` with `turnToMiss`                                          | What never reaches a creature                                                                                              | Globe of Invulnerability                           |
| `when: "falling"`, `"approached"`, `"aloft"`                                 | It falls, an enemy comes within reach, it hangs in the air                                                                 | Slow Fall, a readied attack, Levitate              |
| `check`, `escape`, `lift`, `share`                                           | An ability check first, a way out of a grapple, a way up, healing that is shared out                                       | Stabilize, Break free, Levitate, Preserve Life     |
| `teleport`, `crossPlanes`, `recoverSlots`                                    | A place chosen on the map, the Ethereal Plane and back, spent slots of one's choice                                        | Fey Step, Ethereal Jaunt, Arcane Recovery          |
| `stride: { half, safe, by }`                                                 | Movement on top of the turn's; `safe` feet provoke no Opportunity Attacks; `by` is `fly` or `swim`                         | Tactical Shift, Remarkable Athlete                 |
| `when: "effects"` with `effectNamed`, `oneEffect` or `allEffects`            | Which of an item's effects count: by a condition, by choice, or all without a question                                     | Divine Word, Eyebite, Mirror Image                 |
| `replay: { once, named, type, damageType, around }`                          | Rolls an activity again for who is in an area; `once` for one time each turn, `around` for feet around a summoned creature | Moonbeam, Conjure Animals                          |
| `areaOnly`, `noDamage`, `rays`                                               | Nothing at the cast, no damage at the cast, one ray drawn for each target                                                  | Web, Wall of Fire, Prismatic Spray                 |
| `if: { pierced: true }`                                                      | The other one perceives it with Blindsight or Truesight                                                                    | Blur, Mirror Image                                 |
| `conjure`                                                                    | Puts something of dnd5e's compendiums on the sheet; Undo takes it away                                                     | Goodberry                                          |
| `distant` with `if: { beyondRange: true }`                                   | A longer range, asked only when the target is too far                                                                      | Distant Spell                                      |
| `decoy`                                                                      | Someone else takes the place of the target                                                                                 | Redirect Attack                                    |
| `halves`, `damageHeld`                                                       | Half of the damage, and as much for whoever is held                                                                        | Cloaker                                            |
| `detach`, `noRest`, `lowerMaximum`                                           | Pulls off what clings; a rest without benefit; a maximum lowered by the damage taken of that type                          | Stirge, Rakshasa, Harm                             |
| `shapeShift`                                                                 | Another shape, chosen from the ones in the item's own text                                                                 | Werewolf, Doppelganger                             |
| `if: { clingsToOther }`                                                      | It holds on to that very creature                                                                                          | Darkmantle                                         |
| `if: { selfWears, clungTo, sharesDamage }`                                   | Something worn; something that clings to it; damage shared with whoever it holds                                           | Ring of Invisibility                               |
| `spend: { activity: "Paralyze" }`                                            | Pays with the uses of that activity, when each power of the item has its own                                               | Rod of Lordly Might                                |
| `burst: { dc, notSelf }`                                                     | A DC of its own; whoever does it is left out                                                                               | Hammer of Thunderbolts                             |
| `storeDice`, `setDie`                                                        | Dice rolled ahead, and used later in place of a d20                                                                        | Portent                                            |
| `when: "checkFailed"` with `refund`                                          | A failed check with a known DC; the die comes back when it was not enough                                                  | Tactical Mind, Peerless Skill                      |
| `strike: { with: "enchanted" }`, `if: { enchanted: true }`, `endEnchantment` | An attack with the enchanted weapon; only with that weapon; ends the enchantment                                           | True Strike, Sacred Weapon, Dagger of Venom        |
| `endMine: "quivering-palm"`, `if: { selfEffectTheirs }`                      | Ends that effect of its own, whoever has it; it has that effect from the other creature                                    | Quivering Palm                                     |
| `strike: { anyone: true }`                                                   | The attack may land on anyone in reach                                                                                     | Confusion                                          |
| `behaves: { die, rows }`                                                     | Rolls on a table at the start of a turn. A row has `upTo`, `text`, and `still`, `idle` or `attacks`                        | Confusion, Gibbering                               |
| `save: { dc: "effect" }`                                                     | The DC of whoever gave the effect                                                                                          | Bestow Curse                                       |
| `finish: 25`, `addDamage` with `shelters`                                    | What is left with that few Hit Points is destroyed; extra damage that comes back as Temporary Hit Points                   | Mace of Smiting, Executioner's Axe                 |
| `if: { natural20 }`, `if: { spentBeyond }`                                   | A 20 on the die, not any Critical Hit; more charges spent than that                                                        | Vorpal Sword, Ring of the Ram                      |
| `mastery`, `unharmed`, `addInitiative`, `criticalFrom`                       | Another mastery, no damage on a save, a better Initiative, a death save that counts as 20                                  | Tactical Master, Shield Master, Tandem Footwork    |
| `when: "aimedAt"`                                                            | It is the target of a spell that cannot miss                                                                               | Shield against Magic Missile                       |
| `when: "unable"`                                                             | It has just become Incapacitated, in any way                                                                               | Rage, Superior Defense                             |
| `avoids`                                                                     | No damage on a successful save, half on a failure, for every ability                                                       | Avoidance                                          |
| `if: { sparedByHolder: "immune-stench" }`                                    | It is immune to this aura of this creature, or of its kind                                                                 | "Immune to this ghast's Stench for 24 hours"       |
| `steady: true` on an aura                                                    | It does not stop while its owner is Incapacitated                                                                          | A stench                                           |
| `pick: { held: true }`                                                       | Whoever it grapples, or whoever grapples it                                                                                | Barbed Hide                                        |
| `unresisted: true` on damage                                                 | Ignores Resistance to that type                                                                                            | Envenom Weapons                                    |

Whole times have a name of their own, in `scripts/content/blocks.mjs`: `untilUnable`, `untilGiverUnable`, `lasting`. Use them instead of writing the rule out.

The words are listed in `scripts/engine/rules.mjs` (moments, holders, actions) and `scripts/engine/conditions.mjs` (every `if`). A new `if` is one line there. A new `do` is one line in `rules.mjs` and one short function in `scripts/foundry/perform.mjs` (acts on creatures) or `attack.mjs` (changes the roll).

An item uses the first of these that exists:

1. Rules written on the item (right-click it → **ARC rules**)
2. **Behaves like** another feature, chosen in the same window
3. The rule book, by dnd5e identifier
4. Its English description, only for clauses that are fully understood

Everything also uses the item's own attack, save, damage and effects.

An import such as "Sneak Attack (3d6)" or "Channel Divinity: Turn Undead" is recognised by its name when its identifier is not in the book.

Other modules can add both, from the hook `arc-core.ready`:

```js
Hooks.on("arc-core.ready", api => {
  api.register({ "my-feature": { when, if, do } });
  api.registerActions({ disarm: { label: "Disarm", icon: "hand", on: "enemy", rule: { when: "used", do: { … } } } });
});
```

## Where things are

- `scripts/content`: the rules, as data
- `scripts/engine`: conducts the fight (`conductor`, `fight`), reads the blocks (`rules`), and carries a use out stage by stage (`executor`), understands the text of attacks (`clauses`), and lines up changes to one creature (`lanes`). No Foundry here, so it runs in the tests
- `scripts/foundry`: one use from start to finish (`flow`), one attack (`attack`), everything that is not a use (`happen`, with `turns`, `opportunity` and `hazards`), saves, choices and payment (`choices`), what blocks do (`perform`), what a monster's text asks for (`demands`) and tells it to do (`plans`), the card during a use (`progress`), every document change (`authority`)
- `scripts/world`: the world check (`scan` only looks, `repair` keeps a copy and repairs)
- `scripts/settings-data.mjs`: every setting, as data. `scripts/content/groups.mjs`: where each mechanic is listed in the settings window
- `scripts/ui`: the mouse (`pointer` hands clicks to `aiming`, `moves`, `menu` and `preview`), cards and windows
