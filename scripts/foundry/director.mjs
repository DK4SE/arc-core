/**
 * Conducts the fight: every change of turn goes through here before it happens.
 *
 * Foundry changes the turn first and tells afterwards. Here the change is held on the screen of whoever asked for it,
 * the GM's screen carries out what comes before (engine/fight.mjs says what, and in which order), and then lets it pass.
 * Where a fight stands is saved on the combat, so a reload goes on from there.
 */
import { listen } from "../entrance.mjs";
import { ID, setting, trace } from "../shared.mjs";
import { Conductor, isState, newState } from "../engine/conductor.mjs";
import { FIGHT, newFight, startOf } from "../engine/fight.mjs";
import { failed } from "../diagnostics.mjs";
import { docOf } from "./facts.mjs";
import { tableOf } from "./fight-table.mjs";
import { askPeople } from "./fight-questions.mjs";

const FLAG = "fight";
const inCharge = () => !!game.users.activeGM?.isSelf && setting("enabled");

/** One fight, on the screen of the GM in charge. Requests are carried out one after another. */
class Director {
  #line = Promise.resolve();
  #questions = null;
  #saved = "";
  #job = null;

  /** `at`: the turn that is going on, { round, who }. */
  constructor(combat, at) {
    this.combat = combat;
    const { state, cards } = savedOn(combat),
      known = isState(state);
    /** The card of each part that has one: when it was undone, the part may be carried out again. */
    this.cards = { ...cards };
    this.conductor = new Conductor({
      scenes: FIGHT,
      state: known ? state : newState(newFight()),
      tools: { table: tableOf(combat, { cards: this.cards, pass: to => letPass(combat, to) }) },
      save: state => this.#save(state),
      tell: ({ part, about }) => {
        trace("fight", { part, who: about.who ? combat.combatants.get(about.who)?.name : undefined });
        Hooks.callAll(`${ID}.fight`, { combat, part, who: about.who ?? null });
      }
    });
    // ARC came into a fight that was already going on.
    if (!known && at.round > 0) this.conductor.state.done.push(startOf(at));
  }

  /** Go on from where the last screen stopped. */
  resume = () => this.#queue(() => this.conductor.resume());

  /** @param {object} request  { type: "begin" | "pass" | "arrived" | "used", … } */
  submit(request) {
    return this.#queue(async () => {
      const { conductor } = this;
      this.#forgetUndone();
      // Another turn came without us: what was under way belongs to a turn that is over.
      if (request.type === "arrived" && conductor.state.pile.length > 1) conductor.leave();
      if (!conductor.waiting) await conductor.run();
      if (conductor.request(request)) await conductor.run();
    });
  }
  /** Somebody is tired of waiting: leave everything as it is, and let the turn pass. */
  async force(to) {
    this.#questions?.close();
    this.#questions = this.#job = null;
    this.conductor.leave();
    this.#line = Promise.resolve();
    await letPass(this.combat, to);
  }
  /** Is something being carried out, or asked, right now? */
  get busy() {
    return !!this.#job;
  }
  /** Does it wait for a Legendary Action to be used? Passing the turn again goes on without it. */
  get listens() {
    return !!this.conductor.waiting?.listen && this.conductor.state.pile.length > 1;
  }

  #queue(job) {
    const mine = this.#line.then(async () => {
      const me = (this.#job = {});
      try {
        await job();
        while (this.#job === me && this.conductor.waiting?.questions) await this.#answers();
      } finally {
        if (this.#job === me) this.#job = null;
      }
    });
    this.#line = mine.catch(err => failed("while conducting the fight", err));
    return this.#line;
  }
  async #answers() {
    const { questions } = this.conductor.waiting,
      asked = (this.#questions = askPeople(this.combat, questions)),
      choices = await asked.choices;
    // The turn was passed without waiting for them.
    if (this.#questions !== asked) return;
    this.#questions = null;
    questions.forEach(({ id, otherwise }, i) => {
      if (!this.conductor.answer(id, choices[i])) this.conductor.answer(id, otherwise);
    });
    await this.conductor.run();
  }
  /** The database hears of it when something is about to change, and when people are asked. */
  async #save(state) {
    if (!state.changing && !state.waiting) return;
    const text = JSON.stringify({ state, cards: this.cards });
    if (text === this.#saved || !game.combats.has(this.combat.id)) return;
    this.#saved = text;
    await this.combat.update({ flags: { [ID]: { [FLAG]: text } } }, { render: false, turnEvents: false });
  }
  #forgetUndone() {
    const { state } = this.conductor;
    for (const [name, uuid] of Object.entries(this.cards))
      if (docOf(uuid)?.flags?.[ID]?.result?.undone) {
        state.done = state.done.filter(n => n !== name);
        delete this.cards[name];
      } else if (!state.done.includes(name) && !state.changing) delete this.cards[name];
  }
}

