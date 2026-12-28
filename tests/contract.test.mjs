/**
 * Contract: what this module uses of Foundry and dnd5e is really there, in the versions installed on this computer.
 * Looks for names in their files; it proves that something exists, not that it behaves. Skipped where they are not installed.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)),
  data = path.resolve(here, "../../.."),
  system = path.join(data, "systems/dnd5e"),
  app = process.env.FOUNDRY_APP ?? "C:/Program Files/Foundry Virtual Tabletop/resources/app";
const has = file => fs.existsSync(file),
  read = file => fs.readFileSync(file, "utf8");
const tree = dir =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap(f => (f.isDirectory() ? tree(path.join(dir, f.name)) : [path.join(dir, f.name)]));
const code = dir =>
  tree(dir)
    .filter(f => /\.m?js$/.test(f))
    .map(read)
    .join("\n");
const missing = (text, names) =>
  names.filter(name => !new RegExp(`(?<![\\w$])${name.replace(/[.$]/g, "\\$&")}(?![\\w$])`).test(text));
const ours = code(path.join(here, "../scripts"));

test("dnd5e: hooks, methods and data", { skip: !has(path.join(system, "dnd5e.mjs")) }, t => {
  const text = read(path.join(system, "dnd5e.mjs"));
  t.diagnostic(`dnd5e ${JSON.parse(read(path.join(system, "system.json"))).version}`);
  const hooks = [...new Set([...ours.matchAll(/\blisten\(\s*"dnd5e\.(\w+)"/g)].map(m => m[1]))];
  assert.ok(hooks.length > 5);
  // Some names are put together there: `dnd5e.pre${name}` or `dnd5e.${hook}Configuration`.
  const said = hook => text.includes(`dnd5e.${hook}`) || text.includes(`"${hook}"`),
    parts = hook => {
      const [, name] = hook.match(/^preRoll(\w+)$/) ?? [];
      return (
        !!name &&
        text.includes("dnd5e.preRoll${hookName.capitalize()}") &&
        text.includes(`"${name[0].toLowerCase()}${name.slice(1)}"`)
      );
    },
    built = hook => /Configuration$/.test(hook) && /dnd5e\.post\$\{[^}]+\}(Roll)?Configuration/.test(text);
  assert.deepEqual(
    hooks.filter(h => !said(h) && !parts(h) && !built(h)),
    []
  );
  const methods =
    "applyDamage calculateDamage rollSavingThrow rollSkill rollConcentration endConcentration rollAttack rollDamage getAppliedEffectChanges refund getDependents forApplication planTeleport canPlanTeleport";
  assert.deepEqual(missing(text, methods.split(" ")), []);
});
test("Foundry: documents, movement and queries", { skip: !has(path.join(app, "client")) }, t => {
  const text = code(path.join(app, "client")) + code(path.join(app, "common"));
  const { generation, build } = JSON.parse(read(path.join(app, "package.json"))).release;
  t.diagnostic(`Foundry ${generation}.${build}`);
  const hooks = [...new Set([...ours.matchAll(/(?:Hooks\.once|\blisten)\(\s*"(\w+)"/g)].map(m => m[1]))];
  // Foundry puts together the names for its documents and windows.
  const built = /^(pre)?(create|update|delete|Create|Update|Delete)[A-Z]|^(render|getHeaderControls)|^refresh/;
  assert.deepEqual(
    missing(
      text,
      hooks.filter(h => !built.test(h))
    ),
    []
  );
  const methods =
    "toggleStatusEffect createEmbeddedDocuments deleteEmbeddedDocuments getActiveTokens checkCollision measurePath testUserPermission saveDataToFile copyPlainText enrichHTML DialogV2 ApplicationV2 moveTokens activeGM registerMenu ACTIVE_EFFECT_SHOW_ICON";
  assert.deepEqual(missing(text, methods.split(" ")), []);
  assert.match(text, /async move\(waypoints/);
  assert.match(text, /@returns \{Promise<boolean>\}/);
});
test("the parts of Foundry that are not public, and that we use, are the ones we wrote down", () => {
  const used = [...new Set([...ours.matchAll(/[.]\??(_[a-zA-Z]\w+)/g)].map(m => m[1]))].sort();
  const known = [
    "_evaluateTotal",
    "_findSupportingSurface",
    "_id",
    "_lifeSpan",
    "_movementPlanningContext",
    "_placementContext",
    "_source",
    "_stats",
    "_total"
  ];
  assert.deepEqual(
    used.filter(name => !known.includes(name)),
    []
  );
  assert.match(read(path.join(here, "../docs/developers/README.md")), /_findSupportingSurface/);
});
