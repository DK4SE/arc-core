<img src="assets/strip.webp" alt="" width="100%">

<p align="center"><a href="README.md">Home</a> · <a href="ROADMAP.md">Roadmap</a> · <b>Changelog</b> · <a href="docs/README.md">Documents</a></p>

# Changelog

What is new for whoever plays, and for other modules. Dates and downloads are under **Releases**.

## 0.1.0

The first version, for playtests.

### The whole fight

- **ARC conducts the fight.** Who is surprised, Initiative and ties, the start and the end of each turn, Legendary Actions between two turns, and the question whether the fight is over: one after the other, and the turn passes last. The GM can always pass it at once.
- **It goes on after a reload**, also in the middle of a question.
- **Four switches** for its questions, in _Settings → Rules → The fight_.
- **The seals are honest.** ARC checks every sentence of a monster's text. What it does not carry out is said on the seal and under **Why?**, as **For the table**.
- **The page of the book** behind a rule is shown under **Why?**, on the seal and in the rule editor.
- How all of it works: [The engine](docs/how-it-works.md).

### Combat

- **Attacks, saves, damage and healing** from one click on an item, with Advantage and everything else that counts explained under **Why?**
- **Damage** is worked out for all targets first and taken at the same time, with Resistance, Vulnerability, Immunity and reductions step by step.
- **Conditions and effects** with their duration, Concentration, Exhaustion and death saves.
- **Reactions** such as Shield, Counterspell and Opportunity Attacks are offered to their owner, with a time limit.
- **Action economy:** action, Bonus Action, Reaction, movement, free hands, and one use at a time for each creature.
- **Undo** on every card. It gives back what the use cost too, down to the last potion, and takes away the areas and creatures it brought.
- Characters fall Unconscious at 0 Hit Points and wake up when they have some again, also when the GM types them on the sheet.

### Rules

- Spells, classes, feats, species, items and monsters of the 2024 content in dnd5e: see [Coverage](docs/coverage.md).
- The English text of monsters and items is read when their data says too little.
- A creature that uses "your spell save DC" without having been summoned by a spell gets a note on the card: the DC is only its own.
- Monsters that another module imported: whom a feature is for, how far it reaches and which conditions it gives are read from its text when the data only says "self" or puts every condition into one effect.
- dnd5e's own monsters whose numbers differ from the 2024 Monster Manual are set right when they are brought into the world, and the GM is told which. What somebody typed stays.
- Where a monster gives one condition or another, or one of several effects, it is asked which. Whoever the text spares passes the save without a roll.
- "Or 12 damage if the target is Grappled, plus 4 Acid damage": every part of such an attack is counted, also when an import splits it.
- A Multiattack has only as many attacks with each weapon as it says: one Bite and two Tentacles, not three Bites.
- A monster holds only as many creatures as it has claws or tentacles for.
- Where two areas of the same spell overlap, the stronger one acts.
- Banishment, Maze and the Ethereal Plane: nothing on the map reaches a creature that is elsewhere.
- A rule editor for each item, and a switch for each mechanic.

### Movement and surroundings

- Left-click to walk, with the way drawn in a fight. The token stays selected, also when the hand moves a little during the click. Right-click for a menu: follow, conditions, jumping, climbing and more, and the attacks while Shift is held.
- Areas that move, cover, line of sight, light, torches, hiding, falling and forced movement.
- Distances, cover, sight and pushes go by where a token really is, also while it is still walking on the screen.
- A melee attack walks around a wall to get to its target.
- Following outside a fight: a band walks in a row, without walking over each other, and nobody ends up behind a wall. It also works while the GM looks at another window.

### For the table

- **A welcome window, with a die that watches you.** The GM is led through three steps: the way in, how much ARC does, how to help the playtest. Each player sees one page with what they need to know. It opens once, and again after an update.
- Three levels of automation: Essentials, Assisted and Full. The GM can set some settings for everyone. The settings have pages at the side, a search, and a mark on what was changed.
- House rules, all off at first: Flanking, tables for critical hits and for a natural 1, time that goes by outside combat.
- A seal beside each item of the sheet says who carries it out.
- **Report a bug** opens a page on GitHub with the report filled in. Nothing is sent before you press the button there.

### For other modules

- A public API with rules, stages, hooks and a contract for interfaces: see [API](docs/developers/api.md).

### Bug fixes

Found while playing real fights in Foundry, and corrected in this version. Click a line to open it.

<details>
<summary><b>The course of a fight</b>: 7</summary>

