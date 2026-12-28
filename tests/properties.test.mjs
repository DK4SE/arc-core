/**
 * Random fights. Instead of examples, what must be true whatever happens:
 * Undo gives everything back, Hit Points stay between 0 and the maximum, and no text can break or stall the readers.
 * A failure names its seed: SEED=<n> node --test tests/properties.test.mjs plays that fight again.
 * FROM=<n> begins at that fight, so that several computers can share them.
 */
import test from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { player, creature, giveItem, newScene, usersAre, docs, newCombat, FakeRoll } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { prepareAttack } = await import("../scripts/foundry/attack.mjs");
const { Flow } = await import("../scripts/foundry/flow.mjs");
const { act } = await import("../scripts/foundry/authority.mjs");
const { readTraits } = await import("../scripts/engine/traits.mjs");
const { readClauses } = await import("../scripts/engine/clauses.mjs");
const { readPlan, namedActions, travel } = await import("../scripts/engine/plans.mjs");
const { readRules } = await import("../scripts/engine/reader.mjs");
const { problems, unheard } = await import("../scripts/engine/rules.mjs");
registerAll(book);
fake.usePrepare(prepareAttack);
Object.assign(fake.SETTINGS, { enabled: true, promptSeconds: 0, textReader: true });
CONFIG.DND5E.conditionTypes = {};
console.warn = () => {};

const ID = "arc-core",
  FIRST = Number(process.env.SEED ?? process.env.FROM ?? 1),
  FIGHTS = process.env.SEED ? 1 : Number(process.env.FIGHTS ?? 300);
/** The same numbers for the same seed (mulberry32). */
function chance(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const whole = (from, to) => from + Math.floor(next() * (to - from + 1));
  return { whole, one: list => list[whole(0, list.length - 1)], often: p => next() < p };
}

/* What a hit can bring. Each is a feature of its own, and a fight has a few of them at once. */
const HITS = {
  "prop-fire": { addDamage: { formula: "1d6", type: "fire" } },
  "prop-prone": { status: "prone" },
  "prop-two": { status: ["poisoned", "blinded"] },
  "prop-push": { push: 10 },
  "prop-pull": { pull: 5 },
  "prop-heal": { heal: "2d6" },
  "prop-temp": { tempHp: "7" },
  "prop-temp-other": { tempHpOther: "4" },
  "prop-self": { damageSelf: { formula: "1d4", type: "necrotic" } },
  "prop-more": { damageOther: { formula: "1d8", type: "cold" } },
  "prop-tired": { exhaust: 1 },
  "prop-stand": { endStatus: ["prone"] },
  "prop-slow": { effect: { source: "prop-slow", name: "Slowed", until: "sourceStart" } },
  "prop-burn": {
    effect: {
      source: "prop-burn",
      name: "Burning",
      rules: [{ when: "turnStart", holder: "effect", do: { damageSelf: { formula: "1d4", type: "fire" } } }]
    }
  },
  "prop-save": { save: { ability: "con", dc: 13, status: ["stunned"] } }
};
book.register(
  Object.fromEntries(Object.entries(HITS).map(([id, act]) => [id, { when: "hit", do: act }])),
  "properties"
);

let cards = 0;
function card() {
  const message = {
    id: `p${++cards}`,
    uuid: `ChatMessage.p${cards}`,
    documentName: "ChatMessage",
    isOwner: true,
    isAuthor: true,
    author: game.user,
    system: {},
    flags: {}
  };
  message.update = async changes => {
    for (const [path, value] of Object.entries(changes)) {
      const keys = path.split("."),
        last = keys.pop();
      foundry.utils.mergeObject(
        keys.reduce((o, k) => (o[k] ??= {}), message),
        { [last]: value }
      );
    }
    return message;
  };
  docs.set(message.uuid, message);
  game.messages.push(message);
  return message;
}
ChatMessage.implementation.create = async () => card();

