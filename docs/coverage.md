<img src="../assets/strip.webp" alt="" width="100%">

<p align="center"><a href="../README.md">Home</a> · <a href="guide.md">Player's guide</a> · <a href="playtest.md">Playtest</a> · <a href="limitations.md">Limitations</a> · <b>Coverage</b> · <a href="how-it-works.md">How it works</a> · <a href="developers/README.md">Developers</a></p>

# What ARC covers

How much of a fight is automatic, what is left to you, and how far it is tested.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="../assets/handled-dark.svg"><img src="../assets/handled-light.svg" alt="How much is automatic: spells 98.6%, class features 98.5%, feats 100%, species traits 100%, magic items 98.9%, monster actions and traits 92.8%" width="100%"></picture></p>

Counted by the module's own code, over the free 2024 content of dnd5e 6.1.2. It means that ARC knows what to do with the entry, **not** that every case was tried at a table: see [how far it is tested](#how-far-it-is-tested). Left out: what no fight asks for, such as Identify or a Bag of Holding.

**303 of 367 monsters** have nothing left to do by hand. For the others ARC says which sentences are yours, on the seal and under **Why?**

## What is automated

| System                     | What is automated                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Attacks**                | Advantage and Disadvantage from conditions, range, sight and cover; critical hits; masteries; extra damage; Multiattack  |
| **Saves and areas**        | Saves of every target, half damage, repeated saves, areas that act when someone enters or starts a turn there            |
| **Damage**                 | Resistance, Immunity, Vulnerability, reductions, Temporary Hit Points, damage that heals                                 |
| **Conditions and effects** | Applied, timed and removed; immunities respected; the result is checked after it is applied                              |
| **Reactions**              | Shield, Counterspell, Parry, Opportunity Attacks and others, offered to the right player with a time limit               |
| **Turns**                  | Start and end of turn, Concentration, death saves, Regeneration, auras                                                   |
| **Action economy**         | Action, Bonus Action, Reaction, Extra Attack, Light and Nick, Action Surge, Haste, Slow, Ready                           |
| **Movement**               | Speed from the sheet, Dash, walking, flying, swimming, climbing and jumping, falling, forced movement, Difficult Terrain |
| **Sight and cover**        | Half, Three-Quarters and Total Cover from the map; light, darkness, hiding and searching; the Ethereal Plane             |
| **Environment**            | Water, hazards, fire, locked doors, sunlight                                                                             |
| **Monsters**               | Reads English descriptions: conditions after a hit, escape DCs, size limits, charges, auras, traits, bursts on death     |

Every part has a switch, and there are three levels of automation: **Essentials**, **Assisted** and **Full**.

## What is left to you

| What                                                                                           | Why                                                                                                             |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **Spells:** Private Sanctum, Forcecage, Wall of Force, Wall of Stone                           | They build walls or shapes on the map. The module does not draw walls: that changes the GM's scene              |
| **Class features:** Divine Intervention, Gaze of Two Minds, Acrobatic Movement                 | Any Cleric spell without a slot, someone else's senses, walking on walls: Foundry has no single thing to change |
| **Magic items:** Eyes of the Eagle, Glamoured Studded Leather, Ring of Spell Storing           | dnd5e gives them no button to press, or they hold another caster's spells                                       |
| **Monsters:** Bugbear Stalker: Abduct, Bugbear Warrior: Abduct, Shield Guardian: Spell Storing | Another body, another place, or an object that breaks                                                           |

**Monsters, in part.** What is left is usually one of these: getting out of a body that has swallowed you after it took enough damage; an ooze that splits; a golem that goes berserk; armor and weapons that wear out; running water, reflections and other surroundings; a wall, a rope or a bag with Hit Points of its own; a creature that is controlled by another. The seal and **Why?** say it word for word. The whole list:

```sh
node tests/measure.mjs "<Foundry>/resources/app" "<copy of packs>" --names --left
```

More of what ARC does not do: [Known limitations](limitations.md).