- The next creature could act while the end of the turn before was still being rolled.
- A Legendary Action of several parts, such as the Pounce of a dragon, let the turn pass after its first part. The movement it had given was lost.
- Burning oil could hurt twice in one turn.
- An effect made at the end of a turn counted from the wrong turn.
- A monster whose Hit Points were typed to 0 did not die, and kept its Legendary Actions.
- Hit Points typed on one creature went unnoticed while ARC was changing another.
- Auras went on while their owner was Stunned, Paralyzed or Unconscious. Those that do not stop, such as a stench, still go on.

</details>

<details>
<summary><b>Monsters</b>: 31</summary>

- The **Eye Rays** of a beholder, a death tyrant, a spectator and a beholder zombie were left to the user. ARC rolls the ray, rolls again for one that was used this turn, and then asks for its target.
- "Uses Eye Rays **three times**" counted as once.
- The Multiattack of an imported monster spent the action by itself, so ARC then asked about each of its attacks whether to go on without an action.
- A creature that a player summoned belonged to the GM alone. The players of the summoner play it.
- Sentences that nobody carried out were passed over in silence: 350 of them, in 503 monsters. None is now.
- The seals promised too much: 98.1% of the actions and traits of dnd5e's monsters without a gap. It is 92.8%.
- The poison of a roper's tentacle stayed after the grapple was over.
- The petrifying bite of a cockatrice had no end. It ends after 24 hours.
- Damage without a type met no Resistance: the slam of an otyugh, the Life Drain of a wight, the bite of a giant fire beetle, the charge of a giant seahorse, a smothering rug.
- Leaving the corpse of a kraken or a giant toad knocked the dead monster Prone, not whoever got out.
- A Displacer Beast, a Tarrasque and an Animal Lord affected creatures of any size.
- Whoever saved against a yeti or a troglodyte was not immune for an hour.
- The burning aura of an azer went on while it was Incapacitated.
- The stenches of two ghasts shared one save, and one immunity.
- The Telekinetic Ray of a beholder could make its target Incapacitated.
- New, and the same for every monster that has it:
  - Advantage while Bloodied, taking aim, a condition picked by a die, a condition that comes with another;
  - Avoidance, Resistance in shadows, no healing nearby, barbs that hurt whoever holds on;
  - a pull, a second creature that is hurt by the same hit, a grapple that is harder to escape;
  - swarms and elementals share the space of others.
- **Venomous Spew** of the Giant Insect (centipede) poisoned the insect itself. It asks for a target now, reaches 10 feet, and takes the Bonus Action.
- Monsters that give one condition **or** another gave both: Pixie, Githzerai Psion, Satyr Revelmaster, Animal Lord. ARC asks which one.
- An imported Basilisk turned its target to stone at the first failed save. It takes a second one.
- An imported Purple Worm, Behir, Remorhaz or Tarrasque left whoever it swallowed Prone.
- An otyugh could bite three times with its Multiattack. It has one Bite and two Tentacles.
- A dao had five attacks. It has three of one kind, or two of the other.
- A crab with two claws could hold any number of creatures.
- Damage that was left out: the Acid of a mimic's Bite, the arrow of a solar, the wail of a banshee.
- A darkmantle covered its target without the Advantage it needs.
- The tentacles of a grell: the repeated save ended the hold, not the poison.
- A wight and an otyugh did the wrong type of damage where only the text names it.
- Undead Fortitude also worked against a Critical Hit and Radiant damage.
- 74 of dnd5e's own monsters have the numbers of the book when they are brought into the world:
  - the reach of dragons, nagas, big snakes, a kraken, a mimic and others: an ancient gold dragon reached 5 feet, not 15;
  - resistances and immunities that were missing, for a badger, a cloaker, a death dog, a deva, a gray ooze and others;
  - breaths that came back only on a 6, and not on a 5: seven dragons, a tarrasque, a minotaur, a centaur trooper;
  - the type of damage of an ankheg, a barbed devil, a giant crab and others, and the Poison of a swarm of venomous snakes;
  - half damage on a success where the text gives none, and none where it gives half.
- The Drone of a chasme, the song of a harpy and others lasted a day: that was the time of the immunity, not of the effect. The Roar of a lion lasted a minute.
- The Engulf of a blob of annihilation ended after a minute, and its damage each turn was left out.

</details>

<details>
<summary><b>Spells and features</b>: 36</summary>

