/** The Director with (simulated) Foundry around it: the turn is held, carried out, and passed. */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as fake from "./fake-foundry.mjs";
const { creature, newScene, player, usersAre, sleep } = fake;
const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { conduct, registerDirector } = await import("../scripts/foundry/director.mjs");
const { act } = await import("../scripts/foundry/authority.mjs");
registerAll(book);
Object.assign(fake.SETTINGS, { enabled: true, economy: true, markDead: true, promptSeconds: 5, deathSaves: true });

/** Foundry's Combat, as far as a change of turn goes. */
class Combat {
  id = "c";
  round = 0;
  turn = null;
  flags = {};
  log = [];
  constructor(...fighters) {
    this.turns = fighters.map(([actor, initiative], i) => ({
      id: `f${i}`,
      name: actor.name,
      actor,
      initiative,
      token: { disposition: actor.type === "npc" ? -1 : 1 },
      hasPlayerOwner: actor.type === "character",
      isDefeated: false
    }));
    this.combatants = Object.assign([...this.turns], { get: id => this.turns.find(c => c.id === id), size: 1 });
    this.previous = { round: 0, turn: null, combatantId: null };
  }
  get started() {
    return this.round > 0;
  }
  get combatant() {
    return this.turns[this.turn] ?? null;
  }
  async update(changed, options = {}) {
    if (Hooks.call("preUpdateCombat", this, changed, options, "gm") === false) return;
    if (changed.flags) this.flags = { ...this.flags, ...changed.flags };
    if (!("round" in changed) && !("turn" in changed)) return;
    this.previous = { round: this.round, turn: this.turn, combatantId: this.combatant?.id ?? null };
    Object.assign(this, changed);
    this.log.push(`turn of ${this.combatant.name}`);
    Hooks.callAll("combatTurnChange", this, this.previous, {
      round: this.round,
      turn: this.turn,
      combatantId: this.combatant.id
    });
  }
  async updateEmbeddedDocuments(type, changes) {
    for (const { _id, initiative } of changes) this.combatants.get(_id).initiative = initiative;
    this.turns.sort((a, b) => b.initiative - a.initiative);
  }
  async rollInitiative(ids) {
    for (const id of ids) this.combatants.get(id).initiative = 10;
    this.log.push(`rolled for ${ids.join("+")}`);
  }
  async endCombat() {
    this.log.push("end?");
  }
  next = () => {
    const last = this.turn === this.turns.length - 1;
    return this.update(
      this.started ? { round: this.round + (last ? 1 : 0), turn: last ? 0 : this.turn + 1 } : { round: 1, turn: 0 },
      { direction: 1, worldTime: { delta: 6 } }
    );
  };
}

let me, gm, hero, foe, scene, combat;
registerDirectorOnce();
function registerDirectorOnce() {
  usersAre();
  game.combats = [];
  registerDirector();
}
beforeEach(() => {
  me = player("me");
  gm = Object.assign(player("GM"), { id: "gm", isGM: true, isSelf: true, targets: new Set() });
  usersAre(me, gm);
  game.messages = { contents: [] };
  game.user = gm;
  Object.defineProperty(game.users, "activeGM", { value: gm, configurable: true, writable: true });
  scene = newScene();
  canvas.scene = Object.assign(canvas.scene, scene, { tokens: scene.tokens });
  hero = creature("Hero", { x: 0, owner: me, scene, hp: 20 });
  foe = creature("Foe", { x: 100, side: -1, type: "npc", scene, hp: 20 });
  fight([hero, 15], [foe, 12]);
  Object.assign(fake.SETTINGS, { askSurprise: false, askTies: false, legendaryOffers: false, offerEnd: false });
  globalThis.CONST.TOKEN_DISPOSITIONS = { HOSTILE: -1 };
  globalThis.ActiveEffect.registry = { refresh() {} };
});
function fight(...fighters) {
  Hooks.callAll("deleteCombat", { id: "c" });
  combat = game.combat = new Combat(...fighters);
  game.combats = Object.assign([combat], { get: () => combat, has: () => true });
  Hooks.callAll = watch(Hooks.callAll);
}
/** What the Director says it does goes into the same list as the turns. */
const real = Hooks.callAll;
const watch =
  () =>
  (name, ...args) => {
    if (name === "arc-core.fight") combat.log.push(args[0].part);
    return real(name, ...args);
  };

