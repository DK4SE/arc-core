/**
 * Interfaces: other modules that draw a HUD for this one. ARC works without any. It never looks for one:
 * the interface says that it is there, and whether both understand each other is settled at that moment.
 */
import { ID } from "../shared.mjs";
import { windows } from "../foundry/saves.mjs";

/**
 * The number of the agreement. It goes up only when something in CONTRACT is taken away or means something else;
 * what is new does not change it.
 */
export const CONTRACT_VERSION = 1;
/** What an interface may count on. tests/interface.test.mjs keeps this promise. */
export const CONTRACT = {
  calls:
    `state use pick cancel attacks attack move jump approach stop chooseTargets issues spent spend action dodge disengage
    dash hide search climbs climb knockOut actOn unarmed ammunition lights light watch readyAt hands settleCheck register
    priceOf saysWhom`.split(/\s+/),
  state: "enabled token busy aiming movement turn action attacks bonus reaction".split(" "),
  hooks: [`${ID}.ready`, `${ID}.state`, `${ID}.word`, `${ID}.asking`]
};

const present = new Map();
/**
 * @param {object} info  id: of the module; title; contract: the agreement it was written for; open(): its settings;
 *   rollSave(asked): its own window for a save that a player rolls. Gives back the roll, or null
 * @returns {{ok: boolean, contract: number, why?: string}}
 */
export function register({ id, title, contract, open, rollSave } = {}) {
  if (typeof id !== "string" || !id.trim()) return { ok: false, contract: CONTRACT_VERSION, why: "It gives no id." };
  if (contract !== CONTRACT_VERSION) {
    const older = !(contract > CONTRACT_VERSION),
      why = `${title ?? id} was made for ${older ? "an older" : "a newer"} ARC. Update ${older ? (title ?? id) : "ARC"}.`;
    return { ok: false, contract: CONTRACT_VERSION, why };
  }
  if (typeof rollSave === "function") windows.save = rollSave;
  present.set(id, { id, title: String(title ?? id), open: typeof open === "function" ? open : null });
  return { ok: true, contract: CONTRACT_VERSION };
}
export const interfaces = () => [...present.values()];
