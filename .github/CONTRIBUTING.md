# Contributing

## Set up

Node 20 or later. The tests need nothing else; `npm install` brings the formatter and the linter.

| Command             | What it does                                                   |
| ------------------- | -------------------------------------------------------------- |
| `npm test`          | Every test, without Foundry                                    |
| `npm run check`     | Format, lint and tests: run it before every change is sent     |
| `npm run benchmark` | Twelve scenes, a thousand times each, with their times         |
| `npm run test:long` | Random fights only. `FIGHTS` sets how many, `SEED` repeats one |

## Where things go

| Folder            | Holds                                         | May use             |
| ----------------- | --------------------------------------------- | ------------------- |
| `scripts/engine`  | The engine. It knows nothing of Foundry       | nothing else        |
| `scripts/content` | Rules as data                                 | `engine`            |
| `scripts/foundry` | Carrying out: rolls, documents, turns, tokens | `engine`, `content` |
| `scripts/world`   | Checking and repairing a world                | `engine`, `foundry` |
| `scripts/ui`      | Cards, windows and the mouse                  | all of the above    |

`tests/architecture.test.mjs` fails when a file breaks this. Its lists of exceptions may shrink, not grow.

## Rules of the house

- A change to a document goes through `scripts/foundry/authority.mjs`, so that it can be undone and is checked at the GM.
- A bug that is fixed gets a test that failed before.
- A new spell, feature or item is data in `scripts/content`. See [Writing rules](../docs/developers/rules.md).
- No text, statistics or art from the books. Write rules in your own words.
- Say in [CHANGELOG.md](../CHANGELOG.md) what changed for whoever plays.

When a random fight fails, its message begins with `SEED=<n>`. Set that number in the `SEED` variable to play the same fight again.

## Branches, commits and versions

| What         | How                                                                                                                                    |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Branches     | `main` always works. Work in `fix/…`, `feature/…` or `docs/…`, and open a pull request                                                 |
| Commits      | One change each. The first line says what it does: "Undo gives the ammunition back"                                                    |
| Versions     | `0.x.0` for new things, `0.x.y` for corrections. From 1.0.0 on, a change that breaks other modules gets a new main version             |
| Releases     | A tag with the version of `module.json`. GitHub runs all checks, then adds the zip and the manifest. Marked as pre-release until 1.0.0 |
| Both modules | Version numbers of their own. What ARC – UI may count on is in `scripts/ui/interfaces.mjs`                                             |

Labels: `bug`, `wrong rule`, `regression`, `enhancement`, `rules-engine`, `combat`, `ui`, `compatibility`, `performance`, `architecture`, `documentation`, `help wanted`.

What you send is under the [MIT License](../LICENSE) of the project. Be kind: the [code of conduct](CODE_OF_CONDUCT.md) is short.