## How far it is tested

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="../assets/tried-dark.svg"><img src="../assets/tried-light.svg" alt="700 automated tests, 6,096 uses of items and monsters, and 20,000 random fights without an error, simulated" width="100%"></picture></p>

> [!IMPORTANT]
> **Version 0.1.0 was also tried in a real Foundry**, on one computer, in a copy of a world: see below. It has **not** been played by a group on separate computers yet.

### In a real Foundry

On 26 December 2026, with Foundry 14.371 and dnd5e 6.1.2. A script used each item, pressed Undo and compared the sheet with how it was before. The rest was done with the mouse and the keyboard.

| Tried                 | How much                                                                                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Spells                | All 341 of the Player's Handbook content                                                                                                                                                   |
| Classes               | All 12 at level 20, each with a subclass; feats, species and backgrounds                                                                                                                   |
| Equipment             | 434 items                                                                                                                                                                                  |
| Monsters              | All 385, and 321 of their features                                                                                                                                                         |
| The course of a fight | Surprise, Initiative, a Legendary Action of three parts that the turn waits for, a save at the end of a turn, death saves, the end of the combat, and a reload in the middle of a question |
| Fights by hand        | Movement, Opportunity Attacks, grapple and shove, death saves, cover, flying and falling, areas, readied attacks, resting                                                                  |
| A player's seat       | Shield, an Opportunity Attack, aiming a Fireball, ending the turn, the settings a player sees. On the same computer as the GM                                                              |
| Hard rules            | Shield, Counterspell, two paladins side by side, Hold Person on a beast, Spirit Guardians, Eye Rays, a summoned creature                                                                   |
| Maps                  | Square, hexagonal and gridless                                                                                                                                                             |
| ARC – UI              | The bar in four window sizes, weapon sets, menus, seals, words over creatures; and ARC – CORE with ARC – UI switched off                                                                   |

What it found was corrected before this version, except for what is in the [known limitations](limitations.md).

**Not tried:** several people on separate computers, a slow connection, other popular modules, and a whole evening of play.

### Automated, in a simulated Foundry

<details>
<summary>Every check, with its result</summary>

| Check                             | Result                                                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Automated tests                   | 700, all passing, against a simulated Foundry. One of them carries out every rule of the book once                                                                       |
| Every item and monster of dnd5e   | 6,096 uses played, simulated, at full health, at half of it, with one more round, and from the text alone. No error. In the last check, about 1,570 on a player's screen |
| Random fights                     | 20,000 drawn at random without an error, simulated. In the last check, 3,000                                                                                             |
| Common scenes, 1,000 times each   | 12 of 12 right, simulated                                                                                                                                                |
| Names used from Foundry and dnd5e | Found in the files of 14.371 and 6.1.2                                                                                                                                   |

</details>

## The numbers in detail

<details>
<summary><b>How many entries of each kind, and where each one lands</b></summary>

| Content                     | Entries | No fight asks for it | Handled, of the rest | In part | By hand |
| --------------------------- | ------: | -------------------: | -------------------: | ------: | ------: |
| Spells                      |     340 |                   46 |   290 of 294 (98.6%) |       – |       4 |
| Class and subclass features |     253 |                   55 |   195 of 198 (98.5%) |       – |       3 |
| Feats                       |      17 |                    3 |      14 of 14 (100%) |       – |       – |
| Species traits              |      50 |                   25 |      25 of 25 (100%) |       – |       – |
| Magic items                 |     316 |                   35 |   278 of 281 (98.9%) |       – |       3 |
| Monster actions and traits  |    1403 |                  134 | 1177 of 1269 (92.8%) |      89 |       3 |

Where each one lands:

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="../assets/coverage-dark.svg"><img src="../assets/coverage-light.svg" alt="The table below as bars: own rules, text, data and effects, the sheet, and what is left to a person" width="100%"></picture></p>

