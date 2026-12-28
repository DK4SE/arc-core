/** What a use asks before anyone aims: the spell slot, and whether to give up Concentration. dnd5e's window stays shut. */
import { esc } from "../shared.mjs";
import { HANDLED } from "../foundry/flow.mjs";
import { slots } from "../foundry/facts.mjs";
import { client } from "./session.mjs";

/** Only an amount to spend, as with Lay on Hands, still needs dnd5e's window. */
const amountToChoose = activity => !activity.isSpell && !!activity.canScale;

/**
 * What there is to decide about this use, or null when it is not ours to ask.
 * @returns {{slots: Array, held: object|null, ritual: boolean, ask: boolean}|null}
 */
export function questionsOf(activity, usage = {}) {
  const arc = usage.arc ?? {};
  if (!client("quickUse") || arc.quick || arc.window || !HANDLED.includes(activity.type)) return null;
  if (amountToChoose(activity)) return null;
  const { item, actor } = activity,
    pays = !!activity.requiresSpellSlot && usage.consume !== false && usage.consume?.spellSlot !== false,
    linked = !!usage.cause?.activity,
    open = pays && !linked ? slots(actor, item.system.level) : [];
  // No slot left: dnd5e says so, and the GM can still cast it there.
  if (pays && !linked && !open.length) return null;
  const [held = null] =
      activity.requiresConcentration && usage.concentration?.begin !== false
        ? [...(actor.concentration?.effects ?? [])]
        : [],
    ritual = open.length > 0 && !game.combat?.started && !!item.system.properties?.has?.("ritual");
  return { slots: open, held, ritual, ask: open.length > 1 || !!held || ritual };
}

/** The same usage with the answer in it. */
const answered = (usage, { slot, ritual } = {}) => ({
  ...usage,
  ...(slot ? { spell: { ...usage.spell, slot } } : {}),
  ...(ritual ? { consume: { spellSlot: false } } : {}),
  arc: { ...usage.arc, quick: true }
});
/** Nothing to ask: what dnd5e's window would have shown is settled at once. Null when somebody has to answer. */
export function settleAtOnce(usage, questions) {
  return questions.ask ? null : answered(usage, { slot: questions.slots[0]?.key });
}
/** Ask for the slot. Null when the user closed the window: nothing is spent. */
export async function settle(activity, usage, questions = questionsOf(activity, usage)) {
  if (!questions) return usage;
  const now = settleAtOnce(usage, questions);
  if (now) return now;
  const answer = await chooseSlot(activity, questions);
  return answer ? answered(usage, answer) : null;
}

async function chooseSlot({ item }, { slots: open, held, ritual }) {
  const answers = [
    ...open.map(s => ({ slot: s.key, label: `${s.pact ? "Pact, level" : "Level"} ${s.level} (${s.value} left)` })),
    ...(ritual ? [{ ritual: true, label: "Ritual, no slot" }] : [])
  ];
  if (!answers.length) answers.push({ label: "Cast" });
  const picked = await foundry.applications.api.DialogV2.wait({
    window: { title: item.name },
    classes: ["arc-core", "arc-slots"],
    rejectClose: false,
    modal: false,
    content: `<p>${open.length ? "Which spell slot?" : "Cast it?"}</p>${held ? `<p class="arc-missed">This ends ${esc(held.name)}.</p>` : ""}`,
    buttons: answers.map(({ label }, n) => ({ action: `a${n}`, label, default: n === 0, callback: () => n }))
  }).catch(() => null);
  return Number.isInteger(picked) ? answers[picked] : null;
}
/** Levels above the spell's own, for what grows with the slot. */
export function levelsOf({ item, actor }, usage) {
  const spellLevel = item.system.level ?? 0,
    level = actor?.system.spells?.[usage.spell?.slot]?.level ?? spellLevel;
  return { above: Math.max(0, level - spellLevel), spellLevel };
}
