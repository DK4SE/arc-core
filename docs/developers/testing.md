<img src="../../assets/strip.webp" alt="" width="100%">

<p align="center"><a href="../../README.md">Home</a> · <a href="../README.md">Documents</a> · <a href="README.md">Overview</a> · <a href="rules.md">Rules</a> · <a href="api.md">API</a> · <b>Testing</b> · <a href="cases.md">Cases</a> · <a href="decisions.md">Decisions</a> · <a href="rule-sheet.md">Rule sheet</a></p>

# Testing and releases

Every fault that is corrected gets a test that failed before.

| Kind                  | Files                                                              | Shows                                                                                                                   |
| --------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Single parts          | `phb2024`, `traits`, `magic-items`, parts of `audit` and `api`     | Conditions, order, reading of text, the public contract                                                                 |
| Whole uses            | `casting`, `reactions`, `phase2`, `phase3-phb`, `monsters`, `undo` | From the click to the card, in a simulated Foundry                                                                      |
| Monster text          | `monster-texts`, `passage`, `imported`, `versions`, `behaviour`    | What real sentences become, in the wording of 2014 and of 2024                                                          |
| Areas and movement    | `areas`, `stride`                                                  | Who enters, leaves, begins or ends a turn in an area; areas that move; granted movement                                 |
| Effects               | `one-effect`, `orders`, `durations`, `enchanting`, `tables`        | Only the right effect, for the right time; no key twice in the content                                                  |
| Holding and shapes    | `holds`, `clinging`, `shapes`                                      | Grappling, swallowing, changing shape                                                                                   |
| Items of many powers  | `legendary`, `reach-and-guise`                                     | Each power does its own and spends its own uses                                                                         |
| Order of events       | `order`                                                            | The same result when things happen in another order                                                                     |
| Random fights         | `properties`                                                       | Hundreds of them: Undo gives everything back, in any order, also with attacks at the same time; no text breaks a reader |
| The fight             | `conductor`, `director`, `entrance`                                | Surprise, ties, turns, Legendary Actions, the end; stopped and started again after every step; one door for hooks       |
| Every rule            | `every-rule`, `evidence`                                           | Each rule of the book is carried out once; it has its page; how many a test names may only grow                         |
| Nothing lost          | `account`                                                          | Every sentence is carried out, a story, or said to the table                                                            |
| Hard rules            | `sheet`, `sheet-arc`, `sheet-translate`                            | [21 cases](cases.md) of the books; a [test bench](rule-sheet.md)                                                        |
| Structure             | `architecture`                                                     | Layers, circles, who changes documents, unused styles, contrast of colours, links and manifest                          |
| Contract with Foundry | `contract`                                                         | The hooks and methods we use exist in the **installed** Foundry and dnd5e                                               |
| Interface             | `interface`                                                        | An interface joins, or is refused with the reason                                                                       |
| Hand-over             | `heritage`, `report`                                               | Data of test builds is copied once; a bug report fits the page on GitHub                                                |
| Regression            | `audit`                                                            | Each fault of the [audit](../../CHANGELOG.md#bug-fixes)                                                                 |

## Commands

| Command             | Does                                                           |
| ------------------- | -------------------------------------------------------------- |
| `npm test`          | All of the above. Nothing to install                           |
| `npm run check`     | Format, lint and tests                                         |
| `npm run test:long` | Random fights only. `FIGHTS` sets how many, `SEED` repeats one |
| `npm run benchmark` | Twelve scenes, a thousand times each, with their times         |

The pictures: see [Identity](#identity). Draw the charts again after changing [Coverage](../coverage.md) or the [roadmap](../../ROADMAP.md).

## Playing everything once

`tests/playtest.mjs <foundry app> <packs>` uses every item and monster of dnd5e once; `tests/mingle.mjs` draws fights between them. Both need a **copy** of dnd5e's `packs` folder.

| Variable                         | Changes                                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `SHARD=1/4`                      | A quarter only: four at once, each with its own copy of the packs, take half a minute                |
| `PLAYER=1`                       | On a player's screen, which may only change what is its own                                          |
| `TEXT=1`                         | Without the effects that dnd5e prepared, as on an imported monster. `TEXT=all`: spells and items too |
| `DIRE=1`, `ROUND=1`              | Everyone at half Hit Points; one more round after each hit                                           |
| `ME=1`, `UP=2`, `METRIC=1`       | On oneself; two spell levels higher; on a map in metres                                              |
| `MONSTERS=<folder>`, `PACKS=a,b` | Other monsters; only these packs                                                                     |
| `SET="economy:false"`            | With other settings                                                                                  |
| `UNSEEN=1`                       | `mingle` only: which rules never came up                                                             |

## What none of this proves

The simulated Foundry has no database, no network, no map and no second screen. Version 0.1.0 was therefore also tried in a real one, on one computer: [what was tried](../coverage.md#how-far-it-is-tested). Only a real session shows the order of hooks with a slow connection, animations, windows, the permissions of players, and other modules. That is what the [playtest](../playtest.md) is for.

## What each word is checked for

"Executor" is what carries a word out. The complete list is in `scripts/engine/words.mjs`, and a test fails when a word has no executor, or no reader at its moment.

| Executor                       | Words                                                                                  | Is the result confirmed?            | Reasons when it does not happen                     |
| ------------------------------ | -------------------------------------------------------------------------------------- | ----------------------------------- | --------------------------------------------------- |
| movement                       | `push` `pull` `lift` `dash` `teleport` `crossPlanes`                                   | Yes: position, and Foundry's answer | switched off, no token, a wall or the edge, refused |
| condition                      | `status` `endStatus` `cure` `cureAll` `escape` `exhaust` `loseConcentration`           | Yes, for `status`                   | immune, protected, has it already, refused          |
| effect                         | `effect` `endEffect` `endMine` `consume` `endUnless` `dispel` `useCharge` `repeatSave` | Yes, for `effect`                   | immune, protected, has it already, refused          |
| damage                         | `damageOther` `damageSelf` `damageOrigin` `splash`, and those of the roll              | Yes: Hit Points before and after    | refused, a chain of answers                         |
| healing                        | `heal` `healOther` `tempHp` `tempHpOther` `setHp` `noHealing` `linger`                 | The value that was applied          | nothing changed                                     |
| save                           | `save` `burst`                                                                         | The result of the roll              | no target                                           |
| resource                       | `regain` `regainSlot` `recoverSlots` `refresh` `count` `mark` `inspire`…               | The journal                         | nothing changed                                     |
| roll                           | `advantage` `bonus` `reroll` `ac`…                                                     | Shown under **Why?**                | –                                                   |
| action, target, check, message | `strike` `use` `pick` `check` `note`…                                                  | A line on the card                  | no target, nothing changed                          |

What is not supported at all is in the [known limitations](../limitations.md).

## Identity

**It watches every roll.** ARC sees a whole fight and misses nothing, so its face is a die that looks back: a d20 of black stone and gold, with the eye of a lich in it. Both modules, the windows in Foundry and these pages use the same face, colours and letters.

<picture><source media="(prefers-color-scheme: dark)" srcset="../../assets/palette-dark.svg"><img src="../../assets/palette-light.svg" alt="The eight colours: Night, Stone, Bronze, Ash, Bone, Gold, Magenta, Ruby" width="100%"></picture>

| Colour                                                                                                                                       | For                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **Night**, Stone                                                                                                                             | What lies behind. The bar, menus and windows over the map             |
| **Bronze**                                                                                                                                   | Edges                                                                 |
| **Bone**, Ash                                                                                                                                | Text, and what explains it. Bone is also the paper of the white theme |
| **Gold**                                                                                                                                     | What is chosen, and titles, on dark                                   |
| **Magenta**                                                                                                                                  | The eye, and the one button that matters. Nothing else                |
| **Ruby**                                                                                                                                     | What is chosen, and titles, on light: Gold cannot be read there       |
| A hit, damage, healing and protection keep colours of their own, and the chat card stays grey. The colours of ARC never say what a roll did. |

|                                                     |                                                                                                   |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| <img src="../../assets/icon.svg" width="72" alt=""> | **The sign.** The same die, drawn simply: it can be read at 14 pixels                             |
| **The great die**                                   | Large only: the banner, the head of a page, the welcome window. It moves where nobody is fighting |
| **The names**                                       | ARC – CORE and ARC – UI. ARC in Gold, what follows in Bone                                        |
| **Metamorphous**                                    | The names, painted. Never for a sentence                                                          |
| **IM Fell English**                                 | The line below a name, painted. **Alegreya** for the small words                                  |
| **Modesto**                                         | Titles inside Foundry, where dnd5e brings it                                                      |
| **Rules**                                           |

1. **One colour speaks.** It marks the step, the number or the button that matters.
2. **A diagram has no background of its own.** Each is drawn for a light and for a dark page.
3. **Eight pixels.** Every distance is a multiple of eight, every corner has a radius of eight.
4. **One scale of sizes:** 14, 16, 20, 25, 31, 39.
5. **Never colour alone.** What a colour says stands there in words too.
6. **Every page begins alike:** the die, the way to the other pages, the title, one sentence. `node tests/heads.mjs` writes it.

| Picture                                  | Drawn by                                          |
| ---------------------------------------- | ------------------------------------------------- |
| Great die: banners, head of a page, name | `node tests/eye.mjs`, then the page that it names |
| Sign, buttons, diagrams, palette         | `node tests/art.mjs`, and with `../arc-ui`        |
| Charts, from the tables                  | `node tests/charts.mjs`                           |

All of it is original: `scripts/ui/watching-die.mjs` and `scripts/ui/lich-eye.mjs` draw every line.

## Making a release

Both modules have versions of their own. ARC – CORE goes first, because ARC – UI needs it.

### Before

- [ ] `npm run check` passes here, and **Check** is green on GitHub
- [ ] `version` in `module.json` is the new one, and `CHANGELOG.md` has a heading `## <version>`
- [ ] `node tests/art.mjs` and `node tests/charts.mjs` leave no change behind
- [ ] The zip was installed in an empty world, and one attack was made with it
- [ ] What players should know is in `.github/release-notes.md`

### Publish

1. **Releases → Draft a new release.** The tag is the version, without a letter: `0.1.0`.
2. The text is `.github/release-notes.md`.
3. Tick **Set as a pre-release** for a playtest.
4. **Publish.** The workflow _Release_ runs every check again, and attaches `module.json` and the zip.

### After

- [ ] Both files are attached to the release
- [ ] The zip from GitHub opens in Foundry
- [ ] The testers know, and have the [playtest guide](../playtest.md)

A pre-release is not "the latest release" for GitHub. Installing by manifest address therefore only works from the first full release on. Until then: download the zip.
