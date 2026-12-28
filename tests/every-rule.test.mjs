/**
 * Every rule in the book is carried out once, by itself, on a monk, a fighter and a wizard in one. It shows that each word
 * of each rule finds what it needs and that no formula is broken. Whether the numbers are those of the book is for
 * sheet/against-book.mjs, and whether they come at the right moment for the tests that play them.
 */
import test from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, newScene, usersAre, newCombat, posted, affect, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { context } = await import("../scripts/foundry/candidates.mjs");
const { Log } = await import("../scripts/foundry/log.mjs");
const { perform } = await import("../scripts/foundry/perform.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
registerAll(book);
Object.assign(fake.SETTINGS, { enabled: true, promptSeconds: 0, textReader: true });
CONFIG.DND5E.conditionTypes ??= {};
CONFIG.DND5E.skills ??= {};
for (const id of ["ath", "acr", "med"]) CONFIG.DND5E.skills[id] ??= { label: id };

const levels = { barbarian: 20, bard: 20, cleric: 20, druid: 20, fighter: 20, monk: 20 };
Object.assign(levels, { paladin: 20, ranger: 20, rogue: 20, sorcerer: 20, warlock: 20, wizard: 20 });

test("every rule can be carried out", async () => {
  const wrong = [],
    { error, warn } = console;
  let played = 0;
  for (const { id, rules } of book.entries)
    for (const rule of rules) {
      const scene = newScene(),
        me = player("me");
      canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
      newCombat();
      usersAre(me);
      game.user.flags ??= {};
      me.query = async () => null;
      FakeRoll.next = [];
      posted.length = 0;
      const actor = creature("Hero", { x: 0, scene, owner: me, hp: 50, classes: levels }),
        target = creature("Foe", { x: 100, side: -1, type: "npc", scene, hp: 90 }),
        item = giveItem(actor, id, { uses: 5 }),
        activity = fake.activity(item, { Flow, type: "save" });
      actor.rollSkill = target.rollSkill = async () => [{ total: 15 }];
      actor.system.attributes.hp.value = 20;
      await affect(actor, id, actor, { item: item.uuid });
      const [effect] = actor.effects,
        ctx = { ...context({ self: actor, other: target, activity }), activity },
        c = { identifier: id, name: id, item, actor, rule, ctx, effect, src: { origin: actor.uuid, dc: 15 } };
      console.error = (...said) => wrong.push(`${id} (${rule.when}): ${said.map(s => s?.message ?? s).join(" ")}`);
      console.warn = () => {};
      try {
        await perform(c, { target, log: new Log(), activity, victim: actor });
        played++;
      } catch (err) {
        wrong.push(`${id} (${rule.when}): ${err.message}`);
      }
      Object.assign(console, { error, warn });
    }
  assert.deepEqual(wrong.slice(0, 25), [], `${wrong.length} of ${played}`);
  assert.ok(played > 900, String(played));
});
