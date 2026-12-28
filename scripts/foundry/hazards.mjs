/** Dangers without an attacker: falling, and dying. (Fire is a rule like any other: content/basics.mjs.) */
import { ID, setting } from "../shared.mjs";
import { act } from "./authority.mjs";
import { actorOf, docOf, evaluate, itemNamed, tokenOf } from "./facts.mjs";
import { standing } from "./auras.mjs";
import { alliesOf, guards } from "./candidates.mjs";
import { gatherTogether } from "./choices.mjs";
import { formulaFor, totalFor } from "./formulas.mjs";
import { dealDamage, diesAtZero } from "./perform.mjs";
import { setStatus } from "./effects.mjs";
import { wake } from "./healing.mjs";
import { show } from "./dice.mjs";
import { inFight } from "./walk.mjs";
import { ethereal } from "./planes.mjs";
import { nameOf } from "./log.mjs";
import { happen } from "./happen.mjs";
import { inFeet } from "./units.mjs";

/* Falling. dnd5e notices who has nothing to stand on; here it lands, and whoever can help is asked. */

/** In a fight nobody hangs in the air. Outside one the GM decides, with dnd5e's own button on the token. */
export async function plummet(actor) {
  const token = docOf(actor.getFlag?.("dnd5e", "lastMovedToken")) ?? tokenOf(actor);
  if (!token?.plummet || !inFight(token) || !actor.statuses?.has("falling") || ethereal(actor)) return;
  if (standing(actor, {}, "aloft").some(c => c.rule.do.forbid)) return;
  await token.plummet();
}

export async function land(token, distance) {
  const { actor } = token,
    feet = Math.round(inFeet(distance));
  if (!actor || feet < 10) return;
  await happen("fall", { actor, token, title: "Fall" }, log =>
    log.step("fall", { token, actor, feet }, data => crash(actor, data.feet, log))
  );
}
async function crash(actor, feet, log) {
  const dice = Math.min(20, Math.floor(feet / 10));
  if (dice < 1) return;
  const help = await softened(actor, log);
  if (help.safe)
    log.note(`${nameOf(actor)} falls ${feet} ft and lands unharmed`, "feather", { mark: [actor, "Lands well", true] });
  else {
    const roll = await evaluate(`${dice}d6`, {});
    await show(roll);
    const left = Math.max(0, roll.total - help.less),
      about = { label: `Falls ${feet} ft`, properties: ["falling"] };
    const done = left ? await dealDamage(actor, String(left), "bludgeoning", log, about) : null;
    if (done && (done.value || done.temp)) await setStatus(actor, "prone", log);
    else
      log.note(`${nameOf(actor)} falls ${feet} ft and takes no damage`, "feather", {
        mark: [actor, "No damage", true]
      });
  }
}
/** Feather Fall and Slow Fall, from the one who falls and from its allies. */
async function softened(actor, log) {
  const help = { safe: false, less: 0 },
    roll = { types: ["bludgeoning"] };
  const events = [
    { when: "falling", args: () => ({ self: actor, roll }) },
    ...alliesOf(actor).map(self => ({
      when: "allyFalling",
      args: () => ({ self, other: actor, roll }),
      allow: c => guards(self, actor, c)
    }))
  ];
  const { turns, close } = gatherTogether(events, log);
  try {
    for (const turn of turns)
      for (const c of await turn()) {
        const { autoSucceed, reduceDamage, consume } = c.rule.do;
        help.safe ||= !!autoSucceed;
        if (reduceDamage) help.less += Math.max(0, await totalFor(c, reduceDamage));
        if (consume && c.effect) log.did(await act("removeEffect", { uuid: c.effect.uuid }));
        log.note(`${nameOf(c.actor)}: ${c.name}`, "feather");
        if (help.safe) return help;
      }
  } finally {
    close();
  }
  return help;
}

/* Dying */

const has = (actor, ...statuses) => statuses.some(s => actor.statuses?.has(s));
const tracksDeath = actor => setting("deathSaves") && actor.type === "character" && !!actor.system.attributes?.death;
const isDying = actor => tracksDeath(actor) && actor.system.attributes.hp?.value === 0 && !has(actor, "dead", "stable");

/** The death saving throw at the start of a turn. */
export async function dying(actor, log) {
  if (!isDying(actor)) return;
  const { success = 0, failure = 0 } = actor.system.attributes.death;
  if (failure >= 3) return;
  const rules = standing(actor, { roll: { ability: "death", statuses: [] } }, "save"),
    does = key => rules.some(c => c.rule.do[key]);
  const best = Math.min(20, ...rules.map(c => c.rule.do.criticalFrom ?? 20));
  const about = {
    kind: "death",
    target: actor,
    advantage: does("advantage"),
    disadvantage: does("disadvantage"),
    bonus: rules.filter(c => c.rule.do.bonus).map(c => formulaFor(c, c.rule.do.bonus))
  };
  const least = Math.max(0, ...rules.map(c => c.rule.do.minD20 ?? 0));
  const result = await log.step("roll", about, ({ advantage, disadvantage, bonus }) =>
    requestDeathSave(actor, {
      actor: actor.uuid,
      best,
      least,
      advantage: !!advantage,
      disadvantage: !!disadvantage,
      bonus
    })
  );
  if (!result) return;
  for (const c of rules) if (c.rule.do.consume && c.effect) await act("removeEffect", { uuid: c.effect.uuid });

  // dnd5e keeps the count. What it means for the creature is said here.
  log.did({ op: "death", actor: actor.uuid, was: { success, failure } });
  const { total, natural } = result,
    superb = natural >= best,
    ok = superb || total >= 10,
    lost = failure + (ok ? 0 : natural === 1 ? 2 : 1);
  log.note(`${nameOf(actor)}: death saving throw ${total}, ${ok ? "success" : "failure"}`, ok ? "check" : "skull", {
    mark: [actor, "Death save", ok, total, "save"]
  });
  if (superb) {
    log.did({ op: "hp", actor: actor.uuid, value: 1, temp: 0 });
    log.note(`${nameOf(actor)} is back with 1 HP`, "heart-pulse");
    await wake(actor, { value: 1, now: 1 }, log);
  } else if (ok && success + 1 >= 3) await setStatus(actor, "stable", log);
  else if (lost >= 3) await dies(actor, log);
}
/**
 * Hit Points that somebody typed on the sheet, or that a rest or dnd5e's own buttons changed: whoever is no longer at 0
 * wakes up, a character at 0 falls Unconscious, and a monster dies. `was`: what it had before.
 */
