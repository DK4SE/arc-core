<img src="assets/banner.gif" alt="A black and gold d20 with a magenta eye that looks around. ARC – CORE. It watches every roll." width="100%">

<p align="center"><b>AUTOMATED COMBAT ENGINE · FOUNDRY VTT 14</b></p>

<p align="center">You declare an action. ARC validates it, rolls, asks for Reactions, applies the result and explains it.<br>One engine carries out the whole fight for D&D 2024, from Initiative to the last turn.</p>

<p align="center">
  <a href="https://github.com/DK4SE/arc-core/releases"><img src="assets/button-download.svg" alt="Download the playtest"></a>
  <a href="docs/README.md"><img src="assets/button-docs.svg" alt="Documentation"></a>
  <a href="https://github.com/DK4SE/arc-ui"><img src="assets/button-ui.svg" alt="Get ARC – UI"></a>
  <a href="https://github.com/DK4SE/arc-core/issues/new/choose"><img src="assets/button-bug.svg" alt="Report a bug"></a>
</p>

> [!WARNING]
> **This is a playtest version.** Expect mistakes, and use a **copy of your world**. It has not been played by a group on separate computers yet: [how far it is tested](docs/coverage.md#how-far-it-is-tested).

## How ARC works

<picture><source media="(prefers-color-scheme: dark)" srcset="assets/how-dark.svg"><img src="assets/how-light.svg" alt="Six steps: declaration, validation, resolution, reactions, application, explanation. Example: a longsword, an orc, 17 against AC 13, 9 damage" width="100%"></picture>

Each step in detail, and the engine behind it: [How it works](docs/how-it-works.md).

## What makes ARC different?

| Principle                       | In practice                                                                                                                                                                                                                                   |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unified resolution engine**   | Attacks, spells, falls and steps all go through [the same stages](docs/how-it-works.md#the-path-of-one-action). Around them, [the Director](docs/how-it-works.md#the-director) decides what comes next in the fight, and the turn passes last |
| **Native dnd5e integration**    | The dice, DCs and reach come from the sheet, and the rolls are dnd5e's own. No other module is needed                                                                                                                                         |
| **Transparent rule resolution** | **Why?** lists each reason behind a result, with the page of the book where the rule has one. What ARC read and cannot do is [said to the table](docs/how-it-works.md#the-account)                                                            |
| **Reversible execution**        | Every change is written down with what was there before. **Undo** gives back Hit Points, conditions, slots, ammunition and the action, with [a few known exceptions](docs/limitations.md#all-of-them-by-subject)                              |

Rules are data, not a macro for each item. Every creature that knocks its target down uses this same block, each with its own sizes:

```js
{ when: "hit", if: { targetSize: ["med", "sm"] }, do: { status: "prone" } }
```

Other modules can add rules and actions of their own, and read the trace of each use: [Writing rules](docs/developers/rules.md) · [API](docs/developers/api.md).

## Features

| System                      | What is automated                                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Attacks and saves**       | Advantage and Disadvantage, critical hits, masteries, Multiattack, areas, half damage, repeated saves      |
| **Damage and conditions**   | Resistance, Immunity, Vulnerability, Temporary Hit Points; conditions applied, timed and removed           |
| **Reactions**               | Shield, Counterspell, Parry, Opportunity Attacks and others, offered to the right player with a time limit |
| **The course of the fight** | Surprise, Initiative, start and end of turn, Concentration, death saves, Legendary Actions                 |
| **Action economy**          | Action, Bonus Action, Reaction, Extra Attack, Light and Nick, Action Surge, Haste, Slow, Ready             |
| **Movement and sight**      | Speed, Dash, climbing, jumping, falling, Difficult Terrain; cover, light and hiding                        |
| **Monsters**                | English descriptions are read: conditions after a hit, escape DCs, auras, traits, bursts on death          |

Each part has a switch, and there are three levels: **Essentials**, **Assisted** and **Full**. The numbers are in [Coverage](docs/coverage.md), and what is missing is in [Known limitations](docs/limitations.md).

## Screenshots

<table>
  <tr>
    <td width="34%"><img src="assets/card.jpg" alt="The card of a Fireball: who saved, how much each one took, and how one number was worked out"></td>
    <td><img src="assets/map.jpg" alt="The map: the way with its distance, words beside creatures, and the menu"></td>
  </tr>
  <tr>
    <td><b>Explanation.</b> The card of a Fireball. One number is opened: 31, halved by the save, halved again by Resistance.</td>
    <td><b>Declaration.</b> The way of a walk, and the right-click menu. The words beside the creatures come from ARC – UI.</td>
  </tr>
</table>
<sub>From test pages, with example creatures.</sub>

## Installation

1. **Download** `arc-core.zip` with the button above.
2. **Extract** the folder `arc-core` into `Data/modules` of your Foundry.
3. **Restart** Foundry and enable **ARC – CORE** in _Manage Modules_.

**Your first fight.** Choose a level when ARC asks: **Assisted** is a good start. Select your token, click a weapon on your sheet, then click the enemy. Not what you wanted? Press **Undo** on the card.

## Compatibility

| With            | State                                                                                    |
| --------------- | ---------------------------------------------------------------------------------------- |
| **Foundry VTT** | 14, checked against 14.371. Version 13 does not work                                     |
| **dnd5e**       | 6.0 or later, checked against 6.1.2                                                      |
| **ARC – UI**    | Optional: [an action bar, portraits and the turn order](https://github.com/DK4SE/arc-ui) |
| **DAE**         | Can be active. What its effects do by macro is not in ARC's Undo                         |
| **Turn off**    | Midi-QOL, DAS Core and Automated Conditions 5e: they do the same work                    |
| **Language**    | English. Monsters are read in English only                                               |

Other modules have not been tried one by one yet.

## Roadmap

<picture><source media="(prefers-color-scheme: dark)" srcset="assets/roadmap-dark.svg"><img src="assets/roadmap-light.svg" alt="Nine steps to version 1.0.0. We are at step 6, the playtest" width="100%"></picture>

What each step holds: [Roadmap](ROADMAP.md). What is new: [Changelog](CHANGELOG.md).

## Documentation

| You want to                 | Go to                                                                                  |
| --------------------------- | -------------------------------------------------------------------------------------- |
| **Play**                    | [Player's guide](docs/guide.md)                                                        |
| **Help with the playtest**  | [What to try](docs/playtest.md) · [Known limitations](docs/limitations.md)             |
| **See what is automatic**   | [Coverage, in numbers](docs/coverage.md)                                               |
| **Understand the engine**   | [How it works](docs/how-it-works.md) · [Architecture](docs/developers/README.md)       |
| **Write rules or a module** | [Writing rules](docs/developers/rules.md) · [API](docs/developers/api.md)              |
| **Know why it is built so** | [Decisions](docs/developers/decisions.md) · [The hard cases](docs/developers/cases.md) |
| **Change the code**         | [Contributing](.github/CONTRIBUTING.md) · [Testing](docs/developers/testing.md)        |

## Credits

Made by [DK4SE](https://github.com/DK4SE) · [MIT License](LICENSE)

<sub>Unofficial fan work, not affiliated with or endorsed by Wizards of the Coast or Foundry Gaming. Dungeons & Dragons is a trademark of Wizards of the Coast. No text or art from the books is included.</sub>
