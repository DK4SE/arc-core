/** What an action bar, or any other module, can ask and do: game.modules.get("arc-core").api.ui */
import { listen } from "../entrance.mjs";
import { ID, book, setting } from "../shared.mjs";
import { weaponAttacks, unarmedAttack } from "../foundry/aim.mjs";
import { movementOf, isTurnOf, cellAt, stop } from "../foundry/walk.mjs";
import { reactionReady, spentThisTurn, markUsed } from "../foundry/authority.mjs";
import { refusals } from "../foundry/legality.mjs";
import { handsAgainst } from "../foundry/hands.mjs";
import { settleCheck } from "../foundry/checks.mjs";
import { laterOf, priceOf } from "../foundry/facts.mjs";
import { saysWhom } from "../foundry/traits.mjs";
import { ammunitionOf } from "../foundry/ammunition.mjs";
import { actionsLeft } from "../foundry/economy.mjs";
import { basicAction, takeDash } from "../foundry/basic-actions.mjs";
import { hide, search } from "../foundry/stunts.mjs";
import { climb, climbsOf, jump } from "../foundry/climbs.mjs";
import { session, acting, client, once } from "./session.mjs";
import { aimAndUse, cancelAim, pick, pickTargets } from "./aiming.mjs";
import { attack, close, moveTo } from "./moves.mjs";
import { dismiss } from "./pointer.mjs";
import { actOn, watchPlace } from "./deeds.mjs";
import { showWatch } from "./watch.mjs";
import { lightsOf, toggleLight } from "../foundry/environment.mjs";
import { CONTRACT_VERSION, interfaces, register } from "./interfaces.mjs";

/** What an action bar needs to draw itself. */
export function state(token = acting()) {
  const { aim, busy } = session,
    actor = token?.actor,
    spent = actor ? spentThisTurn(actor) : [],
    left = actor ? actionsLeft(actor) : null;
  return {
    enabled: !!setting("enabled"),
    token,
    busy: !!busy,
    aiming: aim ? { activity: aim.activity, count: aim.count, picks: [...aim.picks] } : null,
    movement: token ? movementOf(token) : null,
    turn: token ? isTurnOf(token) : false,
    // With attacks left, the action still has something to give.
    action: left ? left.action || left.attacks > 0 : null,
    /** Attacks left in the Attack action it has taken, and how many one such action has. */
    attacks: left ? { left: left.attacks, of: left.of } : null,
    bonus: actor ? !spent.includes("bonus") : null,
    reaction: actor ? reactionReady(actor) : null
  };
}
/** Bars listen to "arc-core.state"; inside the module, "changed" says that it is worth telling them. */
listen(`${ID}.changed`, () => Hooks.callAll(`${ID}.state`, state()));

export const uiApi = {
  /** An interface says that it is there: register({ id, title, contract, open }). ARC needs none. */
  contract: CONTRACT_VERSION,
  register,
  get interfaces() {
    return interfaces();
  },
  state,
  /** `usage` is dnd5e's: { spell: { slot: "spell3" }, arc: { quick: true } } casts at level 3 without its window. */
  use: (activity, mode, usage = {}) => aimAndUse(activity, usage, mode),
  /** While a use waits for its target, choose this token, from a portrait for example. False when nothing waits. */
  pick(token, { shiftKey = false } = {}) {
    if (!session.aim || !token) return false;
    pick(token, { shiftKey });
    return true;
  },
  cancel: cancelAim,
  attacks: actor => weaponAttacks(actor),
  attack: (token, target, activity) => once(() => attack(token, target, activity)),
  move: (token, position) => once(() => moveTo(token, cellAt(position))),
  jump: (token, position) => once(() => jump(token, cellAt(position))),
  /** What there is to climb here: { up, down, hold }, 0 when there is nothing. And climbing it, down with less than 0. */
  climbs: (token = acting()) => (token ? climbsOf(token) : { up: 0, down: 0, hold: null }),
  climb: (token, distance) => once(() => climb(token, distance)),
  /** Do this person's melee attacks knock out instead of killing? With an argument, from now on. */
  knockOut: on => (on === undefined ? !!client("knockOut") : game.settings.set(ID, "knockOut", !!on)),
  /** Walk up to a creature until the activity reaches it. False when it could not. */
  approach: (token, target, activity) => once(() => close(token, target, activity)),
  /** Stop a token that is walking. */
  stop: (token = session.busy) => token?.stopMovement && stop(token),
  /** Let the user choose on the map: tokens, or null when cancelled. */
  chooseTargets: (activity, count = 1) => pickTargets(activity, { count }),
  /** Why the rules would not allow this use now. Empty when nothing is wrong. */
  issues: activity => refusals(activity),
  /** Only what its hands do not allow, in a fight or not: a sentence, or null. */
  hands: activity => (setting("legality") ? handsAgainst(activity) : null),
  /**
   * A check that failed: Bardic Inspiration, Tactical Mind and the like are offered. The total it ends with.
   * settleCheck(actor, { skill, ability, dc, total })
   */
  settleCheck: (actor, check) => settleCheck(actor, check),
  /** What a creature has spent this turn, and a way to spend it: "action", "bonus" or "reaction". */
  spent: actor => spentThisTurn(actor),
  spend: (actor, what) => (["action", "bonus", "reaction"].includes(what) ? markUsed(actor, what) : null),
  /** Actions without an item: action("dodge"), action("grapple", token, targetToken). The list is in `actions`. */
  action: (id, token = acting(), other = null) => basicAction(id, token, other),
  /** The same, and the user chooses on the map whom it is done to: actOn("help"), actOn("grapple"). */
  actOn: (id, token = acting()) => actOn(id, token),
  /** Ready an attack, one of attacks(actor), for whoever comes to a place. The user chooses it on the map. */
  readyAt: (way, token = acting()) => (token ? watchPlace(token, way) : false),
  /** The attack of its Unarmed Strike, or null when the sheet has none. */
  unarmed: actor => unarmedAttack(actor),
  /** Arrows and bolts of an attack: { list: [{ item, quantity }], chosen, none, out }. Null when it takes none. */
  ammunition: activity => ammunitionOf(activity),
  /** "action", "bonus", "reaction"…: what it costs by the rules, where dnd5e says something else. */
  priceOf: activity => priceOf(activity),
  /** A later part of a spell that is there already: { level, begins }, and it takes no slot. Null when it is being cast. */
  goesOn: activity => laterOf(activity),
  saysWhom: activity => saysWhom(activity),
  /**
   * Torches and lamps on its sheet: [{ item, lit, left, until, why }]. `left`: how many, null for a lamp; `until`: the
   * world time at which it burns out; `why`: no hand for it. And lighting one, or putting it out.
   */
  lights: (token = acting()) => (token ? lightsOf(token) : []),
  light: (token, item) => once(() => toggleLight(token, item)),
  /** Shows where the enemies can look while the token hides, or always. Without a token it goes away. */
  watch: (token, options) => showWatch(token, options),
  get actions() {
    return book.actions;
  },
  dodge: (token = acting()) => basicAction("dodge", token),
  disengage: (token = acting()) => basicAction("disengage", token),
  dash: (token = acting()) => takeDash(token),
  hide: (token = acting()) => hide(token),
  search: (token = acting()) => search(token)
};

/** The whole module was turned on or off: put everything away and say so. */
export function switched(on) {
  dismiss();
  Hooks.callAll(`${ID}.state`, state());
  if (!game.user.isGM) return;
  ui.notifications.info(on ? "ARC is on." : "ARC is off: dnd5e works as usual, with its own buttons.");
}
