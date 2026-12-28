<img src="../../assets/strip.webp" alt="" width="100%">

<p align="center"><a href="../../README.md">Home</a> · <a href="../README.md">Documents</a> · <a href="README.md">Overview</a> · <a href="rules.md">Rules</a> · <b>API</b> · <a href="testing.md">Testing</a> · <a href="cases.md">Cases</a> · <a href="decisions.md">Decisions</a> · <a href="rule-sheet.md">Rule sheet</a></p>

# API for other modules

`const api = game.modules.get("arc-core").api`

| To                                         | Use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Add rules                                  | `register(table, source, sources)`. Returns what was wrong; a rule with a problem is left out. `sources` maps a compendium uuid to an identifier, for items whose own identifier says nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Take them back                             | `unregister(source)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Build a rule from a recipe                 | `build("extra-damage", { formula: "2d6", type: "fire" })`. The list is `recipes`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Add actions                                | `registerActions(table, source)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| See what there is                          | `content()`, `sources()`, `rulesFor(item)`, `inspect(self, other, when, activity)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Follow the level                           | `level()`, `levelAtLeast("assisted")`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Open a window                              | `settings()`, `welcome()`, `checkWorld()`, `report()`, `bugReport()`, `edit(item)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Know what is going on (`api.ui`)           | `state()`, `attacks(actor)`, `unarmed(actor)`, `ammunition(activity)`, `priceOf(activity)`: what it costs by the rules, `goesOn(activity)`: null, or `{ level, begins }` for a later part of a spell that is there already, which takes no slot; `begins` says whether its Concentration starts anew, `saysWhom(activity)`: whom the text of a feature is for when its data only says "self", as `{ count, feet }` or `{ around, foes }`, or null, `lights(token)`, `actions`, `spent(actor)`, `issues(activity)`, `hands(activity)`: why no hand is free for it, or null. `lights(token)` gives `{ item, lit, left, until, why }`: how many are left, the world time it burns out, and why it cannot be lit |
| Act for the user (`api.ui`)                | `use(activity, mode, usage)`, `attack(token, target, activity)`, `approach(token, target, activity)`, `move(token, {x, y})`, `jump(token, {x, y})`, `stop()`, `action(id, token, target)`, `actOn(id, token)`, `readyAt(attack, token)`, `light(token, item)`, `watch(token, { always })`, `settleCheck(actor, { skill, ability, dc, total })`: what a failed check may still get, and its new total, `dash()`, `disengage()`, `dodge()`, `hide()`, `search()`, `spend(actor, "bonus")`                                                                                                                                                                                                                      |
| Leave ARC out of one use                   | `activity.use({ arc: { plain: true } })`: dnd5e alone, with its own buttons                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Work with the choice of targets (`api.ui`) | `chooseTargets(activity, count)`, `pick(token)`, `cancel()`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

| Hook                   | Fires                                                                                                                                                                                                                                                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `arc-core.ready`       | The rule book is ready for more: `(api)`                                                                                                                                                                                                                                                                                                |
| `arc-core.state`       | What a bar shows has changed: `(state)`                                                                                                                                                                                                                                                                                                 |
| `arc-core.targeting`   | A choice of targets starts `({ activity, count, picks })` or ends `(null, tokens)`                                                                                                                                                                                                                                                      |
| `arc-core.claimClick`  | Before a click on the map: `(event, { token, target })`. Return `false` to keep it                                                                                                                                                                                                                                                      |
| `arc-core.menu`        | Before a right-click menu opens: `(kind, entries, { token, target, cell })`. Kinds: `enemy`, `fallen`, `creature`, `self`, `ground`. An entry `{ line: true }` sets groups apart, `hostile: true` makes it an attack, which waits for Shift                                                                                             |
| `arc-core.word`        | On every screen that may know it: `({ token, text, roll, good, kind })`. A short word about a creature. `kind`: `attack`, `defence`, `save`, `check`, `initiative`, `reaction`, `damage`, `effect`, `supply`, `move` or `refusal`. `roll`: the total, or null. `good`: for that creature; null is neither. Nothing is drawn by the core |
| `arc-core.asking`      | Somebody else has to answer `({ id, waiting: true, user, names, actors, seconds })`, or has answered `({ id, waiting: false })`                                                                                                                                                                                                         |
| `arc-core.resolved`    | A use is over: `({ actor, item, activity, targets, lines, status })`                                                                                                                                                                                                                                                                    |
| `arc-core.criticalHit` | On a critical hit: `(event)`. Put a rule in `event.rule` to replace the double dice                                                                                                                                                                                                                                                     |
| `arc-core.door`        | Someone tried a locked door: `({ token, wall, way, total, opened })`                                                                                                                                                                                                                                                                    |

