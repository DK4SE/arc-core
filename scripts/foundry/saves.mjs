/** Saving throws, with everything that changes them. */
import { ID, setting } from "../shared.mjs";
import { applicable } from "../engine/rules.mjs";
import { act } from "./authority.mjs";
import { ask } from "./prompts.mjs";
import { actorOf } from "./facts.mjs";
import { perform } from "./perform.mjs";
import { auras } from "./auras.mjs";
import { candidates, guards, alliesOf, othersOf } from "./candidates.mjs";
import { gather, gatherTogether, refund } from "./choices.mjs";
import { formulaFor, totalFor } from "./formulas.mjs";
import { nameOf } from "./log.mjs";

export const saveBonus = (actor, ability) => {
  const save = actor.system.abilities?.[ability]?.save;
  return Number(save?.value ?? save) || 0;
};
/** Several abilities listed means the creature chooses: its best, or the first of equals. */
export const bestSave = (actor, abilities) =>
  [abilities].flat().reduce((best, a) => (saveBonus(actor, a) > saveBonus(actor, best) ? a : best));

/** Every saving throw is a "roll" stage: listeners may change `ability`, `dc`, `advantage` and `bonus` of its data. */
export const rollSave = ({ log, ...asked }) =>
  log.step("roll", { kind: "save", bonus: [], ...asked }, async data => {
    const result = await roll({ ...data, log });
    return result && { ability: data.ability, dc: data.dc, ...result };
  });
/**
 * Roll one creature's saving throw.
 * `die`: this face takes the place of the d20 (Portent). `bonus`: [{ name, formula }] beyond what the rules give.
 * @returns {Promise<{success, total, natural, evasion}|null>}  `total` is null when no roll was needed
 */
async function roll({
  target,
  ability,
  dc,
  source = null,
  activity = null,
  statuses = [],
  advantage = 0,
  bonus: added = [],
  die,
  log
}) {
  const roll = { ability, statuses },
    args = { other: source, activity, roll };
  const own = applicable(candidates({ self: target, ...args }), "save", log.used(target), log.dropped(target));
  const helped = auras(target, args, "save");
  const rules = [...own, ...helped],
    having = key => rules.filter(c => c.rule.do[key]),
    names = key => having(key).map(c => c.name);

  const adv = [...names("advantage"), ...(advantage > 0 ? ["the effect"] : [])],
    dis = [...names("disadvantage"), ...(advantage < 0 ? ["the spell"] : [])];
  const bonus = having("bonus").map(c => ({ label: c.name, formula: formulaFor(c, c.rule.do.bonus) }));
  bonus.push(...added.map(b => ({ label: b.name, formula: String(b.formula), by: b.by })));
  for (const c of having("consume")) if (c.effect) log.did(await act("removeEffect", { uuid: c.effect.uuid }));

  const who = nameOf(target),
    because = (what, reasons) => reasons.length && log.because(`${what} (${[...new Set(reasons)].join(", ")})`, who),
    evasion = having("avoids").length ? "any" : having("evasion").length > 0;
  let unharmed = having("unharmed").length > 0;
  because("Save with Advantage", adv);
  because("Save with Disadvantage", dis);
  for (const { formula, label, by } of bonus)
    log.because(`Save ${/^[-+−]/.test(formula) ? "" : "+"}${formula}, ${label}`, who, by);
  because("Save, special", [...names("evasion"), ...names("avoids"), ...names("unharmed"), ...names("autoSucceed")]);
  if (having("autoSucceed").length) return { success: true, total: null, evasion, unharmed };
  if (having("autoFail").length) {
    because("Save fails by itself", names("autoFail"));
    return { success: false, total: null, evasion: false };
  }

  const braced = await gather({ self: target, ...args }, "bracing", log);
  adv.push(...braced.filter(c => c.rule.do.advantage).map(c => c.name));
  const request = {
    actor: target.uuid,
    ability,
    dc,
    bonus: bonus.map(b => b.formula),
    advantage: adv.length > 0,
    disadvantage: dis.length > 0
  };
  const result = await requestSave(target, request);
  if (!result) {
    log.note(`${nameOf(target)}: the save could not be rolled. Resolve it by hand.`, "triangle-exclamation");
    return null;
  }
  result.edge = Number(request.advantage) - Number(request.disadvantage);
  await adjust(result, { die, having, who, log });
  if (result.total >= dc) {
    await noticed({ target, roll: { ...roll, total: result.total }, activity, log });
    unharmed ||= await sheltered({ target, ...args }, log);
    return { ...result, success: true, evasion, unharmed };
  }
  const rescued = await rescue({ target, total: result.total, roll, source, activity, request, log });
  return { ...result, ...rescued, evasion, unharmed };
}
/** Shield Master: a Reaction that turns half the damage into none. */
async function sheltered({ target, ...args }, log) {
  const rules = await gather({ self: target, ...args }, "selfSaveMade", log);
  return rules.some(c => c.rule.do.unharmed);
}

/** A roll that counts as more than it shows: Portent, Trance of Order, Indomitable Might. */
async function adjust(result, { die, having, who, log }) {
  const lowest = Math.max(0, ...having("minD20").map(c => c.rule.do.minD20)),
    face = die ?? Math.max(result.natural ?? 0, lowest);
  if (Number.isFinite(result.natural) && face !== result.natural) {
    log.because(`${who}'s save: the d20 counts as ${face}, not ${result.natural}`);
    Object.assign(result, { total: result.total + face - result.natural, natural: face });
  }
  for (const c of having("minTotal")) {
    const least = await totalFor(c, c.rule.do.minTotal);
    if (result.total >= least) continue;
    log.because(`${who}'s save: ${least} instead of ${result.total} (${c.name})`);
    result.total = least;
  }
}

