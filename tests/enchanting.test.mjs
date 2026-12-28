/** Enchantments: which weapon, which of the enchantments, what the spell before it had done, and Undo. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, giveItem, newScene, newCombat, player, usersAre, docs, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { enchant } = await import("../scripts/foundry/enchanting.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, textReader: true, economy: false });
CONFIG.DND5E.conditionTypes ??= {};

let scene, me, hero, friend, foe, made;
const start = wants => {
  usersAre((me = player("me", { wants })));
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  newCombat();
  FakeRoll.next = [];
  made = 0;
  hero = creature("Hero", { scene, hp: 60, owner: me });
  friend = creature("Friend", { scene, x: 100, hp: 60, owner: me });
  foe = creature("Foe", { scene, x: 100, side: -1, type: "npc", hp: 90 });
};
beforeEach(() => {
  game.user.targets = Object.assign(new Set(), {
    first() {
      return [...this][0];
    }
  });
  start(/nothing at all/);
});
const hp = actor => actor.system.attributes.hp.value;
const weapon = (actor, id, baseItem, kind = "melee") => {
  const item = giveItem(actor, id, {
    type: "weapon",
    system: { equipped: true, type: { value: "simpleM", baseItem } }
  });
  fake.activity(item, { Flow, kind, d20: 25, damage: "4" });
  return item;
};
/** A spell as dnd5e has it: it makes the enchantment on the item, and knows those it has made. */
function spell(id, names, { range = "self", ...more } = {}) {
  const effects = names.map((name, i) => ({ id: "p" + i, _id: "p" + i, name })),
    item = giveItem(hero, id, { type: "spell", effects }),
    a = fake.activity(item, { Flow, type: "enchant", name: "Enchant Weapon", damage: null }),
    applied = [];
  Object.assign(a, {
    restrictions: { type: "weapon", categories: new Set() },
    enchant: { self: false },
    range: { units: range },
    availableEnchantments: effects,
    canEnchant: i => (i.type === "weapon" ? true : [new Error("no")]),
    async applyEnchantment(profile, target) {
      const effect = {
        id: "x" + ++made,
        name: names[Number(profile.slice(1))],
        type: "enchantment",
        documentName: "ActiveEffect",
        parent: target,
        isAppliedEnchantment: true,
        system: { origin: { activity: a.uuid } },
        flags: {}
      };
      effect.uuid = "Enchantment." + effect.id;
      effect.toObject = () => ({ _id: effect.id, name: effect.name });
      effect.delete = async () => {
        target.effects.splice(target.effects.indexOf(effect), 1);
        applied.splice(applied.indexOf(effect), 1);
        docs.delete(effect.uuid);
      };
      target.effects.push(effect);
      applied.push(effect);
      docs.set(effect.uuid, effect);
      return effect;
    },
    ...more
  });
  Object.defineProperty(a, "appliedEnchantments", { get: () => applied });
  docs.set(a.uuid, a);
  return a;
}
const cast = async (a, targets = [], usage = {}) => {
  const flow = new Flow(a, { usage });
  await flow.aside(() => enchant(flow, targets));
  return flow.log;
};

test("the only weapon in hand is enchanted without a question", async () => {
  const club = weapon(hero, "club", "club");
  await cast(spell("magic-weapon", ["Magic Weapon +1"]));
  assert.deepEqual(
    [...club.effects].map(e => e.name),
    ["Magic Weapon +1"]
  );
});
test("with several, the caster chooses, also a friend's with a touch", async () => {
  start(/bow \(Friend\)/);
  const club = weapon(hero, "club", "club"),
    bow = weapon(friend, "bow", "shortbow", "ranged");
  await cast(spell("magic-weapon", ["Magic Weapon +1"], { range: "touch" }), [friend]);
  assert.equal(club.effects.length, 0);
  assert.equal(bow.effects.length, 1);
});
test("cast again, the first weapon loses it", async () => {
  start(/spear/);
  const magic = spell("magic-weapon", ["Magic Weapon +1"]),
    club = weapon(hero, "club", "club");
  await cast(magic);
  assert.equal(club.effects.length, 1);
  const spear = weapon(hero, "spear", "spear");
  await cast(magic);
  assert.deepEqual([club.effects.length, spear.effects.length], [0, 1]);
});
test("Shillelagh goes on a club or a quarterstaff, and on nothing else", async () => {
  const mace = weapon(hero, "mace", "mace"),
    staff = weapon(hero, "staff", "quarterstaff");
  await cast(spell("shillelagh", ["Shillelagh"]));
  assert.deepEqual([mace.effects.length, staff.effects.length], [0, 1]);
});
test("making a magic item out of a plain one stays on the card", async () => {
  const club = weapon(hero, "club", "club");
  await cast(spell("vicious-weapon", ["Vicious"], { activation: { type: "" } }));
  await cast(spell("flame-tongue", ["Ablaze"], { enchant: { self: true } }));
  assert.equal(club.effects.length, 0);
});
test("True Strike: the enchantment that suits the weapon, and its attack at once", async () => {
  const bow = weapon(hero, "bow", "shortbow", "ranged");
  game.user.targets.add({ document: foe.token });
  await cast(spell("true-strike", ["True Strike", "Ranged Weapon"]));
  assert.deepEqual(
    [...bow.effects].map(e => e.name),
    ["Ranged Weapon"]
  );
  assert.equal(hp(foe), 86);
});
test("a Dagger of Venom poisons with its first hit only", async () => {
  const dagger = weapon(hero, "dagger-of-venom", "dagger"),
    attack = dagger.system.activities[0],
    strike = () => new Flow(attack, { usage: { arc: { targets: [foe.uuid] } } }).run();
  foe.nextSaves = [1, 1];
  await strike();
  assert.ok(!foe.statuses.has("poisoned"), "no poison on it yet");
  const coat = { id: "coat", uuid: "Coat", name: "Poison Coat", type: "enchantment", isAppliedEnchantment: true };
  Object.assign(coat, {
    documentName: "ActiveEffect",
    parent: dagger,
    toObject: () => ({}),
    delete: async () => dagger.effects.splice(0)
  });
  docs.set("Coat", coat);
  dagger.effects.push(coat);
  await strike();
  assert.ok(foe.statuses.has("poisoned"));
  assert.equal(dagger.effects.length, 0);
});
