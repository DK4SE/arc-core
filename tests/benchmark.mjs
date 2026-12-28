/**
 * How long the engine itself takes, and whether the common scenarios come out right a thousand times.
 * In the stand-in for Foundry: no database, no network, no canvas. Only for comparing one version of this module with another.
 *   node tests/benchmark.mjs [times]
 */
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, affect, newScene, usersAre, newCombat, posted } = fake;
const { book, executor } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { turnMoment } = await import("../scripts/foundry/turns.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
fake.STRICT.on = false;
Object.assign(fake.SETTINGS, { enabled: true, promptSeconds: 0 });
CONFIG.DND5E.conditionTypes = {};
console.warn = () => {};
const weapon = { type: "weapon", system: { equipped: true } },
  hp = a => a.system.attributes.hp.value;
book.register(
  {
    "bench-extra": { when: "hit", do: { addDamage: { formula: "2", type: "fire" } } },
    "bench-prone": { when: "hit", do: { status: "prone" } },
    "bench-save": { when: "hit", do: { save: { ability: "con", dc: 15, status: ["prone"] } } },
    "bench-push": { when: "hit", do: { push: 10 } },
    "bench-ward": { when: "hitBy", cost: "reaction", ask: true, do: { ac: "5" } },
    "bench-burn": { when: "turnStart", holder: "effect", do: { damageSelf: { formula: "3", type: "fire" } } },
    "bench-aura": { when: "save", holder: "aura", radius: 10, do: { bonus: "3" } },
    "bench-dice": { when: "hit", ask: true, spend: { uses: true }, do: { addDamage: { formula: "4", type: "weapon" } } }
  },
  "bench"
);
const use = (hero, targets, how = {}, item = giveItem(hero, "w", weapon)) =>
  new Flow(fake.activity(item, { Flow, ...how }), { usage: { arc: { targets: targets.map(t => t.uuid) } } }).run();
/** Each answers whether the outcome was right. */
const SCENARIOS = {
  "basic attack": async ({ hero, foe }) => (await use(hero, [foe]), hp(foe) === 995),
  "extra damage": async ({ hero, foe }) => (giveItem(hero, "bench-extra"), await use(hero, [foe]), hp(foe) === 993),
  condition: async ({ hero, foe }) => (
    giveItem(hero, "bench-prone"),
    await use(hero, [foe]),
    foe.statuses.has("prone")
  ),
  immunity: async ({ hero, foe }) => {
    giveItem(hero, "bench-prone");
    foe.system.traits.ci.value.add("prone");
    await use(hero, [foe]);
    return !foe.statuses.has("prone") && posted.at(-1).lines.some(l => /immune/.test(l.text));
  },
  push: async ({ hero, foe }) => (giveItem(hero, "bench-push"), await use(hero, [foe]), foe.token.x === 300),
  save: async ({ hero, foe }) => (giveItem(hero, "bench-save"), await use(hero, [foe]), foe.statuses.has("prone")),
  reaction: async ({ hero, foe }) => {
    usersAre(Object.assign(player("gm", { wants: /ward/ }), { isGM: true }));
    game.users.activeGM = game.users[0];
    giveItem(foe, "bench-ward");
    await use(hero, [foe], { d20: 12 });
    return hp(foe) === 1000 && fake.spent(foe);
  },
  "limited resource": async ({ hero, foe }) => {
    const owner = player("me", { wants: /dice/ });
    usersAre(owner);
    hero.testUserPermission = u => u === owner;
    const item = giveItem(hero, "bench-dice", { uses: 1 });
    await use(hero, [foe]);
    await use(hero, [foe]);
    return hp(foe) === 986 && item.system.uses.spent === 1;
  },
  "area spell, 8 targets": async ({ hero, scene }) => {
    const all = Array.from({ length: 8 }, (_, i) =>
      creature(`T${i}`, { side: -1, x: 100 + i * 100, scene, type: "npc", hp: 1000 })
    );
    await use(
      hero,
      all,
      { type: "save", damage: "8d6", damageType: "fire" },
      giveItem(hero, "burst", { type: "spell", system: { level: 3 } })
    );
    return all.every(t => hp(t) < 1000);
  },
  "aura on a save": async ({ hero, foe, scene }) => {
    const ally = creature("Ally", { side: -1, x: 200, scene, hp: 10 });
    giveItem(ally, "bench-aura");
    giveItem(hero, "bench-save");
    await use(hero, [foe]);
    return foe.saves.length === 1;
  },
  "start of a turn": async ({ hero, foe }) => {
    await affect(foe, "bench-burn", hero);
    await turnMoment(foe, "turnStart");
    return hp(foe) === 997;
  },
  "same use announced twice": async ({ hero, foe }) => {
    const flow = new Flow(fake.activity(giveItem(hero, "w", weapon), { Flow }), {
      usage: { arc: { targets: [foe.uuid] } }
    });
    await flow.run();
    await flow.run().catch(() => {});
    return hp(foe) === 995;
  }
};
const times = Number(process.argv[2]) || 1000,
  rows = [];
for (const [name, play] of Object.entries(SCENARIOS)) {
  const all = [];
  let right = 0;
  for (let i = 0; i < times; i++) {
    const scene = newScene();
    canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
    newCombat();
    usersAre(player("me"));
    posted.length = 0;
    const hero = creature("Hero", { scene, hp: 1000 }),
      foe = creature("Foe", { side: -1, x: 100, scene, type: "npc", hp: 1000 });
    const began = performance.now();
    if (await play({ hero, foe, scene }).catch(() => false)) right++;
    all.push(performance.now() - began);
    fake.docs.clear();
  }
  all.sort((a, b) => a - b);
  const at = part => all[Math.floor(all.length * part)].toFixed(2);
  rows.push({ scenario: name, right: `${right}/${times}`, "p50 ms": at(0.5), "p95 ms": at(0.95) });
}
console.table(rows);
console.log(`Node ${process.version}, ${executor.traces.length} traces kept`);