/** Ask the player when the table wants that; otherwise whoever owns the creature rolls. */
async function requestSave(target, request) {
  const player = game.users.find(u => u.active && !u.isGM && target.testUserPermission(u, "OWNER"));
  if (setting("playerSaves") === "ask" && player) {
    const asked = { ...request, dialog: true };
    const result = player.isSelf ? await doSave(asked) : await remoteSave(player, asked, 60000);
    if (result) return result;
  }
  return rollByOwner(target, request);
}
const remoteSave = (user, request, timeout) => user?.query(`${ID}.save`, request, { timeout }).catch(() => null);
const rollByOwner = (target, request) =>
  target.isOwner ? doSave(request) : remoteSave(game.users.activeGM, request, 20000);

/** An interface may bring a window of its own for the saves that players roll: ui/interfaces.mjs. */
export const windows = { save: null };
/** Runs on the client of an owner. */
export async function doSave({ actor: uuid, ability, dc, advantage, disadvantage, bonus = [], dialog = false }) {
  const actor = actorOf(uuid);
  if (!actor?.isOwner) return null;
  // Only what is so: "false" would take away the Advantage that the sheet itself gives.
  const rollIt = async ({ parts = [], configure = false, ...more } = {}) => {
    const options = Object.fromEntries(
      Object.entries({
        advantage: advantage || more.advantage,
        disadvantage: disadvantage || more.disadvantage
      }).filter(([, yes]) => yes)
    );
    const rolls = await actor.rollSavingThrow(
      { ability, target: dc, rolls: [{ parts: [...bonus, ...parts], data: {}, options }] },
      { configure },
      {}
    );
    return rolls?.[0] ?? null;
  };
  const own = dialog && windows.save,
    roll = own
      ? await own({ actor, ability, dc, advantage, disadvantage, bonus, roll: rollIt })
      : await rollIt({ configure: !!dialog });
  return roll ? { total: roll.total, natural: roll.d20?.total } : null;
}

/** Beguiling Twist: someone else makes use of a save that worked. */
async function noticed({ target, roll, activity, log }) {
  if (!roll.statuses.length || !game.combat?.started) return;
  const events = othersOf(target).map(({ actor: self }) => ({
    when: "saveNearby",
    args: () => ({ self, other: target, activity, roll })
  }));
  for (const turn of gatherTogether(events, log).turns) for (const c of await turn()) await perform(c, { target, log });
}

/** After a failure: Legendary Resistance, then rules such as Indomitable. */
async function rescue({ target, total, roll, source, activity, request, log }) {
  if (await legendary(target, total, request.dc, log)) return { total, success: true };
  const state = { total, success: false },
    facts = () => ({ ...roll, total: state.total, margin: state.total - request.dc });
  const again = async (c, helper) => {
    await secondChance(c, { target, request, state, log });
    log.note(`${nameOf(helper)} uses ${c.name}: ${nameOf(target)} now has ${state.total}`, "rotate", {
      mark: [helper, c.name, true, null, "reaction"]
    });
  };
  const args = { self: target, other: source, activity, roll: facts() };
  for (const c of await gather(args, "selfSaveFailed", log)) await again(c, target);
  if (state.success) return state;

  const allies = alliesOf(target);
  const events = allies.map(self => ({
    when: "allySaveFailed",
    args: () => ({ self, other: source, activity, roll: facts() }),
    allow: c => guards(self, target, c)
  }));
  const { turns, close } = gatherTogether(events, log);
  try {
    for (const [i, turn] of turns.entries()) {
      for (const c of await turn()) if (!state.success) await again(c, allies[i]);
      if (state.success) break;
    }
  } finally {
    close();
  }
  return state;
}
/** What one rule does to a save that failed. */
async function secondChance(c, { target, request, state, log }) {
  const { autoSucceed, bonus, reroll, consume } = c.rule.do;
  if (bonus) state.total += await totalFor(c, bonus);
  if (reroll) {
    const extra = reroll.bonus ? [formulaFor(c, reroll.bonus)] : [],
      better = reroll.advantage ? { advantage: true } : {};
    const again = await rollByOwner(target, { ...request, ...better, bonus: [...request.bonus, ...extra] });
    if (again) state.total = reroll.mode === "higher" ? Math.max(state.total, again.total) : again.total;
  }
  if (consume && c.effect) log.did(await act("removeEffect", { uuid: c.effect.uuid }));
  state.success ||= !!autoSucceed || state.total >= request.dc;
  if (!state.success) await refund(c, log);
}
async function legendary(target, total, dc, log) {
  const left = target.system.resources?.legres?.value;
  if (target.type !== "npc" || !(left > 0) || !setting("npcLegendary")) return false;
  const yes = await ask(target, {
    title: `${nameOf(target)}: failed save`,
    text: `Rolled ${total} against DC ${dc}.`,
    options: [{ id: "legres", label: "Legendary Resistance", hint: `${left} left` }]
  });
  if (!yes.length) return false;
  log.did(await act("item", { uuid: target.uuid, path: "system.resources.legres.spent", delta: 1 }));
  log.note(`${nameOf(target)} uses Legendary Resistance`, "crown", {
    mark: [target, "Legendary Resistance", true, null, "reaction"]
  });
  return true;
}