- Two paladins next to each other added both Auras of Protection. Only one counts, with everything that comes with it. When the two auras differ, the creature chooses, and can change it with a right-click.
- An Incapacitated paladin kept the bonus of its own aura.
- Counterspell: the card showed the name of the spell before anybody had answered. Others see only that a spell is being cast.
- Shield and Defensive Duelist were offered only when they would help, which gave the roll away. They are offered at every hit, without the total.
- Hold Person and other spells with nothing but a save told everybody that the target was no Humanoid. The slot is spent and the target seems to have made its save. The GM alone reads the reason.
- Spirit Guardians and Conjure Woodland Beings asked for a save when they were cast. They ask when a creature and the area come together, and at the end of its turn.
- Shield is offered when Magic Missile is cast at its owner, and no dart hurts.
- Rage ends when the barbarian is Incapacitated, unless it is persistent. An attack on a friend no longer keeps it going.
- Superior Defense, Cloak of Shadows, Elemental Attunement, Stride of the Elements, Unbreakable Majesty, Invoke Duplicity, Wrath of the Sea and Bulwark of Force end when their owner is Incapacitated.
- Aura of Protection and others are off while their paladin is Incapacitated.
- Healing gives a dead creature nothing.
- The vibrations of Quivering Palm can be ended without harm.
- Envenom Weapons: its poison ignores Resistance, and hurts again at each failed save.
- Evasion and Elusive went on for a creature that was Paralyzed or Stunned by an effect that did not say Incapacitated as well.
- Whoever is Incapacitated cannot swap Initiative with Alert.
- Portent can be used once a turn.
- A summoned spirit without a command takes the Dodge action.
- About 30 spells took a second slot and a second action for their later parts, such as the extra damage of Witch Bolt or the save of a Prismatic Wall. The later part keeps the level and the Concentration of the spell.
- A spell cast from a feature or an item counted as the spell with a slot of that turn.
- Healing and harm in an area with creatures "of your choice" also reached the wrong side: Mass Cure Wounds, Holy Aura, Slow, Weird, Intimidating Presence, Mace of Terror, Pipes of Haunting.
- Spells for one kind of creature worked on everybody: Hold Person, Charm Person, Animal Friendship, Dominate Beast, Awaken, Holy Water, Turn Undead and others.
- An ally who agrees to it had to save against Levitate, Enlarge/Reduce, Seeming and the like.
- Spirit Guardians cut the Speed to a quarter and slowed its own caster. Crusader's Mantle added its die twice.
- Aura of Purity, Circle of Power and Crusader's Mantle gave their effect once more on top of the area.
- Geas, Heroism, Aura of Life, Spike Growth, Meld into Stone and Holy Nimbus hurt or healed at the moment they were cast.
- Silence did not protect from Thunder damage.
- Fear let its targets save again while they still saw the caster.
- Prismatic Wall works layer by layer.
- Counterspell could not answer a spell cast at a hit, such as Divine Smite. The attack still counts, the slot comes back, and the Bonus Action is wasted.
- Quivering Palm:
  - its vibrations stayed after they were ended, so the 10d12 could be repeated without end;
  - ending them hurt a creature that had none;
  - two creatures could have them at once: a new one now ends the old;
  - ending them can take the place of one attack of the Attack action;
  - they lasted 20 days for everybody, and now last as many days as the Monk has levels.
- Dodge also helped against attackers the dodger cannot see.
- Draconic Flight went on while Incapacitated.
- Two areas of the same spell, one over the other, both hurt a creature. Only one acts.
- Whoever carried a Shield was offered the spell Shield when hit.
- Psychic Veil ended with any attack or spell. Only damage done or a forced save ends it.
- A spell cast for free counted as the one spell with a slot of that turn.

</details>

<details>
<summary><b>Items</b>: 7</summary>

- A Cloak of Displacement does nothing while the Speed of its owner is 0, whatever the reason.
- Potions and Boots of Speed take a Bonus Action, and so does lighting a lamp or a torch with a Tinderbox.
- The Scimitar of Speed attacked for free. It has one more attack on each turn, for a Bonus Action.
- Pearl of Power gives back one slot, not three levels of slots.
- Dust of Disappearance rolls how long it lasts, once for everybody, and ends for whoever attacks or casts.
- Talisman of Pure Good and Talisman of Ultimate Evil: some creatures have Disadvantage on the save.
- Creatures that pass a save without rolling did so against monsters only, not against items and spells.

</details>

<details>
<summary><b>On the map</b>: 3</summary>

- A click with a small slip of the hand let go of the token and did not send it.
- Followers walked over their leader and over each other.
- Back from the Ethereal Plane with no free space near, nobody was told.

</details>