## Rules in plain words (`api.content`)

```js
Hooks.once("arc-core.ready", api => {
  const done = api.content.register("my-module", {
    "my-feature-id": {
      trigger: "attack.hit",
      oncePer: "turn",
      conditions: [{ otherWithin: 5 }],
      actions: [{ type: "condition.apply", condition: "prone" }]
    }
  });
  if (!done.ok) console.warn(done.wrong);
});
```

- The key is the identifier of the item. `api.capabilities()` lists every trigger, action type, stage and reason of this version; `api.version` changes its first number only when something that worked stops working.
- `content.validate(table)` checks without registering. What cannot be carried out is refused with the reason, never registered in silence.
- `priority` (higher first), `after`, `before`, `conflicts` and `requires` order and exclude rules, by identifier. An effect has `stack`: `"replace"` (the default), `"keep"` or `"multi"`.
- `content.addAction("my-module", "zap", { type: "formula", run })` brings an action of your own, used as `{ type: "my-module.zap", value }`. `run(value, { actor, target, item, name }, tools)` changes things through `tools` (`damage`, `condition`, `effect`, `note`, `missed`), so that Undo and the trace know of them. It is code of your module with the rights of whoever plays: there is no sandbox.
- `content.unregister("my-module")` takes everything back.

## What happened (`api.traces`)

`api.traces()`, `api.trace(id)` and `api.metrics()` read the last 40 actions of this screen: each rule, its status, the reason, and the time of each stage. `api.explain(id)` opens the window. The hook `arc-core.closed` sends the trace of every action that is over. Nothing is saved or sent anywhere.

`api.lessons()` gives what the engine noticed about its own rules on this computer, as `[{ about, text }]`: items that fail or are often undone, rules that never act. `api.forgetLessons()` starts again.

## Stages

The rule book says what applies; the executor (`scripts/engine/executor.mjs`) carries it out. Each thing that happens is an action of some `kind`, and goes through stages. The use of an item has the kind `use`:

`declare` → `validate` → `pay` → `target` → `cast` → `roll` → `react` → `land` → `damage` → `plan` → `apply` → `effect` → `follow` → `close`

From `roll` to `effect` they repeat for each attack and each target, and one can happen inside another: a hit that asks for a save has a `roll` inside `land`. `api.stages` says what each is for and which moments of the rules belong to it.

`plan` has everyone who is about to be hurt or healed in `data.entries`, each `{ target, amounts, multiplier }`: change them or take some out. Reductions, Resistances, Vulnerabilities and wards are counted there, those of the sheet too, so `apply` sees what is left: its `amounts` are final and its `multiplier` is 1. `apply` runs for all of them at the same time.

The other kinds use the same `roll`, `plan`, `apply`, `effect` and `close`, inside a stage of their own:

| Stage    | What                                                                                                               | Kinds                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| `moment` | `data.when`: `turnStart`, `turnEnd`, `initiative`, `ended`, `rested` or `shortRested`                              | `turnStart`, `turnEnd`, `combatStart`, `effectEnd`, `rest`          |
| `move`   | A stretch of a walk, from `data.cells[data.from]` to `data.cells[data.to]`. Return `false` to stop the token there | `move`, on the screen of whoever moves                              |
| `leave`  | `data.token` is leaving or entering the reach of `data.foe`. Return `false`, and there is no Opportunity Attack    | `move`                                                              |
| `arrive` | A token has moved, along `data.trail`: areas, and readied attacks                                                  | `arrival`, `area`, at the GM. After every move, however it was made |
| `fall`   | A creature lands after `data.feet`                                                                                 | `fall`                                                              |
| `roll`   | Also with `data.kind` `"death"`, `"concentration"` and `"check"`                                                   | `turnStart`, `concentration`, `action` (Hide, Search, doors)        |
| `follow` | What an action without an item does                                                                                | `action`                                                            |