/** Everything a use may change, as plain data. Marks without a value are the same as no marks. */
const picture = actors =>
  actors.map(a => ({
    name: a.name,
    hp: { ...a.system.attributes.hp, temp: a.system.attributes.hp.temp || 0 },
    exhaustion: a.system.attributes.exhaustion || 0,
    statuses: [...a.statuses].sort(),
    effects: a.effects.map(e => `${e.name}:${e.flags?.[ID]?.effect?.source ?? ""}`).sort(),
    at: [a.token.x, a.token.y],
    spent: Object.entries(a.flags[ID]?.spent ?? {})
      .filter(([, v]) => v != null)
      .map(([k]) => k)
      .sort()
  }));

/** Four people with a few features each, and what the seed makes them do. */
function table(seed) {
  const { whole, one, often } = chance(seed),
    scene = newScene(),
    me = player("me");
  newCombat();
  usersAre(me);
  game.messages = [];
  game.user = { id: "gm", name: "GM", isGM: true, targets: new Set() };
  FakeRoll.next = [];
  const people = ["Ann", "Bo", "Cy", "Di"].map((name, n) => {
    const hp = whole(3, 40),
      type = n % 2 ? "npc" : "character";
    return creature(name, { x: n * 100, y: 0, owner: me, scene, hp, side: n % 2 ? -1 : 1, type });
  });
  canvas.scene.tokens = scene.tokens;
  game.combat.combatants = people.map(actor => ({ actor, tokenId: actor.token.id }));
  for (const actor of people) {
    actor.system.attributes.hp.value = whole(1, actor.system.attributes.hp.max);
    if (often(0.3)) actor.system.attributes.hp.temp = whole(1, 8);
    for (const id of Object.keys(HITS)) if (often(0.25)) giveItem(actor, id);
  }
  const story = [];
  /** One attack by somebody on somebody else. */
  const strike = async () => {
    const who = one(people),
      target = one(people.filter(p => p !== who)),
      message = card();
    FakeRoll.next = Array.from({ length: whole(0, 8) }, () => whole(1, 6));
    const sword = giveItem(who, "longsword", { type: "weapon", system: { equipped: true, properties: new Set() } });
    story.push(`${who.name} hits ${target.name}`);
    const usage = { arc: { targets: [target.uuid] } };
    await new Flow(fake.activity(sword, { Flow }), { usage, results: { message } }).run();
    return message;
  };
  const sound = () => {
    for (const p of people) {
      const { value, max, temp } = p.system.attributes.hp;
      assert.ok(value >= 0 && value <= max && !(temp < 0), `${p.name}: ${value}/${max}, ${temp}. ${story.join("; ")}`);
      assert.ok(Number.isInteger(value), `${p.name} has ${value} Hit Points`);
    }
  };
  return { people, story, strike, sound, whole, one };
}
const undo = message => act("undo", { message: message.uuid });
/** Play one fight for each seed. The seed that fails is named. */
const fights = play => async () => {
  for (let seed = FIRST; seed < FIRST + FIGHTS; seed++)
    await play(table(seed)).catch(err => {
      err.message = `SEED=${seed} ${err.message}`;
      throw err;
    });
};
test(
  `${FIGHTS} random fights: Hit Points stay in range, and Undo gives everything back`,
  fights(async ({ people, story, strike, sound, whole }) => {
    const done = [];
    for (let n = whole(1, 6); n > 0; n--) {
      const before = picture(people);
      done.push({ message: await strike(), before });
      sound();
    }
    while (done.length) {
      const { message, before } = done.pop();
      await undo(message);
      assert.deepEqual(picture(people), before, `undoing "${story.at(-1)}" of: ${story.join("; ")}`);
      assert.ok(!(await undo(message)), "undone twice");
      story.pop();
    }
  })
);
test(
  "cards undone in any order leave no effect behind",
  fights(async ({ people, story, strike, sound, whole, one }) => {
    let cards = [];
    for (let n = whole(2, 6); n > 0; n--) cards.push(await strike());
    while (cards.length) {
      const message = one(cards);
      cards = cards.filter(m => m !== message);
      await undo(message);
      sound();
    }
    for (const p of people)
      assert.deepEqual(
        p.effects.map(e => e.name),
        [],
        `${p.name} after ${story.join("; ")}`
      );
  })
);
test(
  "attacks at the same moment lose nothing",
  fights(async ({ people, strike, sound, whole }) => {
    const before = picture(people);
    const cards = await Promise.all(Array.from({ length: whole(2, 4) }, strike));
    sound();
    for (const message of cards.reverse()) await undo(message);
    for (const [n, p] of picture(people).entries()) assert.deepEqual(p.effects, before[n].effects);
  })
);
/* Texts nobody wrote */
const PIECES =
  `If the target is a Medium or smaller creature, it has the Grappled condition (escape DC 14)|Failure:|Success:|Hit:
|Half damage.|the target|The ooze|takes|7 (2d6) Fire damage|has the Poisoned condition|until the end of its next turn|, and |.| or
|Dexterity Saving Throw: DC 15|while Poisoned, |At the start of each of its turns|a 10-foot Emanation originating from|Advantage on
|attack rolls and saving throws|Disadvantage|makes two Claw attacks|one Bite attack|moves up to half its Speed|without provoking
|Opportunity Attacks|takes the Dash|Hide action|In sunlight|(|)|[[/damage 1d6]]|&Reference[Prone]|{x}|((((|"|'|-|, , ,|0d0|9999 (99d99)
|regains 5 Hit Points|if it is Bloodied|isn't|can't|its Hit Point maximum decreases|Response:|Trigger:|adds 2 to its AC against the attack|\u2019s|\u00e9`
    .split("|")
    .map(s => s.trim());
