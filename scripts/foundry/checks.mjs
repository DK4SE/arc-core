/** Ability checks that a rule of the game asks for. */
import { act } from "./authority.mjs";
import { gather, refund } from "./choices.mjs";
import { totalFor } from "./formulas.mjs";
import { nameOf } from "./log.mjs";
import { happen } from "./happen.mjs";

/** A skill check, as a stage: listeners may change the skill, or give Advantage. Null when nothing was rolled. */
export const rollSkill = async (log, actor, skill, { advantage = false, disadvantage = false } = {}) =>
  (await log.step("roll", { kind: "check", target: actor, skill, advantage, disadvantage }, async data => {
    const how = { advantage: !!data.advantage, disadvantage: !!data.disadvantage },
      plain = how.advantage === how.disadvantage;
    const rolls = await actor.rollSkill({ skill: data.skill, ...(plain ? {} : how) }, { configure: false }, {});
    return rolls?.[0]?.total ?? null;
  })) ?? null;

/** With a known DC, whoever fails may do something about it: Tactical Mind, Bardic Inspiration, Lucky. */
export async function skillCheck(actor, skill, dc, log, how = {}) {
  const braced = await gather({ self: actor, roll: { skill } }, "bracing", log);
  if (braced.some(c => c.rule.do.advantage)) how = { ...how, advantage: true };
  const roll = () => rollSkill(log, actor, skill, how);
  let total = await roll();
  if (total === null || !dc || total >= dc) return total;
  return afterFailing(actor, { skill, dc, total }, log, roll);
}
/** What it still does about a check that failed. The total it ends with. */
async function afterFailing(actor, { skill, dc, total }, log, roll) {
  const proficient = actor.system.skills?.[skill]?.value >= 1,
    facts = { total, margin: total - dc, proficient, skill };
  for (const c of await gather({ self: actor, roll: facts }, "checkFailed", log)) {
    const { bonus, reroll, autoSucceed, consume } = c.rule.do;
    if (total >= dc) {
      // Something chosen before this one was enough.
      await refund(c, log);
      continue;
    }
    if (bonus) total += await totalFor(c, bonus);
    if (reroll) {
      const again = (await roll()) ?? total;
      total = reroll.mode === "higher" ? Math.max(total, again) : again;
    }
    if (autoSucceed) total = Math.max(total, dc);
    if (consume && c.effect) log.did(await act("removeEffect", { uuid: c.effect.uuid }));
    log.note(`${nameOf(actor)} uses ${c.name}: now ${total}`, "rotate", { mark: [actor, c.name, true] });
    if (total < dc) await refund(c, log);
  }
  return total;
}

/**
 * A check that was rolled elsewhere, in the window of an interface for example, and failed: the same choices.
 * @returns {Promise<number>} the total it ends with
 */
export async function settleCheck(actor, { skill, ability, dc, total }) {
  if (!Number.isFinite(dc) || !(total < dc)) return total;
  let now = total;
  await happen("action", { actor, title: "Check" }, async log => {
    const roll = async () =>
      skill
        ? rollSkill(log, actor, skill)
        : ((await actor.rollAbilityCheck({ ability }, { configure: false }, {}))?.[0]?.total ?? null);
    now = await afterFailing(actor, { skill, dc, total }, log, roll);
  });
  return now;
}
