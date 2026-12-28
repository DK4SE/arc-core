<img src="../../assets/strip.webp" alt="" width="100%">

<p align="center"><a href="../../README.md">Home</a> · <a href="../README.md">Documents</a> · <a href="README.md">Overview</a> · <a href="rules.md">Rules</a> · <a href="api.md">API</a> · <a href="testing.md">Testing</a> · <a href="cases.md">Cases</a> · <b>Decisions</b> · <a href="rule-sheet.md">Rule sheet</a></p>

# Decisions

Why things are the way they are. A decision that is replaced stays here and points to the new one. To add one: copy the shape of the last, with the next number.

## 1. Improve in small steps, no rewrite

**Context.** An early review found fourteen faults. The engine already knew nothing of Foundry, there was one executor, and changes to documents passed one place.

**Alternatives.** _A modular rewrite_: cleaner names, but hundreds of rules to check again. _A new start_: it would lose what had been corrected after reports from the table, and leave nothing to compare with until it was done.

**Decision.** Correct at the points that everything passes, step by step, with a backup before each step. Every earlier test stays green.

**Consequences.** Names in the public API and names in the code are not always the same; `engine/contract.mjs` translates between them.

## 2. Nothing disappears in silence

**Context.** Pushes, effects and conditions that Foundry or another module refused were announced as done, or not mentioned at all.

**Decision.** Every word that a rule carries out ends as `applied`, `skipped`, `blocked`, `failed` or `unsupported`. It is `applied` only when something entered the journal or the card. What a person has to do becomes a line with a hand; the rest is in the trace.

**Consequences.** An executor that changes nothing and does not say why shows up as `NO_CHANGE`. Cards are a little longer.

## 3. The trace stays out of the chat

**Context.** Explaining every rule takes a lot of data, and chat messages are saved in the world for good.

**Alternatives.** _In the message_: it survives a reload, but the world grows with every attack.

**Decision.** The last 40 actions stay in the memory of the screen that carried them out, with a limit for each. The card only has a button.

**Consequences.** Reloading the page clears the trace. Another person's screen does not have it.

## 4. A stable order, dependencies only when declared

**Context.** Rules of the same moment ran in the order they were found, and there was no way to say "after that one" or "not together with this one".

**Alternatives.** _Judging all rules again after each change_, as large rule engines do: powerful, but hard to predict at a table.

**Decision.** First `after` and `before`, then `priority`, then the order of discovery. Of rules in `conflicts` only the first runs. Circles are refused when the rules are registered.

**Consequences.** Rules without these keys behave as before. The idea of an ordered agenda comes from rule engines such as Drools.

## 5. One answer for each chain of damage

**Context.** Two creatures that hurt whoever hurts them answered each other until one fell.

**Decision.** Within one chain of damage each rule of each creature answers once, and a chain is at most 12 steps deep.

**Consequences.** A rule that should answer twice in the same chain cannot. The rules of 2024 have none that we know of.

## 6. No library modules

**Context.** Combat modules often ask for libraries to wrap Foundry's methods and to talk between screens. Foundry 14 has queries between clients, regions, and effects that expire by themselves.

**Alternatives.** _libWrapper, socketlib, DAE_: well known, but three more things to install, update and support.

**Decision.** Use only what Foundry and dnd5e offer.

