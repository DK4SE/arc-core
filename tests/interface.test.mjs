/** What an interface of another module may count on. A change that would break one stops here, not at someone's table. */
import test from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, newScene, newCombat } = fake;
const { CONTRACT, CONTRACT_VERSION, register, interfaces } = await import("../scripts/ui/interfaces.mjs");
const { uiApi, state } = await import("../scripts/ui/api.mjs");

test("everything the contract names is there", () => {
  for (const name of CONTRACT.calls) assert.equal(typeof uiApi[name], "function", name);
  assert.equal(uiApi.contract, CONTRACT_VERSION);
});
test("the state has every part it promises, with a creature or without", () => {
  const scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  const hero = creature("Hero", { scene, hp: 20 });
  for (const said of [state(hero.token), state(null)])
    assert.deepEqual(Object.keys(said).sort(), [...CONTRACT.state].sort());
  assert.equal(state(null).movement, null);
});
test("an interface says that it is there; one from another time is told so", () => {
  const before = interfaces().length;
  assert.deepEqual(register({ id: "a-bar", title: "A Bar", contract: CONTRACT_VERSION, open: "not a function" }), {
    ok: true,
    contract: CONTRACT_VERSION
  });
  assert.equal(interfaces().at(-1).open, null);
  register({ id: "a-bar", title: "A Bar", contract: CONTRACT_VERSION });
  assert.equal(interfaces().length, before + 1, "twice is once");
  assert.match(register({ id: "b", title: "Old", contract: 0 }).why, /older.*Update Old/);
  assert.match(register({ id: "c", title: "New", contract: 99 }).why, /newer.*Update ARC/);
  assert.equal(register({}).ok, false);
  assert.equal(register().ok, false);
  assert.equal(interfaces().length, before + 1);
});
test("ARC never asks for an interface", async () => {
  const { readFile } = await import("node:fs/promises"),
    manifest = JSON.parse(await readFile(new URL("../module.json", import.meta.url), "utf8"));
  assert.equal(manifest.relationships.requires, undefined);
  assert.equal(manifest.relationships.recommends[0].id, "arc-ui");
});
test("an interface brings its own window for the saves that players roll", async () => {
  const { doSave, windows } = await import("../scripts/foundry/saves.mjs"),
    hero = creature("Roller", { scene: newScene() }),
    asked = { actor: hero.uuid, ability: "dex", dc: 13, bonus: ["1d4"], disadvantage: false };
  await doSave(asked);
  assert.deepEqual(hero.saves.at(-1), {}, "what is not so is left to the sheet");
  let seen = null;
  register({
    id: "w",
    title: "W",
    contract: CONTRACT_VERSION,
    rollSave: async info => ((seen = info), info.roll({ advantage: true, parts: ["2"] }))
  });
  assert.equal(typeof windows.save, "function");
  assert.equal((await doSave({ ...asked, dialog: true })).total, 10);
  assert.deepEqual([seen.dc, seen.ability, seen.bonus], [13, "dex", ["1d4"]]);
  assert.deepEqual(hero.saves.at(-1), { advantage: true });
  windows.save = async () => null;
  assert.equal(await doSave({ ...asked, dialog: true }), null, "closed without rolling");
  windows.save = null;
});
test("what there is to climb, and knocking out", async () => {
  const hero = creature("Climber", { scene: newScene() });
  game.user.isGM = false;
  assert.deepEqual(uiApi.climbs(hero.token), { up: 0, down: 0, hold: null });
  assert.equal(uiApi.climbs(null).up, 0);
  hero.token.elevation = 5;
  assert.deepEqual(uiApi.climbs(hero.token), { up: 10, down: 5, hold: null });
  fake.SETTINGS.knockOut = true;
  assert.equal(uiApi.knockOut(), true);
});