export async function hpEdited(actor, was) {
  const { value, max } = actor.system.attributes?.hp ?? {},
    set = (status, active) =>
      act("status", { actor: actor.uuid, status, active, ...(active ? { overlay: true } : {}) });
  if (was <= 0 && value > 0) {
    // A monster given Hit Points again was never meant to be dead. A character comes back through a spell.
    const gone = ["unconscious", "stable", ...(actor.type === "npc" ? ["dead"] : [])];
    for (const status of gone) if (actor.statuses?.has(status)) await set(status, false);
  } else if (was > 0 && value === 0 && max > 0 && ["character", "npc"].includes(actor.type) && setting("markDead")) {
    if (["unconscious", "dead"].some(s => actor.statuses?.has(s))) return;
    await set(diesAtZero(actor) ? "dead" : "unconscious", true);
  }
}

/** The player rolls when the table wants that; otherwise it is rolled here. */
async function requestDeathSave(actor, request) {
  const player = game.users.find(u => u.active && !u.isGM && actor.testUserPermission(u, "OWNER"));
  if (setting("playerSaves") === "ask" && player) {
    const asked = { ...request, dialog: true },
      before = JSON.stringify(actor.system.attributes.death);
    const result = await player.query(`${ID}.deathSave`, asked, { timeout: 60000 }).catch(() => null);
    // Rolled after all, but the answer got lost: do not roll twice.
    if (result || before !== JSON.stringify(actor.system.attributes.death)) return result;
  }
  return doDeathSave(request);
}
/** Runs on the client of an owner. */
export async function doDeathSave({ actor: uuid, best = 20, least = 0, bonus = [], dialog = false, ...how }) {
  const actor = actorOf(uuid);
  if (!actor?.isOwner) return null;
  const { advantage, disadvantage } = how,
    options = { advantage, disadvantage, criticalSuccess: best, ...(least ? { minimum: least } : {}) };
  const rolls = await actor.rollDeathSave(
    { rolls: [{ parts: bonus, data: {}, options }] },
    { configure: !!dialog },
    {}
  );
  const roll = rolls?.[0];
  return roll ? { total: roll.total, natural: roll.d20?.total } : null;
}

/** A Periapt of Wound Closure doubles what a Hit Point Die gives back. */
export function doubleHitDie(config) {
  if (setting("enabled") && restless(config.subject, "shortRested")) {
    ui.notifications.warn(`${nameOf(config.subject)} gains no benefit from a rest: no Hit Point Dice.`);
    return false;
  }
  const periapt = itemNamed(config.subject, "periapt-of-wound-closure"),
    [roll] = config.rolls ?? [];
  if (!setting("enabled") || !periapt?.system.equipped || !periapt.system.attuned || !roll?.parts?.length) return;
  roll.parts = [`2 * (${roll.parts.join(" + ")})`];
}

/** Cursed by a rakshasa: is there nothing to gain from this rest? */
export const restless = (actor, when) => standing(actor, {}, when).some(c => c.rule.do.noRest);
/** The time passes and nothing else happens: what dnd5e worked out is thrown away before it is written down. */
export function withoutRest(actor, result, config) {
  if (!restless(actor, (result.type ?? config?.type) === "long" ? "rested" : "shortRested")) return;
  Object.assign(result, { updateData: {}, updateItems: [], deleteItems: [], dhp: 0, dhd: 0 });
  Object.assign(result.deltas ?? {}, { hitPoints: 0, hitDice: 0 });
}

/** Damage while at 0 Hit Points: one failed save, two from a critical hit, and death if it is too much. */
export async function hurtWhileDown(target, amount, critical, log) {
  if (!tracksDeath(target) || has(target, "dead") || amount <= 0) return;
  if (tooMuch(target, amount)) return dies(target, log);
  const failure = Math.min(3, (target.system.attributes.death.failure ?? 0) + (critical ? 2 : 1));
  log.did(await act("death", { actor: target.uuid, failure }));
  if (has(target, "stable")) log.did(await act("status", { actor: target.uuid, status: "stable", active: false }));
  log.note(`${nameOf(target)} is hurt at 0 HP: ${failure} of 3 death saves failed`, "skull", {
    mark: [target, `Death saves failed: ${failure}`, false, null, "save"]
  });
  if (failure >= 3) await dies(target, log);
}
/** What is left of the damage equals its Hit Point maximum. */
export const tooMuch = (target, left) => {
  const hp = target.system.attributes?.hp ?? {};
  return tracksDeath(target) && left >= (hp.effectiveMax ?? hp.max ?? Infinity);
};
async function dies(actor, log) {
  log.note(`${nameOf(actor)} dies`, "skull");
  if (setting("markDead"))
    log.did(await act("status", { actor: actor.uuid, status: "dead", active: true, overlay: true }));
}
