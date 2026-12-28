/** How much of a monster's text the module hears, sentence by sentence: engine/account.mjs, with what only a stat block has. */
import { account } from "../../scripts/engine/account.mjs";
export { hear, isSystem, sentences, STORY } from "../../scripts/engine/account.mjs";

/** Played by code of their own instead of a rule, as scripts/foundry/judged.mjs lists them. */
const ELSEWHERE = new Set(
  "legendary-resistance flyby spider-climb incorporeal-movement jumper standing-leap running-leap aberrant-ground life-bond reactive reactive-heads multiple-heads".split(
    " "
  )
);
export const idOf = name =>
  name
    .replace(/\s*\([^)]*\)/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-");
/** @returns {{text, state}[]} */
export const today = (part, names, hasRule = () => false) =>
  account(part, { names, byHand: hasRule(idOf(part.name)) || ELSEWHERE.has(idOf(part.name)) });