**Consequences.** Nothing else to install. Where Foundry has no public way, a private part is used, listed in [Compatibility](../guide.md#what-it-works-with) and watched by a test.

## 7. The interface is optional and has a contract

**Context.** The action bar read the core's API without any agreement. A new version of one could break the other without a word.

**Alternatives.** _One module for both_: simpler to release, but everyone would get the bar, and no other interface could take its place.

**Decision.** The core publishes `api.ui.contract`, a number. What belongs to it is in `scripts/ui/interfaces.mjs`. An interface presents itself with `api.ui.register`; when the numbers differ, it stays out and says why. The core only recommends an interface, and never needs one.

**Consequences.** Two repositories with versions of their own. Taking something out of the contract needs a new number; adding does not.

## 8. Plain JavaScript, no build step

**Context.** Foundry loads ES modules as they are. A build step or TypeScript would add tools between the source and what runs.

**Alternatives.** _TypeScript_: finds wrong types early, but Foundry 14 and dnd5e have no complete official types, and the released code would no longer be the code in the repository.

**Decision.** Modern JavaScript with JSDoc where a shape is not obvious. Checks at the borders: rules are validated when they are registered, and `tests/contract.test.mjs` looks up every hook and method in the installed Foundry and dnd5e.

**Consequences.** Errors on a user's screen point at the real line. Types are not checked everywhere; tests have to cover that. Worth another look if official types appear.

## 9. No switch to rule sheets for now

**Context.** Many rules work for one creature and not for another. One proposal was to translate every text once into a common description, the rule sheet, and to play only from that. It would replace the readers of today and much of the engine.

**Alternatives.** _Switch at once_: a rewrite on a promise. _Do nothing_: the silent losses stay. _Try it beside the engine first_, with limits set beforehand.

**Decision.** The last one. The format describes all 21 hard cases, but the prototype of the translator understands fewer sentences than today's readers. The engine stays. The cases, the format and the prototype stay too, as tests: see [The rule sheet](rule-sheet.md).

**Consequences.** Known differences from the book are tests marked "todo" and are mended one by one. The readers of today should learn to say which words they did not use. A test fails on the day the prototype understands more; then this is decided again.

## 10. A Director for the whole fight

**Context.** ARC resolved each action, but a fight was held together by hooks that each did a part when Foundry said that a turn had changed. The next creature could act while the end of the turn before was still being rolled. Surprise, ties and Legendary Actions were left to the GM.

**Alternatives.** _More hooks_, with flags to keep them in order. _A combat tracker of our own_, which breaks other modules that show turns. _One place that holds the change of turn_, and lets it pass when everything before it is done.

**Decision.** The last one. A small machine runs scenes made of parts (`engine/conductor.mjs`); the scenes of a fight are data (`engine/fight.mjs`). Foundry's combat stays the only record of whose turn it is.

**Consequences.** The order can be read in one file and is tested without Foundry. Its state is plain data, so a reload goes on where it was. A turn can take a moment longer to pass, so the GM can always pass it anyway. Without a GM connected, Foundry changes turns alone.

## 11. One door for what Foundry announces

**Context.** Hooks of Foundry were listened to in many files. Which came first depended on which file was loaded first.

**Decision.** Everything enters through `scripts/entrance.mjs`. A test fails when another file calls `Hooks.on`. `api.listening()` shows who listens to what.

**Consequences.** One place to look when something happens twice, or not at all. An error in one listener does not take the others away.

## 12. Every sentence is accounted for

Carries on from [decision 9](#9-no-switch-to-rule-sheets-for-now).

**Context.** The readers of monster text said what they had understood, and nothing about the rest. The seal of a monster could say "ARC" while a sentence of its action was lost. The prototype of the rule sheet was worse at reading, but it knew what it had not read.

**Alternatives.** _Mark every word a reader uses_, in some forty readers. _Leave one sentence out at a time_ and see whether the result changes.

**Decision.** The second one, in `scripts/engine/account.mjs`. It needs nothing from the readers, so a new one cannot forget to take part.

**Consequences.** The share of monsters without a gap went down from 98.1% to 92.8%, because it is true now. "Heard" is still weaker than "right": that is what the [cases](cases.md) and the tests are for.

## 13. Where the text leaves room

**Context.** Fifteen questions of the [21 cases](cases.md) have no answer in the sentence they are about. ARC did what was easiest at the table, and gave away more than the book does: the total of an attack before Shield, the name of a spell before Counterspell.

**Decision.** First look for the answer elsewhere in the books; it settled two of them. For the others ARC takes the reading that adds nothing to the text. The cases say which is which.

**Consequences.** Some questions now come when the answer cannot help. Tables that want it otherwise need a setting that does not exist yet.