const READERS = {
  traits: text => readTraits(text, [{ id: "a", type: "save", cost: "reaction" }], "x"),
  clauses: readClauses,
  rules: readRules,
  plan: text =>
    readPlan(text, [
      { name: "Claw", ids: ["c"] },
      { name: "Bite", ids: ["b"] }
    ]),
  actions: namedActions,
  move: travel
};
test("no text breaks the readers, and what they find is always a rule the engine accepts", () => {
  const first = process.env.SEED ? FIRST : (FIRST - 1) * 5 + 1;
  for (let seed = first; seed < first + FIGHTS * 5; seed++) {
    const { whole, one } = chance(seed),
      text = Array.from({ length: whole(1, 25) }, () => one(PIECES)).join(" ");
    for (const [name, read] of Object.entries(READERS)) {
      let found;
      assert.doesNotThrow(() => (found = read(text)), `SEED=${seed} ${name}: ${text}`);
      if (["traits", "rules"].includes(name))
        for (const rule of found)
          assert.deepEqual([...problems(rule), ...unheard(rule)], [], `SEED=${seed} ${name}: ${text}`);
    }
  }
});
test("a hostile text does not stall the readers", () => {
  const long = [
    "a ".repeat(4000),
    `The ${"very ".repeat(3000)}rat moves up to half its`,
    `If ${"it takes, ".repeat(2000)}`,
    `The rat takes the ${"Dash, ".repeat(2000)}`,
    `${"(".repeat(3000)}1d6${")".repeat(3000)}`,
    "The target has the ".repeat(1500),
    "a-foot Emanation ".repeat(1500)
  ];
  for (const [name, read] of Object.entries(READERS))
    for (const text of long) {
      // The faster of two, so that a busy computer is not taken for a slow reader.
      const time = () => {
          const start = performance.now();
          read(text);
          return performance.now() - start;
        },
        first = time(),
        ms = first < 1500 ? first : Math.min(first, time());
      assert.ok(ms < 1500, `${name} took ${Math.round(ms)} ms for "${text.slice(0, 40)}…"`);
    }
});
