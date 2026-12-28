/** Healing and temporary Hit Points that a rule gives. */
import { act } from "./authority.mjs";
import { totalFor } from "./formulas.mjs";
import { inflict } from "./harm.mjs";
import { nameOf } from "./log.mjs";

/** `value` Hit Points for this creature. `about`: { source, name, icon } */
export async function mend(target, value, about, log) {
  if (!target || target.statuses?.has("dead")) return;
  const entry = { target, amounts: [{ value, type: "healing" }], multiplier: 1 };
  await inflict([entry], { ...about, kind: "healing" }, log, {
    async told(target, done, { amounts }) {
      const { name, icon = "heart" } = about,
        gained = done?.value ?? Math.floor(amounts.reduce((n, p) => n + p.value, 0));
      log.note(`${nameOf(target)} regains ${gained} HP${name ? ` (${name})` : ""}`, icon);
      await wake(target, done, log);
    }
  });
}
export const heal = async (target, formula, c, log) =>
  mend(target, await totalFor(c, formula), { source: c.actor, name: c.name }, log);

export async function shelter(target, formula, c, log) {
  const value = await totalFor(c, formula),
    about = { kind: "healing", source: c.actor, name: c.name };
  if (!target || value <= 0) return;
  await inflict([{ target, amounts: [{ value, type: "temphp" }], multiplier: 1 }], about, log, {
    told: (target, done, { amounts, multiplier }) =>
      log.note(
        `${nameOf(target)} gains ${Math.floor(amounts[0].value * multiplier)} temporary HP (${c.name})`,
        "shield-heart"
      )
  });
}
/** Any healing brings back someone who was at 0 HP. */
export async function wake(target, done, log) {
  if (!(done?.value > 0 && done.now === done.value)) return;
  for (const status of ["unconscious", "stable"])
    if (target.statuses?.has(status)) log.did(await act("status", { actor: target.uuid, status, active: false }));
}
