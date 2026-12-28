/** What the flow of a fight (engine/fight.mjs) asks of the table, done with Foundry and dnd5e. */
import { CANNOT_ACT } from "../engine/conditions.mjs";
import { endOf, startOf } from "../engine/fight.mjs";
import { setting } from "../shared.mjs";
import { act } from "./authority.mjs";
import { burnOut } from "./environment.mjs";
import { docOf, tokenOf } from "./facts.mjs";
import { piece } from "./happen.mjs";
import { refusals } from "./legality.mjs";
import { Log } from "./log.mjs";
import { inTurn, initiative, isOccupied, refreshReaction, stillActing, turnMoment } from "./turns.mjs";

const actorIn = (combat, who) => combat.combatants.get(who)?.actor ?? null;

/**
 * Everything a fight needs from the table, by name.
 * @param {object} means  `cards`: gets the card of each turn's beginning and end. `pass`: lets a change of turn happen
 */
export const tableOf = (combat, means) => ({
  ...openingOf(combat, means),
  ...turnsOf(combat, means),
  ...legendaryOf(combat),
  over: overOf(combat)
});

/* Before the first turn */

const playedBySomeone = ({ actor }) =>
  game.users.some(u => u.active && !u.isGM && actor?.testUserPermission(u, "OWNER"));
const setSurprised = (actor, active) => act("status", { actor: actor.uuid, status: "surprised", active });

const openingOf = (combat, { pass }) => ({
  withoutInitiative: () => combat.combatants.filter(c => c.actor && c.initiative === null),
  asksForSurprise: () => setting("askSurprise"),
  async surprise(ids) {
    for (const who of ids) await setSurprised(actorIn(combat, who), true);
  },
  /** Players who say when they roll, if the table wants that. */
  rollers: () =>
    setting("playerSaves") === "ask"
      ? combat.combatants.filter(c => c.actor && c.initiative === null && playedBySomeone(c))
      : [],
  /** dnd5e gives a surprised creature its Disadvantage. After that the surprise is over. */
  async rollInitiative(ids) {
    await combat.rollInitiative(ids, { updateTurn: false });
    for (const { actor } of combat.combatants) if (actor?.statuses?.has("surprised")) await setSurprised(actor, false);
  },
  /** Equal totals with a character among them. Their own monsters the GM can drag at any time. */
  ties() {
    if (!setting("askTies")) return [];
    const rolled = combat.turns.filter(c => c.initiative !== null);
    return [...Map.groupBy(rolled, c => c.initiative)]
      .filter(([, tied]) => tied.length > 1 && tied.some(c => c.hasPlayerOwner))
      .map(([total, tied]) => ({
        key: String(total),
        total,
        players: tied.every(c => c.hasPlayerOwner),
        ids: tied.map(c => c.id),
        names: tied.map(c => c.name)
      }));
  },
  /** The others go a thousandth down: nobody else is that close. */
  goesFirst(first, ids) {
    const others = ids.filter(id => id !== first),
      lower = id => ({ _id: id, initiative: combat.combatants.get(id).initiative - 0.001 });
    return combat.updateEmbeddedDocuments("Combatant", others.map(lower), { turnEvents: false });
  },
  async begin(to) {
    await pass(to);
    await ActiveEffect.registry?.refresh?.("combatStart", { combat });
  },
  async rolled() {
    for (const { actor } of combat.combatants)
      if (actor) await inTurn(() => piece(new Log(), "Initiative", () => initiative(actor)));
  }
});

/* Turns */

/** How long the last action of a turn may still take, in milliseconds. */
const PATIENCE = 20000;
const pause = ms => new Promise(done => setTimeout(done, ms));

const turnsOf = (combat, { cards, pass }) => {
  const moment = (who, when, name) =>
    inTurn(async () => {
      const actor = actorIn(combat, who);
      if (!actor) return;
      const { card } = await turnMoment(actor, when);
      if (card?.uuid) cards[name] = card.uuid;
    });
  return {
    async start(turn) {
      await inTurn(async () => {
        await refreshReaction(actorIn(combat, turn.who));
        await piece(new Log(), "Fires", () => burnOut(combat));
      });
      await moment(turn.who, "turnStart", startOf(turn));
    },
    end: turn => moment(turn.who, "turnEnd", endOf(turn)),
    /**
     * Its last attack comes before the end of its turn, also when the turn was passed too soon.
     * `whole`: all that its action brings is waited for, however long its player thinks about the targets.
     */
    async finish(who, { whole = false } = {}) {
      const actor = actorIn(combat, who),
        end = Date.now() + PATIENCE;
      while (actor && ((stillActing(actor) && Date.now() < end) || (whole && isOccupied(actor)))) await pause(250);
    },
    pass
  };
};

/* Legendary Actions */

const costOf = activity => activity.activation.value ?? 1;
const usesLeft = actor => actor.system.resources?.legact?.value ?? 0;

/** What it could take now: { id, label, img, hint }. */
function legendaryActions(actor) {
  const left = usesLeft(actor);
  const able = actor.system.attributes?.hp?.value !== 0 && !CANNOT_ACT.some(s => actor.statuses?.has(s));
  if (actor.type !== "npc" || !(left > 0) || !able) return [];
  const offers = (item, activity) => ({
    id: activity.uuid,
    label: item.name,
    img: item.img,
    hint: costOf(activity) > 1 ? `costs ${costOf(activity)}` : ""
  });
  // A spell that such an action casts lies on the sheet as well: it would be offered twice.
  const own = [...actor.items].filter(item => !item.flags?.dnd5e?.cachedFor);
  return own.flatMap(item =>
    [...(item.system.activities ?? [])]
      .filter(a => a.activation?.type === "legendary" && costOf(a) <= left && !refusals(a).length)
      .map(a => offers(item, a))
  );
}
const legendaryOf = combat => ({
  legendary(who) {
    if (!setting("legendaryOffers")) return [];
    return combat.combatants
      .filter(c => c.actor && c.id !== who && !c.isDefeated)
      .map(c => ({ who: c.id, left: usesLeft(c.actor), options: legendaryActions(c.actor) }))
      .filter(({ options }) => options.length);
  },
  /** It is used like any other action. True: its targets are still being chosen, and what it costs will tell. */
  async takeLegendary(who, uuid) {
    const activity = docOf(uuid),
      { name, actor } = combat.combatants.get(who) ?? {};
    if (!activity || !actor) return false;
    tokenOf(actor)?.object?.control?.({ releaseOthers: true });
    ui.notifications.info(`${name} acts now. The turn passes when it is done, or press Next turn to go on without it.`);
    const before = usesLeft(actor);
    await activity.use();
    return usesLeft(actor) === before;
  }
});

/* The end */

const isDown = ({ isDefeated, actor }) => isDefeated || ["dead", "unconscious"].some(s => actor?.statuses?.has(s));

/** With every enemy down, Foundry's own question whether to end the combat. The answer is true when it has ended. */
function overOf(combat) {
  /** After a "no" it is not asked again until somebody else falls or stands up. */
  let kept = "";
  return async () => {
    if (!setting("offerEnd")) return false;
    const enemies = combat.combatants.filter(c => c.token?.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE),
      down = enemies.filter(isDown).map(c => c.id);
    if (!enemies.length || down.length < enemies.length || down.join() === kept) return false;
    kept = down.join();
    await combat.endCombat();
    return !game.combats.has(combat.id);
  };
}
