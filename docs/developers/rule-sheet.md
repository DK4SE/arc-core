<img src="../../assets/strip.webp" alt="" width="100%">

<p align="center"><a href="../../README.md">Home</a> · <a href="../README.md">Documents</a> · <a href="README.md">Overview</a> · <a href="rules.md">Rules</a> · <a href="api.md">API</a> · <a href="testing.md">Testing</a> · <a href="cases.md">Cases</a> · <a href="decisions.md">Decisions</a> · <b>Rule sheet</b></p>

# The rule sheet

A **rule sheet** describes a rule of the books as data: what it costs, whom it reaches, what happens, how long it lasts and when it ends. It is a **test bench**. ARC does not play from sheets, and nothing here is part of the download.

It was built to answer one question before touching the engine: would a single description, translated once from the text, be better than the readers ARC has today?

## The answer for now

**No change of engine.** Two limits were set before the first line was written, and the second one was reached:

| Limit                                                               | Result                                                                  |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| The format cannot describe the hard cases without patches: redo it  | Not reached. All 21 cases are described, and play as the book says      |
| The translator understands less than today's readers: do not switch | **Reached.** 58% of the sentences in full, against 80% heard by today's |

The numbers are over all 503 monsters of the 2024 _Monster Manual_: 1,964 traits and actions, with 2,094 sentences that hold a rule. Attack lines, saves and plain damage are left out (dnd5e has them as data), and so is description.

| Sentences                          | Today's readers |  Prototype |
| ---------------------------------- | --------------: | ---------: |
| Heard, or understood in full       |           1,683 |      1,207 |
| Not heard, and the module says so  |              43 | all of 769 |
| Partly understood, and it says so  |               – |        118 |
| Not heard, **and nothing says so** |             368 |          0 |

Two things make the comparison rough. "Heard" is a weaker claim than "understood": a sentence counts as heard as soon as leaving it out changes anything. And some sentences count as passed over in silence although other code plays them, such as a toad that swallows what it holds. So 368 is the most it can be.

What is worth taking over is in the last row: the prototype knows which words it did not use. Today's readers did not.

> **Taken over since.** The module keeps [an account](../how-it-works.md#the-account) of every sentence now, and says on the seal and under **Why?** what is left. The last row is 0 for both ([decision 12](decisions.md#12-every-sentence-is-accounted-for)). The table shows the day the decision was made.

## What a sheet looks like

```js
{
  uses:   { name: { cost, slot, pay, range, needs, recharge, trigger, steps: [] } },
  states: { name: { lasts, gives, area, offIf, escape, rules: [] } },
  rules:  [ { when, who, if, ask, pay, limit, do: [] } ],
  text:   [ ]
}
```

`text` accounts for the official wording, piece by piece. Each thing that a piece says is one of four:

| It is      | Meaning                                      |
| ---------- | -------------------------------------------- |
| understood | These parts of the sheet carry it out        |
| table      | For the people at the table, by hand         |
| story      | Nothing for a rule to do                     |
| unknown    | Not understood. Such a sheet is not complete |

It is checked in both directions. Every piece of the text has an entry, and every part of the sheet is named by one: nothing is forgotten, and nothing is made up. The wording itself is not in this repository. Only marks are, enough to notice that it changed.

## Three questions, kept apart

1. **Is all of it there?** The account above.
2. **Is it right?** A small simulator plays the sheet with fixed dice, and the result has to be the one written down from the book: [the 21 cases](cases.md). Each prohibition has a situation that shows it does not happen. Everything is played a second time, stopped and read back from plain data after every step.
3. **Does ARC do it today?** `tests/sheet/audit.mjs`: covered by a test, a known difference, or only read in the code.

A complete sheet can still be wrong. So one part at a time is also taken out of each sheet: for 940 of 1,227 parts, the cases then fail. Most of the others are names of abilities and kinds of damage, or the numbers of an attack; dice, DCs, abilities, conditions and distances are compared with the official text instead.

## When the book leaves something open

An explicit rule is a rule. Where the book can be read in two ways, the question stands in the case, with who answers it: the GM once for the campaign, or in the scene. A case that needs an answer and has none does not pass. An official clarification comes before a ruling.

## What the prototype showed

- **It can work from end to end.** Eight monsters of the cases were translated from their text and played, with only the names matched to those of the cases: 21 of 28 situations end as in the book. The other seven need a sentence that the translator said it did not understand.
- **It can be wrong without knowing.** Of 45 translations drawn at random and read against the text, one was wrong: after a sentence it did not know, it tied the next save to the wrong moment. A sheet with anything unknown in it must therefore not play by itself.
- **A sentence often holds several rules**, and a fourth kind of entry, story, was needed.

## What it found in today's readers

Sizes, times and conditions of every sentence were looked up in what each reader made of it. That turned up five sentences that today's readers hear only in part. They were seen in the reader, and not played. All five are mended since:

| Monster                   | What was lost                                                     |
| ------------------------- | ----------------------------------------------------------------- |
| Displacer Beast           | Only Large or smaller targets fall Prone: the size is not read    |
| Tarrasque                 | Its shock wave has the same fault, for Medium or smaller          |
| Azer Sentinel, Pyromancer | The burning aura does not stop while the azer is Incapacitated    |
| Cockatrice                | Its Petrified condition ends after 24 hours: the time is not read |
| Yetis, Troglodyte         | Whoever saves is immune for one hour: only "24 hours" is read     |

The prototype lost one such fact: the largest size that an Animal Lord can take.

## What it does not show

The simulator knows no line of sight, no free order for things that happen at the same time, no checks to escape, no armour being put on, and nothing about objects. The 45 translations were read by one reader.

## Look for yourself

| Command                            | Shows                                                    |
| ---------------------------------- | -------------------------------------------------------- |
| `node --test tests/sheet.test.mjs` | The sheets and the 21 cases                              |
| `node tests/sheet/holes.mjs`       | Which parts of a sheet no case needs                     |
| `node tests/sheet/compare.mjs`     | The table above. Needs the official data on the computer |
| `node tests/sheet/write-cases.mjs` | Writes the page of the cases again                       |
