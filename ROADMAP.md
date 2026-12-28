<img src="assets/strip.webp" alt="" width="100%">

<p align="center"><a href="README.md">Home</a> · <b>Roadmap</b> · <a href="CHANGELOG.md">Changelog</a> · <a href="docs/README.md">Documents</a></p>

# Roadmap

Where ARC is, and what has to happen before version 1.0.0. There are no dates: a step is over when its list is.

- [x] **Ticked:** written, and covered by automated tests. It does **not** mean proven at a real table: that is step 6.
- [ ] **Not ticked:** decided, and not begun, unless it says _in progress_.

_Experimental_ means: works in tests, off at first, and may change or go.

## At a glance

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/roadmap-dark.svg"><img src="assets/roadmap-light.svg" alt="Nine steps to version 1.0.0. We are at step 6, the playtest" width="100%"></picture></p>

| Step                      | State            |
| ------------------------- | ---------------- |
| 1. Foundation             | Done             |
| 2. Core architecture      | Done             |
| 3. Rules automation       | In progress      |
| 4. Combat engine          | Done, not proven |
| 5. Interface              | Done, not proven |
| 6. **Playtest**           | **We are here**  |
| 7. Speed                  | Planned          |
| 8. Documentation          | In progress      |
| 9. Public release (1.0.0) | Planned          |

## 1. Foundation

- [x] Two modules with their own versions: ARC – CORE and ARC – UI
- [x] Format, lint and tests before every change; the same on GitHub
- [x] Three levels of automation, and a switch for each mechanic
- [x] A licence: MIT

## 2. Core architecture

- [x] An engine that knows nothing of Foundry, with layers that are checked by a test
- [x] Named stages where other modules can come in
- [x] One door for everything Foundry announces ([decision 11](docs/developers/decisions.md#11-one-door-for-what-foundry-announces))
- [x] Changes to documents in one place, with Undo
- [x] A trace with the reason of every rule
- [ ] Split `flow.mjs`, which has grown past 1,000 lines

## 3. Rules automation

- [x] Spells, classes, feats and species of the 2024 content in dnd5e: the numbers are in [Coverage](docs/coverage.md)
- [x] Reading of monster descriptions in English
- [x] Each rule names its page in the book
- [x] What a text says and ARC does not carry out is said on the seal and on the card
- [x] One reading, the closest to the book, where a text leaves room: [the cases](docs/developers/cases.md)
- [ ] Let the GM choose another reading there
- [ ] Magic items and monsters that are still partly by hand _(in progress)_
- [ ] Wild Shape and companion forms
- [ ] Beast Master companions
- [ ] Walls made by spells as real obstacles

## 4. Combat engine

- [x] A Director for the whole fight: surprise, Initiative, turns, Legendary Actions, the end
- [ ] Lair actions
- [x] Attacks, saves, areas, Concentration, conditions with their duration
- [x] Reactions offered to their owner, with a time limit
- [x] Action economy, movement, cover, light and hiding
- [x] Environment: water, hazards and fire _(experimental)_
- [ ] Finish an attack that a reload interrupted, beyond the damage that was still owed

## 5. Interface

- [x] Action bar, weapon sets, portraits, turn order and a window for rolls, in [ARC – UI](https://github.com/DK4SE/arc-ui)
- [x] A contract between both modules, so that either can be updated alone
- [x] Gentle movement of tokens _(experimental)_
- [ ] Changes that the playtest asks for

## 6. Playtest

- [x] Bug reports from inside the game
- [x] Spells, classes, equipment and monsters used in a real Foundry, on one computer: [what was tried](docs/coverage.md#how-far-it-is-tested)
- [ ] First sessions with a small group: the [playtest guide](docs/playtest.md) _(in progress)_
- [ ] A whole session with a GM and players on separate computers
- [ ] An evening each with martial characters, spellcasters, and imported monsters
- [ ] Comparison of about twenty scenes with the book, side by side
- [ ] Worlds with other popular modules switched on

## 7. Speed

- [x] Twelve scenes that are measured with one command
- [ ] Measure a large fight in the real Foundry, then improve what is slow. Not before measuring

## 8. Documentation

- [x] Guides for players, for rule writers and for other modules
- [x] Architecture and decision records
- [ ] Pictures from a real game _(in progress)_
- [ ] A short video

## 9. Public release

Version 1.0.0 is ready when all of this is true:

- [ ] Step 6 is over
- [ ] No known error that loses data, blocks a turn, or shows two screens a different result
- [ ] Undo gives everything back in every scene of the playtest guide
- [ ] Installing by manifest works, and updating from the playtest version too
- [ ] The public API is stable: from then on, changes that break other modules only come with a new main version

## Not planned

Other game systems, the 2014 rules as a mode of their own, and text or art from the books.
