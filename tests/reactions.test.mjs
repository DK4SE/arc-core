/** Reactions are asked at once, settled in order, and only paid for when they still matter. */
import test from "node:test";
import assert from "node:assert/strict";

import { sleep, player, creature, newScene, usersAre, spent } from "./fake-foundry.mjs";

const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { Attack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");
const { showPrompt, dismissPrompt } = await import("../scripts/foundry/prompts.mjs");
registerAll(book);

function attackOn(target, attacker, total) {
  const activity = {
    type: "attack",
    actor: attacker,
    attack: { type: { value: "melee", classification: "weapon" } },
    damage: { parts: [] },
    item: { name: "Sword", identifier: "sword", type: "weapon", system: {} }
  };
  const log = new Log(),
    attack = new Attack({ activity, actor: attacker, log, args: { self: attacker, activity } }, target);
  Object.assign(attack, {
    total,
    dice: { formula: "1d20", options: {} },
    plan: { autoCrit: false },
    mode: "oneHanded"
  });
  attack.judge({ isCritical: false, isFumble: false });
  return attack;
}

test("everyone is asked at the same moment", async () => {
  const scene = newScene();
  const [a, b, c] = ["a", "b", "c"].map(n => player(n, { delay: 150 }));
  usersAre(a, b, c);
  const target = creature("T", { x: 0, owner: a, features: ["uncanny-dodge"], scene });
  creature("B", { x: 100, owner: b, features: ["interception"], scene });
  creature("C", { x: 100, owner: c, features: ["interception"], scene });
  await attackOn(target, creature("Foe", { x: 200, side: -1, scene }), 15).reactions();
  assert.deepEqual(
    [a, b, c].map(u => u.asked.length),
    [1, 1, 1]
  );
  // Nobody had answered yet when the last one was asked, however busy the computer is.
  const times = [a, b, c].map(u => u.asked[0].at);
  assert.ok(Math.max(...times) - Math.min(...times) < 150);
});

test("a miss closes the other windows and spends nothing for them", async () => {
  const scene = newScene();
  const a = player("a", { delay: 10, wants: /parry/ }),
    b = player("b", { delay: 200, wants: /interception/ });
  usersAre(a, b);
  const target = creature("T", { x: 0, owner: a, features: ["parry"], ac: 14, scene });
  const ally = creature("B", { x: 100, owner: b, features: ["interception"], scene });
  const attack = attackOn(target, creature("Foe", { x: 200, side: -1, scene }), 15);
  await attack.reactions();
  assert.equal(attack.result.hit, false);
  assert.equal(b.dismissed.length, 1);
  assert.deepEqual([spent(target), spent(ally)], [true, false]);
});

test("an ally's yes given early is not paid for once the attack already misses", async () => {
  const scene = newScene();
  const a = player("a", { delay: 100, wants: /parry/ }),
    b = player("b", { delay: 5, wants: /interception/ });
  usersAre(a, b);
  const target = creature("T", { x: 0, owner: a, features: ["parry"], ac: 14, scene });
  const ally = creature("B", { x: 100, owner: b, features: ["interception"], scene });
  await attackOn(target, creature("Foe", { x: 200, side: -1, scene }), 15).reactions();
  assert.deepEqual([spent(target), spent(ally)], [true, false]);
});

test("chosen reactions act and are paid for", async () => {
  const scene = newScene();
  const a = player("a", { wants: /uncanny/ }),
    b = player("b", { wants: /interception/ });
  usersAre(a, b);
  const target = creature("T", { x: 0, owner: a, features: ["uncanny-dodge"], scene });
  const ally = creature("B", { x: 100, owner: b, features: ["interception"], scene });
  const attack = attackOn(target, creature("Foe", { x: 200, side: -1, scene }), 15);
  await attack.reactions();
  assert.equal(attack.halve, true);
  assert.ok(attack.reduce > 0);
  assert.deepEqual([spent(target), spent(ally)], [true, true]);
});

test("one owner of several creatures gets one window", async () => {
  const scene = newScene(),
    a = player("a", { wants: /interception/ });
  usersAre(a);
  const target = creature("T", { x: 0, owner: a, features: ["uncanny-dodge"], scene });
  const ally = creature("B", { x: 100, owner: a, features: ["interception"], scene });
  await attackOn(target, creature("Foe", { x: 200, side: -1, scene }), 15).reactions();
  assert.equal(a.asked.length, 1);
  assert.equal(a.asked[0].sections.length, 2);
  assert.deepEqual([spent(target), spent(ally)], [false, true]);
});

test("Interception is not offered when the target is too far, even with another ally near", async () => {
  const scene = newScene(),
    a = player("a"),
    b = player("b", { wants: /./ });
  usersAre(a, b);
  const target = creature("T", { x: 0, owner: a, scene });
  const ally = creature("B", { x: 1000, owner: b, features: ["interception"], scene });
  creature("Other", { x: 1100, owner: a, scene });
  await attackOn(target, creature("Foe", { x: 200, side: -1, scene }), 15).reactions();
  assert.equal(b.asked.length, 0);
  assert.equal(spent(ally), false);
});

test("Counterspell: the first that works stops the rest", async () => {
  const scene = newScene();
  const a = player("a", { delay: 20, wants: /counterspell/ }),
    b = player("b", { delay: 200, wants: /counterspell/ });
  usersAre(a, b);
  const caster = creature("Mage", { x: 0, side: -1, scene });
  const [one, two] = [
    creature("A", { x: 100, owner: a, features: ["counterspell"], scene }),
    creature("B", { x: 100, owner: b, features: ["counterspell"], scene })
  ];
  for (const mage of [one, two]) {
    mage.system.spells = { spell3: { value: 1, level: 3 } };
    Object.assign(mage.items[0], { type: "spell", system: { level: 3, method: "spell", prepared: true } });
  }
  const activity = {
    type: "save",
    isSpell: true,
    actor: caster,
    item: { name: "Fireball", identifier: "fireball", type: "spell", system: { level: 3 } }
  };
  const flow = new Flow(activity);
  let saves = 0;
  flow.counteredBy = async () => (saves++, true);
  assert.equal(await flow.countered(), true);
  assert.equal(saves, 1);
  assert.deepEqual(
    [one, two].map(m => m.system.spells.spell3.value),
    [0, 1]
  );
  assert.equal(b.dismissed.length, 1);
  assert.deepEqual([spent(one), spent(two)], [true, false]);
});

test("a window that is taken back closes, also while it waits behind another", async () => {
  const opened = [];
  foundry.applications.api.DialogV2.wait = ({ render, content }) =>
    new Promise(resolve => {
      opened.push(content);
      render(null, { close: () => resolve(null) });
    });
  const ask = id =>
    showPrompt({ id, seconds: 5, sections: [{ title: "T", text: id, options: [{ id: "0:0", label: "Shield" }] }] });
  const first = ask("first"),
    second = ask("second");
  await sleep(5);
  dismissPrompt({ id: "second" });
  dismissPrompt({ id: "first" });
  assert.deepEqual([await first, await second], [[], []]);
  assert.equal(opened.length, 1);
  assert.equal(dismissPrompt({ id: "first" }), false);
});