test("a turn: held, ended, passed, and only then the next one begins", async () => {
  await combat.next();
  assert.equal(combat.round, 0, "held");
  await sleep(40);
  combat.log.length = 0;
  await combat.next();
  await sleep(40);
  assert.deepEqual(
    combat.log.filter(l => l !== "turns" && l !== "last action"),
    [
      "end of turn",
      "Legendary Actions",
      "over?",
      "pass",
      "turn of Foe",
      "end of the turn before",
      "start of turn"
    ].filter(l => l !== "end of the turn before")
  );
});
test("the effect that ends with a turn is still there when the turn's end is carried out", async () => {
  await combat.next();
  await sleep(40);
  let during = null;
  const { executor } = await import("../scripts/shared.mjs"),
    off = executor.on("moment", ({ when }) => void (when === "turnEnd" && (during = combat.combatant.name)));
  await combat.next();
  await sleep(40);
  off?.();
  assert.equal(during, "Hero", "it is still the turn of the one whose turn ends");
});
test("the Reaction is back at the start of the creature's own turn", async () => {
  await combat.next();
  await sleep(40);
  foe.flags["arc-core"] = { spent: { reaction: "c:1:0" } };
  await combat.next();
  await sleep(40);
  assert.equal(foe.flags["arc-core"].spent.reaction, null);
});
test("a player passes their own turn, not somebody else's, and not twice", async () => {
  await combat.next();
  await sleep(40);
  const to = { changed: { round: 1, turn: 1 }, options: {} },
    from = { round: 1, who: "f0" };
  assert.equal(await conduct({ combat: "c", from, to }, { user: { isGM: false } }), false, "a stranger");
  hero.testUserPermission = user => user === me;
  assert.equal(await conduct({ combat: "c", from, to }, { user: me }), true);
  assert.equal(await conduct({ combat: "c", from, to }, { user: me }), false, "already on its way");
  await sleep(40);
  assert.equal(combat.turn, 1);
  assert.equal(await conduct({ combat: "c", from, to }, { user: me }), false, "from a screen that was behind");
});
test("the surprised ones are asked for, and roll Initiative that way", async () => {
  fight([hero, null], [foe, null]);
  fake.SETTINGS.askSurprise = true;
  const { showPrompt } = await import("../scripts/foundry/prompts.mjs");
  assert.ok(showPrompt);
  // The GM is asked on this very screen. Here somebody else stands in for the window.
  gm.isSelf = false;
  gm.query = async (query, { sections }) => [sections[0].options[1].id];
  Object.defineProperty(game.users, "activeGM", { value: { ...gm, isSelf: true, query: gm.query } });
  foundry.applications.api.DialogV2.wait = async () => ["0:f1"];
  let seen = null;
  combat.rollInitiative = async function (ids) {
    seen = [ids, foe.statuses.has("surprised"), hero.statuses.has("surprised")];
    for (const id of ids) this.combatants.get(id).initiative = 10;
  };
  await combat.next();
  await sleep(60);
  delete foundry.applications.api.DialogV2.wait;
  assert.deepEqual(seen, [["f0", "f1"], true, false]);
  assert.equal(foe.statuses.has("surprised"), false, "it is over once Initiative is rolled");
  assert.equal(combat.round, 1);
});
test("all enemies are down: the end is offered once", async () => {
  fake.SETTINGS.offerEnd = true;
  await combat.next();
  await sleep(40);
  await act("status", { actor: foe.uuid, status: "dead", active: true });
  await combat.next();
  await sleep(40);
  await combat.next();
  await sleep(40);
  assert.equal(combat.log.filter(l => l === "end?").length, 1);
  assert.equal(combat.round, 2, "not wanted: the fight goes on");
});
test("ARC is off, or no GM is there: Foundry passes the turn alone", async () => {
  fake.SETTINGS.enabled = false;
  await combat.next();
  assert.equal(combat.round, 1);
  fake.SETTINGS.enabled = true;
  Object.defineProperty(game.users, "activeGM", { value: null });
  await combat.next();
  assert.equal(combat.turn, 1);
});
test("going back holds nothing and repeats nothing", async () => {
  await combat.next();
  await sleep(40);
  await combat.next();
  await sleep(40);
  await combat.update({ round: 1, turn: 0 }, { direction: -1 });
  assert.equal(combat.turn, 0);
  combat.log.length = 0;
  await combat.next();
  await sleep(40);
  assert.ok(!combat.log.includes("end of turn"));
  assert.ok(!combat.log.includes("start of turn"));
  assert.equal(combat.turn, 1);
});