/** Saved as text: what is gone from it is gone, and not mixed with what was there before. */
function savedOn(combat) {
  try {
    return JSON.parse(combat.flags?.[ID]?.[FLAG] ?? "{}");
  } catch {
    return {};
  }
}

const directors = new Map();
function directorOf(combat, at = place(combat)) {
  if (!directors.has(combat.id)) directors.set(combat.id, new Director(combat, at));
  return directors.get(combat.id);
}

/* Whose turn it is, and passing it */

/** Where a combat stands: { round, who }, `who` being a combatant. */
const place = ({ round, combatant }) => ({ round, who: combatant?.id ?? null });
/** `next`: the combatant whose turn it will be. Its place may have changed while the turn before it ended. */
function letPass(combat, { changed, options, next }) {
  const at = combat.turns.findIndex(c => c.id === next),
    turn = at < 0 ? {} : { turn: at };
  return combat.update({ ...changed, ...turn }, { ...options, [ID]: { passes: true } });
}

/** Is this update the turn going forwards? Going back is up to the GM, and repeats nothing. */
function goesForward({ round, turn }, changed) {
  if (!("round" in changed) && !("turn" in changed)) return false;
  const next = { round: changed.round ?? round, turn: changed.turn ?? turn ?? 0 };
  return next.round > round || (next.round === round && next.turn > (turn ?? -1));
}
/** Hold the change, and ask the GM's screen to conduct it. Without a GM Foundry does it alone. */
function hold(combat, changed, options) {
  const gm = game.users.activeGM;
  if (!setting("enabled") || !gm || options?.[ID]?.passes || options?.turnEvents === false) return;
  if (!combat.combatants.size || !goesForward(combat, changed)) return;
  const { direction, worldTime } = options ?? {},
    to = {
      changed: { round: changed.round ?? combat.round, ...("turn" in changed ? { turn: changed.turn } : {}) },
      next: combat.turns[changed.turn]?.id ?? null,
      options: { ...(direction ? { direction } : {}), ...(worldTime ? { worldTime: { ...worldTime } } : {}) }
    };
  const request = { combat: combat.id, from: place(combat), to };
  const asked = gm.isSelf ? conduct(request, { user: game.user }) : gm.query(`${ID}.turn`, request, { timeout: 15000 });
  asked
    .then(taken => {
      if (!taken && !game.user.isGM) ui.notifications.info("This turn is still being carried out.");
    })
    .catch(err =>
      failed("while passing the turn", err, "ARC: the GM's screen did not answer. The turn has not passed.")
    );
  return false;
}
/** Runs at the GM. `user` comes from Foundry, not from the message. Answers at once, before anything is carried out. */
export async function conduct({ combat: id, from, to } = {}, { user = null } = {}) {
  const combat = game.combats.get(id);
  if (!inCharge() || !combat || !mayPass(user, combat)) return false;
  // Pressed twice, or from a screen that was behind.
  const now = place(combat);
  if (from.round !== now.round || from.who !== now.who) return false;
  const director = directorOf(combat);
  if (director.busy) {
    if (user.isGM) await insist(director, to);
    return false;
  }
  director.submit({ type: combat.started ? "pass" : "begin", ...now, to });
  return true;
}
const mayPass = (user, { combatant }) => !!user && (user.isGM || !!combatant?.actor?.testUserPermission(user, "OWNER"));
async function insist(director, to) {
  const sure = await foundry.applications.api.DialogV2.confirm({
    window: { title: "The turn is not over yet" },
    classes: ["arc-core"],
    rejectClose: false,
    content: "<p>ARC is still carrying out this turn, or waits for an answer. Pass the turn anyway?</p>"
  });
  if (sure && director.busy) await director.force(to);
}

export function registerDirector() {
  listen("preUpdateCombat", hold);
  listen("combatTurnChange", (combat, prior, current) => {
    if (!inCharge() || !combat.started) return;
    if (current.round < prior.round || (current.round === prior.round && current.turn < prior.turn)) return;
    if (!current.combatantId) return;
    const before = { round: prior.round, who: prior.combatantId },
      late = before.round > 0 && before.who ? before : null;
    directorOf(combat, before).submit({ type: "arrived", round: current.round, who: current.combatantId, prior: late });
  });
  listen("updateActor", (actor, changed) => {
    if (!inCharge() || changed.system?.resources?.legact === undefined) return;
    for (const director of directors.values()) if (director.listens) director.submit({ type: "used" });
  });
  listen("deleteCombat", combat => directors.delete(combat.id));
  const takeOver = () => {
    // Another GM's screen conducts now, and saves what this one would not know of.
    if (!inCharge()) return directors.clear();
    for (const combat of game.combats)
      if (!directors.has(combat.id) && combat.flags?.[ID]?.[FLAG]) directorOf(combat).resume();
  };
  listen("userConnected", takeOver);
  takeOver();
}