```js
// Wind: arrows and bolts have Disadvantage.
api.onStage(
  "roll",
  (data, action) => {
    if (data.kind === "attack" && action.activity?.attack?.type?.value === "ranged")
      data.disadvantage.push("Strong wind");
  },
  { source: "my-weather", kinds: ["use"] }
);

// Half fire damage in the rain.
api.onStage(
  "apply",
  data => {
    for (const part of data.amounts) if (part.type === "fire") part.value = Math.floor(part.value / 2);
  },
  { source: "my-weather" }
);
```

- The handler gets `(data, action)` and may be `async`. Return `false` to skip the stage's own work. `{ when: "after" }` comes after it, with the result in `data.outcome`.
- `declare` and `validate` come before anything is spent, so they must answer at once. Add to `data.reasons` in `validate`, and the user is asked whether to go on anyway.
- `kinds` limits a listener to some kinds of action. Without it, it hears all of them, and `action.item` and `action.activity` are missing when no item is used.
- A listener that has not answered after two minutes is reported and passed over. One that needs longer calls `action.pause()`.
- `action` has `kind`, `path` ("land > roll"), `parent`, `stage`, `status`, `history`, `item`, `actor`, `targets`, `pause()`, `resume()` and `cancel("why", { refund: true, undo: true })`. A cancelled use stops before its next stage. `undo` does not reach extra attacks: each has a card of its own.
- One action can be part of another: the damage of an area belongs to the turn or the move that brought it. Cancelling the outer one stops both.
- `api.running()` lists what is under way on this screen. `unregister(source)` takes listeners away too. An error in a listener is reported and passed over.
- The hook `arc-core.stage` only tells: `(stage, action, data)`.
- If something fails halfway, the card is still written, so **Undo** can take back what was done.

The GM's client carries out turns and arrivals one at a time, in the order they happened:

- The end of a turn waits up to 20 seconds for a use of that creature that is still going on.
- Going back a turn and forward again repeats nothing, unless its card was undone.
- If one effect of a turn fails, the card says so and the others still happen.
- Whoever only passes through an area has entered it. Damage for each 5 feet, as in Spike Growth, counts only the squares inside.
- After each Opportunity Attack the rest of the walk is looked at again: someone may be dead, pushed or out of Reactions.

Not in the executor: drags that nobody can answer are Foundry's own and have only the `arrive` stage. Teleports, summons and other uses that dnd5e resolves only go through `pay`, `follow` and `close`. A turn or a move that a reload interrupts keeps a card with **Undo**, once it has changed something, but cannot be repeated from it.

When a player's screen needs the GM's, for a change to a creature that is not theirs:

- A request without an answer is sent once more, and the GM's screen still does it only once.
- The GM's screen refuses creatures that are neither the player's nor on the scene they look at or fight in, and cards of someone else.
- When a player leaves in the middle of a use, the GM can undo or repeat it from the card.
- Players need Foundry's permission "Query User", which they have by default.

## Interfaces

A bar or a HUD of another module can say that it is there. The core stays complete without one.

```js
Hooks.once("arc-core.ready", api => {
  const { ok, why } = api.ui.register({
    id: "my-bar",
    title: "My Bar",
    contract: 1,
    open: () => mySettings.render(true)
  });
  if (!ok) ui.notifications.error(`My Bar: ${why}`);
});
```

`contract` is the version of the contract the interface was written for. A different one is refused, with the reason. `api.ui.contract` is the number of this version of ARC, and `CONTRACT` in `scripts/ui/interfaces.mjs` lists the calls, the fields of `state()` and the hooks that belong to it: while the number stays, none of them goes away. `api.ui.interfaces` lists who has registered, and **Settings → General** shows it with a button that calls `open`.