| Content                     | Own rule | Read from its text | Rolled from its data | Applies its effects | Passive on the sheet | In part | By hand | Choice on the sheet | Outside a fight |
| --------------------------- | -------: | -----------------: | -------------------: | ------------------: | -------------------: | ------: | ------: | ------------------: | --------------: |
| Spells                      |      160 |                  2 |                   85 |                  43 |                    – |       – |       4 |                   – |              46 |
| Class and subclass features |      134 |                  – |                   29 |                   7 |                   25 |       – |       3 |                  50 |               5 |
| Feats                       |       11 |                  – |                    – |                   – |                    3 |       – |       – |                   3 |               – |
| Species traits              |       14 |                  – |                    3 |                   2 |                    6 |       – |       – |                  24 |               1 |
| Magic items                 |       60 |                  5 |                  118 |                  55 |                   40 |       – |       3 |                  10 |              25 |
| Monster actions and traits  |      175 |                551 |                  448 |                   – |                    3 |      89 |       3 |                   – |             134 |

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="../assets/classes-dark.svg"><img src="../assets/classes-light.svg" alt="Entries in the rule book for each class, from Fighter with 40 to Wizard with 10" width="100%"></picture></p>

**What the columns mean**

- **Own rule:** somebody wrote a rule for it, or it has code of its own (extra attacks, darkness, Legendary Resistance).
- **Read from its text:** the module understands the description: conditions after a hit, auras, Regeneration, Multiattack.
- **Rolled from its data:** its attack, save, damage or healing is resolved from start to finish. Something else that only the text says may be left to you.
- **Applies its effects:** no roll; the effects that dnd5e gives the item are put on the target.
- **Passive on the sheet:** dnd5e's own data does it. Nothing to automate.
- **In part:** the module does some of it, and part of the text is yours. The seal and **Why?** say which part. Counted for monsters only, sentence by sentence: [the account](how-it-works.md#the-account).
- **By hand:** a fight could ask for it, and nothing happens by itself. All of them are named below.
- **Choice on the sheet:** made when a level is gained, or kept by dnd5e's sheet (Expertise, Spellcasting, a Dragonborn's ancestry).
- **Outside a fight:** nothing to resolve in combat (Identify, Bag of Holding, Legend Lore). Both lists are in `tests/measure.mjs`, name by name, for anyone to dispute.

</details>

### The rule book: 647 entries

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="../assets/rule-book-dark.svg"><img src="../assets/rule-book-light.svg" alt="Entries in the rule book by area. The numbers are in the table below" width="100%"></picture></p>

<details>
<summary>The same as a table, with each class</summary>

| Area                             | Entries                                                                                                                                   |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Spells**                       | 203                                                                                                                                       |
| **Classes and subclasses**       | 268: Barbarian 23, Bard 16, Cleric 23, Druid 17, Fighter 40, Monk 27, Paladin 20, Ranger 17, Rogue 22, Sorcerer 33, Warlock 20, Wizard 10 |
| **Feats and fighting styles**    | 52                                                                                                                                        |
| **Magic items**                  | 54                                                                                                                                        |
| **Species**                      | 13                                                                                                                                        |
| **Weapon masteries**             | 7, and Nick in the count of attacks: all eight                                                                                            |
| **Actions without an item**      | 16                                                                                                                                        |
| **Rules every creature follows** | 19                                                                                                                                        |
| **Monsters**                     | 15. The rest is read from each monster's own text                                                                                         |

</details>

An entry is one spell, feature or item, and may hold several rules. They include content of the 2024 Player's Handbook and Dungeon Master's Guide that dnd5e does not bring. The module contains no text, statistics or art from the books: the items must already be in your world.

### Content outside the free rules

Most of the module's 647 rules go beyond this table: subclasses, feats, spells and magic items of the 2024 Player's Handbook and Dungeon Master's Guide are recognised by name when you own them and have them in your world. The module brings no text, statistics or art from the books. Because those items are not in dnd5e's compendiums, they are not in the count above.

Monsters need no list: whatever their source, their text is read when they are used.

### Measure it yourself

In the game: **Game Settings → ARC – CORE → Coverage report**, for any compendium. For the table above, from the module's folder, with a **copy** of dnd5e's `packs` folder:

```
node tests/measure.mjs "<Foundry>/resources/app" "<copy of packs>" --names
```
