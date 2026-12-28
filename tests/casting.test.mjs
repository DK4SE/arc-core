/** The slot is chosen before the target, and dnd5e's window stays shut. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
Object.assign(fake.SETTINGS, { quickUse: true, aimMode: true, enabled: true });
const { questionsOf, settle, levelsOf } = await import("../scripts/ui/casting.mjs");

let asked, answer;
beforeEach(() => {
  asked = 0;
  answer = null;
  game.combat = null;
  fake.SETTINGS.quickUse = true;
  globalThis.foundry.applications = {
    ...globalThis.foundry.applications,
    api: {
      DialogV2: {
        wait: async ({ buttons }) => {
          asked++;
          return answer === null ? null : buttons[answer].callback();
        }
      }
    }
  };
});
const spell = ({ level = 1, slots = { spell1: 2 }, pays = true, held = [], properties = [], ...more } = {}) => ({
  type: "save",
  isSpell: true,
  canScale: pays,
  requiresSpellSlot: pays,
  requiresConcentration: held.length > 0,
  item: { name: "Test spell", type: "spell", system: { level, properties: new Set(properties) } },
  actor: {
    concentration: { effects: new Set(held) },
    system: {
      spells: Object.fromEntries(
        Object.entries(slots).map(([k, value]) => [k, { value, max: 4, level: Number(k.at(-1)) || 2 }])
      )
    }
  },
  ...more
});

test("one level left: nothing is asked and the slot is set", async () => {
  const usage = await settle(spell(), {});
  assert.equal(asked, 0);
  assert.deepEqual([usage.spell.slot, usage.arc.quick], ["spell1", true]);
});
test("several levels: asked once, and the answer is kept", async () => {
  answer = 1;
  const activity = spell({ slots: { spell1: 2, spell3: 1 } }),
    usage = await settle(activity, {});
  assert.equal(usage.spell.slot, "spell3");
  assert.deepEqual(levelsOf(activity, usage), { above: 2, spellLevel: 1 });
  await settle(activity, usage);
  assert.equal(asked, 1);
});
test("closing the window casts nothing", async () => {
  assert.equal(await settle(spell({ slots: { spell1: 1, spell2: 1 } }), {}), null);
});
test("cantrips and at-will spells go straight on, unless Concentration would end", async () => {
  assert.equal((await settle(spell({ pays: false }), {})).arc.quick, true);
  assert.equal(asked, 0);
  answer = 0;
  const usage = await settle(spell({ pays: false, held: [{ name: "Bless" }] }), {});
  assert.deepEqual([asked, usage.arc.quick, usage.spell], [1, true, undefined]);
});
test("a Ritual is offered outside a fight and costs no slot", async () => {
  answer = 1;
  const usage = await settle(spell({ properties: ["ritual"] }), {});
  assert.deepEqual(usage.consume, { spellSlot: false });
});
test("dnd5e's window stays for amounts, for empty slots and for whoever wants it", () => {
  assert.equal(questionsOf(spell({ isSpell: false, canScale: true })), null);
  assert.equal(questionsOf(spell({ slots: { spell1: 0 } })), null);
  assert.equal(questionsOf(spell(), { arc: { window: true } }), null);
  fake.SETTINGS.quickUse = false;
  assert.equal(questionsOf(spell()), null);
});
