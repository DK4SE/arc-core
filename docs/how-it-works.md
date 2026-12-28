<img src="../assets/strip.webp" alt="" width="100%">

<p align="center"><a href="../README.md">Home</a> · <a href="guide.md">Player's guide</a> · <a href="playtest.md">Playtest</a> · <a href="limitations.md">Limitations</a> · <a href="coverage.md">Coverage</a> · <b>How it works</b> · <a href="developers/README.md">Developers</a></p>

# How it works

What happens between your click and the result, and how ARC conducts a whole fight.

- [In six steps](#1-declaration): one attack from beginning to end. No technical words
- [The whole fight](#the-whole-fight): who acts when
- [Under the hood](#under-the-hood): the engine, its blocks, and how a rule gets from the book to the game

The same example goes through all six steps: a longsword, and an orc.

<picture><source media="(prefers-color-scheme: dark)" srcset="../assets/how-dark.svg"><img src="../assets/how-light.svg" alt="Six steps: declaration, validation, resolution, reactions, application, explanation" width="100%"></picture>

## 1. Declaration

You say what you do. Use a weapon, a spell or a feature as always: on your sheet, or on the bar of ARC – UI. If nobody is targeted yet, click the target on the map. A spell with a slot asks for the slot first.

> **Example.** You click the longsword, then the orc.

**Change it:** _Menu and aiming_ has everything about targets. _Rolls_ has the spell slot.

## 2. Validation

ARC checks it before anything is spent. In a fight: is it your turn, is the action free, is the target in range and in sight, is a hand free? If something is wrong you read what, and can still say **Use it anyway**. Outside a fight your token walks up to the target by itself.

> **Example.** The orc is within 5 feet, and your action is not spent.

**Change it:** _Rules_ switches off what your table does not want to be checked.

## 3. Resolution

The rolls are dnd5e's own. ARC works out what counts for them: conditions, cover, light, distance, features of both sides. Extra damage that costs nothing is added without a question, such as Sneak Attack.

> **Example.** 17 against Armor Class 13: a hit.

**Change it:** _Rolls_ decides whether a window opens before each roll, and who rolls the saves of the characters.

## 4. Reactions

Some features come in the middle of things: Shield, Parry, Counterspell, an Opportunity Attack. Their owner gets a question with a time limit. No answer means no. What costs something is always asked, never taken.

> **Example.** The orc has nothing to answer with, so nobody is asked.

**Change it:** _Reactions_ has the time limit, and which questions are asked.

## 5. Application

First everything is worked out: damage after Resistance and Immunity, conditions, how long they last. Then everyone takes it at the same moment. What follows comes after: a Concentration save, falling Prone, a burst when a monster dies.

> **Example.** The orc loses 9 Hit Points.

**Change it:** _Spells and features_ has a switch for each spell, feat and feature.

## 6. Explanation

One card says what happened. **Why?** lists each reason. **Undo** gives everything back: Hit Points, conditions, slots, ammunition, the action. **By hand** marks what ARC read and cannot do, so that you do it.

> **Example.** Why 17? The die, Strength and proficiency. A wrong target? Undo.

## The whole fight

The six steps are one action. Around them ARC conducts the fight, and lets the turn pass when everything before it is done.

```mermaid
flowchart TD
  a[Begin] --> b[Who is surprised?<br/>Disadvantage on Initiative]
  b --> c[Everyone rolls]
  c --> d[Ties are settled]
  d --> e[Start of the turn<br/>death saves, burning, auras, Regeneration]
  e --> f([The creature acts<br/>others may react])
  f --> g[Its last action finishes]
  g --> h[End of the turn<br/>repeated saves, what runs out]
  h --> i[Legendary Actions<br/>all that one brings, then the next]
  i --> j{Every enemy down?}
  j -- no --> k[The turn passes] --> e
  j -- yes --> l[End the combat?]
```

What you see of it at the table: [The course of a fight](guide.md#the-course-of-a-fight).

---

## Under the hood

For whoever is curious, and for whoever wants to change it. **To play you need none of this.**

| Idea                                                    | In one line                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------ |
| [The Director](#the-director)                           | One place decides what comes next in a fight. The turn passes last |
| [The path of one action](#the-path-of-one-action)       | Every attack, spell, fall or step goes through the same stages     |
| [Blocks](#blocks)                                       | One mechanic is written once. A creature only brings its numbers   |
| [From the book to the game](#from-the-book-to-the-game) | Recognise, translate, check, seal, play                            |
| [The account](#the-account)                             | Every sentence that ARC does not carry out is told to the table    |

### The Director

Foundry changes the turn first and tells everybody afterwards. ARC holds the change, carries out what comes before it, and then lets the turn pass. So nobody acts while the turn before is still going on.

The picture of the whole fight above is what it does.

- **It conducts, it does not play.** People choose; the Director decides when they are asked, and in which order.
- **Nobody gets stuck.** Every question has a time limit and an answer that counts when nobody gives one. The GM can press _Next turn_ again and pass it anyway.
- **It remembers.** Where a fight stands is saved on the combat after each step. Reload the page in the middle of a question, and the question is there again.
- **Once is once.** The beginning and the end of a turn have a name, and a name is carried out one time, also when the GM goes back and forth.
- **Its questions can be switched off**, one by one: _Settings → Rules → The fight_.

It is built from scenes, and a scene is a list of parts. This is the end of a turn, as it stands in the code:

```js
ending: [
  part("last action", …),
  part("end of turn", …, { changes: true, once: endOf }),
  part("Legendary Actions", …),
  part("over?", …),
  part("pass", …)
]
```

A scene can open another on top of itself and goes on when that one is over: that is how an interruption works. The machine that runs scenes knows nothing of Dungeons & Dragons, and the scenes know nothing of Foundry.

| File                                  | Holds                                                         |
| ------------------------------------- | ------------------------------------------------------------- |
| `scripts/engine/conductor.mjs`        | The machine: scenes, parts, questions, saving and going on    |
| `scripts/engine/fight.mjs`            | The scenes of a fight. **Read this one to see the order**     |
| `scripts/foundry/director.mjs`        | Holds Foundry's change of turn, and lets it pass              |
| `scripts/foundry/fight-table.mjs`     | Does what the scenes ask for: rolls, ties, Legendary Actions  |
| `scripts/foundry/fight-questions.mjs` | Puts the questions on the right screens, all at the same time |
| `scripts/entrance.mjs`                | The one door for everything that Foundry and dnd5e announce   |

### The path of one action

```mermaid
flowchart LR
  a[You choose] --> b[Allowed?<br/>turn, action,<br/>range, sight, hand]
  b --> c[Pay] --> d[Roll] --> e[Others answer<br/>Shield, Parry…]
  e --> f[Work it all out<br/>for every target]
  f --> g[It happens<br/>to all at once]
  g --> h[What follows<br/>Concentration, falling, death]
  h --> i[One card<br/>with the reasons]
```

The stages have names, and other modules can come in before or after each. All of them: [Architecture](developers/README.md#the-life-of-a-use).

Three habits keep it exact:

- **Work out first, then apply.** A paladin who falls to a Fireball still protects the others with the aura.
- **Every change is written down**, with what was there before. Undo reads that list backwards.
- **One place writes.** A player's screen asks, the GM's screen checks the request again on what is true at that moment.

### Blocks

A rule is a block: **when** something happens, **if** something is true, **do** this.

```js
{ when: "hit", if: { targetSize: ["med", "sm"] }, do: { status: "prone" } }
```

A mechanic is written once, and everything that has it uses the same one. A Displacer Beast and a Tarrasque both knock smaller creatures down: same block, other sizes. Mend it for one, and it is mended for both.

```mermaid
flowchart LR
  subgraph who [Who has it]
    a[Boar]
    b[Tarrasque]
    c[Topple]
  end
  a -- "size: Medium" --> k
  b -- "size: Large" --> k
  c -- "save: DC 15" --> k
  k[[Knock Prone]] --> s[Immune? A save?<br/>Already Prone?] --> r[Prone, until it<br/>stands up]
```

| Kind of block          | Examples                                                                                   | Lives in                                           |
| ---------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| **Moments**            | a hit, the start of a turn, being aimed at, a failed save, becoming Incapacitated          | `scripts/engine/rules.mjs`                         |
| **Conditions**         | Bloodied, within 5 feet, in dim light, no larger than Large                                | `scripts/engine/conditions.mjs`                    |
| **Deeds**              | damage, a save, a condition, a push, a grapple, one more attack                            | `scripts/foundry/perform.mjs`                      |
| **Times**              | until the end of its next turn, until its owner is Incapacitated, until someone removes it | `scripts/content/blocks.mjs`, `effects.mjs`        |
| **Traits of monsters** | an aura that burns, taking aim, Avoidance, no healing nearby, clinging, swallowing         | `scripts/engine/traits.mjs`, `fighting-traits.mjs` |

How to write one: [Writing rules](developers/rules.md).

### From the book to the game

The rules come from the three core books of 2024. How does ARC know that a thing on your sheet is that rule?

```mermaid
flowchart LR
  a[Your item<br/>its data and its text] --> b[Recognise]
  b --> c[Translate<br/>into blocks]
  c --> d[Check]
  d --> e[Seal]
  e --> f([Play])
  book[(Rule book<br/>647 entries, with<br/>their pages)] --> b
  errata[(Numbers that differ<br/>from the book)] --> b
```

| Step          | What happens                                                                                                                                                    | Files                                                         |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| **Recognise** | By dnd5e's own identifier, then by name. Rules that somebody wrote on the item come first of all                                                                | `foundry/candidates.mjs`                                      |
| **Translate** | A spell or a feature has an entry in the rule book. A monster has none: its English text is read, sentence by sentence, and what was understood becomes blocks  | `content/*`, `engine/reader.mjs`, `clauses.mjs`, `traits.mjs` |
| **Check**     | A rule with an unknown word, or one that contradicts itself, never gets in. Then each sentence is held against what was understood: [the account](#the-account) | `engine/rules.mjs`, `engine/account.mjs`                      |
| **Seal**      | The sheet shows who carries it out: ARC, partly, or by hand                                                                                                     | `foundry/judged.mjs`, `ui/seals.mjs`                          |
| **Play**      | Through the stages above, on the numbers of the sheet as they are now                                                                                           | `foundry/flow.mjs`                                            |

- **Numbers stay on the sheet.** The rule book says _what happens_; the DC, the dice and the reach come from dnd5e.
- **An entry names its page**, such as "PHB 2024, p. 316". You see it under **Why?**, on the seal and in the rule editor, so you can look it up. The words of the book are not in the module.
- **The specific beats the general**, as in the book: a rule on the item, then one of its own, then those that everybody follows.

### The account

The worst mistake of a rules engine is the one nobody notices. So ARC does not only say what it did: it also says what it did not hear.

Each sentence of a monster's text is left out in turn, and the text is read again. If nothing changes without it, nobody had heard it.

```mermaid
flowchart LR
  a[All sentences<br/>of an action] --> b{Leave this one out:<br/>does anything change?}
  b -- yes --> c[Carried out]
  b -- no --> d{A rule at all?}
  d -- "no, a description" --> e[Story]
  d -- yes --> f[For the table:<br/>said on the seal<br/>and under Why?]
```

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="../assets/account-dark.svg"><img src="../assets/account-light.svg" alt="Sentences with a rule in 503 monsters. Before: 350 were passed over in silence. Now: none, 283 are said to the table" width="100%"></picture></p>

| Over 503 monsters of the 2024 Monster Manual | Before |  Now |
| -------------------------------------------- | -----: | ---: |
| Carried out                                  |   3451 | 3496 |
| Told to the table                            |     42 |  283 |
| Passed over, and nobody was told             |    350 |    0 |

The price of honesty: fewer monsters can call themselves finished. Before, 98.1% of the actions and traits of dnd5e's own monsters had a seal without a gap. Many of those seals promised too much. Counted sentence by sentence it is 92.8%.

"Carried out" means that ARC does something with the sentence. It does not mean that every such sentence was tried at a table: [how far it is tested](coverage.md#how-far-it-is-tested).

#### Look for yourself

| Command                                               | Shows                                                                                              |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `node tests/sheet/pilot.mjs`                          | Ten monsters, sentence by sentence. With another version's folder: both; `--all` for every monster |
| `node tests/measure.mjs <app> <packs> --names --left` | Each sentence of dnd5e's monsters that is left to the table                                        |
| `node tests/sheet/against-book.mjs`                   | Where a rule and the text of the book speak of different things                                    |
| `node tests/sheet/find-pages.mjs`                     | Finds the page of each entry again                                                                 |

They need the official data on your computer. It is not in this repository.

### A map of the code

```mermaid
flowchart TD
  main[main.mjs] --> ui
  ui[ui<br/>cards, menus, mouse, seals] --> foundry
  foundry[foundry<br/>Director, rolls, changes, movement] --> content
  content[content<br/>the rule book, as data] --> engine
  engine[engine<br/>scenes, stages, blocks, reading.<br/>No Foundry here]
```

Arrows only point down, and a test fails when one does not. Reasons: [decision records](developers/decisions.md).
