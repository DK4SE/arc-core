<img src="../../assets/strip.webp" alt="" width="100%">

<p align="center"><a href="../../README.md">Home</a> · <a href="../README.md">Documents</a> · <b>Overview</b> · <a href="rules.md">Rules</a> · <a href="api.md">API</a> · <a href="testing.md">Testing</a> · <a href="cases.md">Cases</a> · <a href="decisions.md">Decisions</a> · <a href="rule-sheet.md">Rule sheet</a></p>

# For developers

| You want to                                      | Read                                                              |
| ------------------------------------------------ | ----------------------------------------------------------------- |
| Understand the ideas first                       | [How it works, under the hood](../how-it-works.md#under-the-hood) |
| Write a rule for a spell, a feature or an item   | [Writing rules](rules.md)                                         |
| Build a module that talks to ARC                 | [API](api.md)                                                     |
| Change the code, and send it                     | [Contributing](../../.github/CONTRIBUTING.md)                     |
| Run the tests, draw the pictures, make a release | [Testing](testing.md)                                             |
| See what the hard rules have to do               | [The 21 cases](cases.md)                                          |
| Know why it is built this way                    | [Decisions](decisions.md)                                         |

The rest of this page is the architecture: how the code is laid out, as it is today.

## Two modules, one door

ARC – CORE carries out the rules and works alone. ARC – UI only draws, and asks the core for everything through `api.ui`. The core never looks for an interface: an interface presents itself, and both compare the number of the contract they were written for ([decision 7](decisions.md#7-the-interface-is-optional-and-has-a-contract)).

```mermaid
flowchart LR
  person([Player or GM]) --> ui[ARC – UI<br/>bar, portraits, turn order]
  person --> own[Cards, menus and mouse<br/>of ARC – CORE]
  ui -- "api.ui, contract 1" --> core[ARC – CORE<br/>rules and execution]
  own --> core
  core -- "hooks: state, word, asking" --> ui
  core --> dnd[dnd5e: rolls, sheets, activities]
  core --> foundry[Foundry VTT: documents, map, sockets]
```

## Layers

A file may only import from the layers below it. `tests/architecture.test.mjs` fails when one does not.

```mermaid
flowchart TD
  main[main.mjs<br/>hooks and public API] --> ui
  ui[ui: cards, windows, mouse] --> world
  ui --> foundry
  world[world: checking and repairing a world] --> foundry
  foundry[foundry: rolls, documents, turns, tokens] --> content
  foundry --> engine
  content[content: rules as data] --> engine
  engine[engine: pure logic, no Foundry]
```

| Layer     | Does                                                                                                              | Files to start with                                                                    |
| --------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `engine`  | Rule book and validation, conditions, the stages, order, damage arithmetic, reading of English text, path finding | `conductor`, `fight`, `rules`, `conditions`, `executor`, `damage`, `reader`, `account` |
| `content` | Spells, features, feats, items and monster traits, as tables from identifier to rules                             | `index`, then one file for each subject                                                |
| `foundry` | Carries a use out: finds rules, rolls, asks, changes documents, follows turns and movement                        | `director`, `flow`, `attack`, `saves`, `harm`, `perform`, `candidates`, `authority`    |
| `world`   | Finds and repairs what other modules left in a world; brings over data of older names                             | `scan`, `repair`, `heritage`                                                           |
| `ui`      | The card, aiming, menus, settings, the rule editor, the trace                                                     | `card`, `pointer`, `menu`, `settings-panel`, `trace-panel`                             |

## The life of a use

Using an item, a turn that begins, a fall and a step are all **actions**, and go through the same executor. Each action passes named **stages**. Rules are read at moments inside a stage, and other modules can come in before or after one.

```mermaid
sequenceDiagram
  actor P as Player
  participant D as dnd5e
  participant C as ARC – CORE
  participant G as GM's client
  P->>D: uses an item
  D->>C: before the use
  C->>C: declare, validate (allowed? which slot? whom?)
  C-->>D: go on
  D->>D: takes the cost
  D->>C: after the use
  C->>C: pay, target, cast, roll
  C->>P: react (Shield, Parry…)
  P-->>C: yes, no, or time is up
  C->>C: land, damage, plan
  C->>G: apply (one request, carried out once)
  G-->>C: what really changed
  C->>C: effect, follow, close
  C->>P: one card, with reasons and Undo
```

| Stage                 | What happens                                                            |
| --------------------- | ----------------------------------------------------------------------- |
| `declare`, `validate` | Before anything is spent. A listener can add reasons against it         |
| `pay`, `target`       | The cost is taken and the action marked; who is affected is settled     |
| `cast`                | Choices about the spell, and Counterspell                               |
| `roll`, `react`       | The d20 test, and the answers to it before anything is dealt            |
| `land`, `damage`      | Hit or miss, and the damage or healing that is rolled                   |
| `plan`, `apply`       | What everyone is about to take, then everyone takes it at the same time |
| `effect`              | Each condition or effect, one creature at a time                        |
| `follow`, `close`     | What comes after; the card is written, also after an error              |

Actions that are not a use have stages of their own: `moment` (turns, rests), `leave`, `move`, `arrive` and `fall`. The full list with its data is the constant `STAGES` in `scripts/engine/executor.mjs`, also as `api.stages`.

## The path of a rule

```mermaid
flowchart LR
  a[Discover<br/>item, effects, auras,<br/>rule book, text] --> b[Check<br/>its conditions]
  b --> c[Order<br/>after, priority,<br/>conflicts]
  c --> d[Choose and pay<br/>ask the owner]
  d --> e[Carry out<br/>each word]
  e --> f[Verify<br/>did it happen?]
  f --> g[Record<br/>card, trace, Undo]
```

A rule is data: `{ when, if, do }`. It comes from the item itself, from the rule book, or from the English text of a monster. A rule that does not apply says why, and each word it carries out ends as `applied`, `skipped`, `blocked`, `failed` or `unsupported` ([decision 2](decisions.md#2-nothing-disappears-in-silence)). How to write one: [Writing rules](rules.md).

## Damage

Every source of damage and healing goes through `foundry/harm.mjs`; the arithmetic is in `engine/damage.mjs`, without Foundry.

```mermaid
flowchart LR
  r[Rolled<br/>by dnd5e] --> p[Plan<br/>one list for all targets]
  p --> x[Rules change the list<br/>reductions, Resistance,<br/>Vulnerability, wards]
  x --> s[The list is saved<br/>on the card]
  s --> t[Everyone takes it<br/>at once]
  t --> w[Follow-up, one by one<br/>falling, kills, reactions]
```

Two things follow from that order. A paladin who falls to a Fireball still protects the others with the aura, and a page that is reloaded halfway finds on the card what was still owed.

## Who changes documents

- `foundry/authority.mjs` is the one place that changes documents during an action. Each change is written in a journal, which is what **Undo** reads backwards. The few files with an exception are listed, with the reason, in `tests/architecture.test.mjs`.
- What a player may not change is asked from the GM's client, which checks the request again on the present state and carries out each request once.
- Changes to one creature wait for each other on the same screen. A creature pays for one use at a time.
- Turns are conducted only on the screen of the active GM, by the [Director](../how-it-works.md#the-director), one after the other.
- What Foundry and dnd5e announce is heard in one place, `scripts/entrance.mjs` ([decision 11](decisions.md#11-one-door-for-what-foundry-announces)).
- Questions appear at the owner, with a time limit. No answer is "no".

## Errors and debugging

- An error in one rule is recorded and passed over; the other rules of the same hit go on. `close` always runs, so a card is never left open.
- The last 40 actions are kept in memory with every rule that was considered, its status and the reason: the timeline button on the card, or `api.traces()`. They are not written to the world ([decision 3](decisions.md#3-the-trace-stays-out-of-the-chat)).
- Players see what concerns them in the card, not in the console. **Settings → House rules → Advanced** can send a summary or everything to the console.
- **Report a bug** gathers versions, settings, errors and the last steps, without the names of people.

## Ways in for other modules

| To                            | Use                                      |
| ----------------------------- | ---------------------------------------- |
| Add or replace rules          | `api.content.register`                   |
| Change or stop a stage        | `api.onStage`                            |
| Draw an interface             | `api.ui`, and `api.ui.register`          |
| Listen                        | The hooks `arc-core.*`                   |
| Leave ARC out of a single use | `activity.use({ arc: { plain: true } })` |

All of them, with examples: [API](api.md).

## Private parts of Foundry

Foundry treats what begins with `_` as private: it may change without notice.

| What                                                     | Where                           | What for                                        | If it is gone                          |
| -------------------------------------------------------- | ------------------------------- | ----------------------------------------------- | -------------------------------------- |
| `token._source`                                          | `walk`, `climbs`, `opportunity` | The confirmed position, not the animated one    | `walk` uses the token; the others fail |
| `token._findSupportingSurface`                           | `climbs`                        | The height of the ground                        | It counts as 0                         |
| `canvas.*._placementContext`, `_movementPlanningContext` | `session`, `preview`            | To know that Foundry is using the mouse         | Both may answer the same click         |
| `Roll._total`, `_evaluateTotal`                          | `dice`                          | The total after one die was rolled again        | An error in those features only        |
| `_id`, `_stats`                                          | Data of documents               | To identify them, and mark where they came from | –                                      |

A test fails when another one appears that is not in this list.

The hooks and methods that ARC uses are looked up in the installed Foundry and dnd5e by `node --test tests/contract.test.mjs`. That proves that a name exists, not that it behaves the same. Run it after each update.

## Risks and debt

| Risk                                                        | Size     | What helps                                                                           |
| ----------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------ |
| No whole session with a group has been played               | **High** | The [playtest](../playtest.md), and backups                                          |
| An update of dnd5e changes hooks or methods                 | Medium   | `tests/contract.test.mjs`, after each update                                         |
| Reading text depends on the English wording of the books    | Medium   | The rule window of an item, and the coverage report                                  |
| A rule meets a feature of the same name from another source | Medium   | A switch for each mechanic                                                           |
| A turn waits for something that never comes                 | Medium   | Time limits, and the GM can always pass the turn. Never tried with several computers |
| Two screens change the same creature at the same moment     | Medium   | The GM's client decides on the present state. Never tried with a slow connection     |
| The trace is only on the screen that carried the action out | Low      | [Decision 3](decisions.md#3-the-trace-stays-out-of-the-chat)                         |
| The page is reloaded in the middle of an attack             | Low      | The card keeps the damage that is owed, and what follows it                          |

**Debt**

- 52 warnings of the linter and no error: functions longer or more branched than we want, most of them reading text, and long lines.
- `flow.mjs` has more than 1,000 lines, `demands.mjs`, `authority.mjs` and `perform.mjs` more than 700 each.
- Two circles of imports, both listed in `tests/architecture.test.mjs`: attacks, saves and what rules carry out need each other, and so do aiming and its preview. They work because nothing is used while loading. The test stops new ones.
- A few private parts of Foundry are in use: see [the list](#private-parts-of-foundry).
