/** The seal beside each item of a creature's sheet: what is carried out by itself, and what is for the table. */
import { listen } from "../entrance.mjs";
import { failed } from "../diagnostics.mjs";
import { book, esc, rootOf, setting, trace } from "../shared.mjs";
import { identifierOf } from "../foundry/facts.mjs";
import { judge, leftFor } from "../foundry/judged.mjs";
import { RuleEditor } from "./editor.mjs";

const ARC = ["arc", "ARC", "bolt"],
  AUTO = ["auto", "auto", "gears"];
/** For each level: kind, word, picture and what it means. */
const SEALS = {
  rule: [...ARC, "ARC has rules of its own for it."],
  text: [...ARC, "ARC reads its text and carries it out."],
  data: [...AUTO, "Its rolls, damage and healing are carried out from its own data."],
  effect: [...AUTO, "Its effects are applied from its own data."],
  passive: ["quiet", "passive", "infinity", "Nothing to use: the sheet already counts it."],
  partly: ["partly", "partly", "circle-half-stroke", "The most of it is carried out."],
  sheet: ["quiet", "sheet", "user-pen", "A choice made when a level is gained. Nothing to do in a fight."],
  story: ["quiet", "story", "book-open", "Nothing that a fight asks for: the table tells it."],
  manual: ["manual", "manual", "hand", "Nothing is carried out: play it by hand."]
};
/** Reading a text takes time, and a sheet is drawn at every wound: each item is judged once, until it changes. */
let judged = new WeakMap();
function judgementOf(item) {
  if (!judged.has(item)) judged.set(item, { level: judge(item), left: leftFor(item) });
  return judged.get(item);
}
/** What is left for the table, word for word. More than this would hide the sheet. */
const SHOWN = 4;
const leftIn = left =>
  left.length
    ? ` For the table: ${left.slice(0, SHOWN).join(" ")}${left.length > SHOWN ? ` And ${left.length - SHOWN} more.` : ""}`
    : "";
export function sealOf(item) {
  const { level, left } = judgementOf(item),
    seal = SEALS[level];
  if (!seal) return "";
  const [kind, word, picture, means] = seal,
    page = kind === "arc" || kind === "partly" ? book.pageOf(identifierOf(item)) : null,
    tip = [means, page ? ` ${page}.` : "", leftIn(left), item.isOwner ? " Click: its rules." : ""].join("");
  return `<span class="arc-seal" data-seal="${kind}" data-tooltip="${esc(tip)}"><i class="fa-solid fa-${picture}" inert></i>${word}</span>`;
}
const forMe = () => ({ all: true, gm: game.user.isGM })[setting("seals")] === true && setting("enabled");
function addSeals({ document: actor }, element) {
  const root = rootOf(element);
  if (!actor?.items || !root?.querySelectorAll || !forMe()) return;
  let drawn = 0,
    wrong = null;
  for (const line of root.querySelectorAll("[data-item-id]")) {
    const row = line.querySelector(NAME),
      item = row && actor.items.get(line.dataset.itemId);
    if (!item || row.querySelector(".arc-seal")) continue;
    // One item that cannot be judged must not take the seals of all the others with it.
    try {
      row.insertAdjacentHTML("beforeend", sealOf(item));
      drawn++;
    } catch (err) {
      wrong ??= [item.name, err];
    }
    row.querySelector(".arc-seal")?.addEventListener("click", event => {
      // The row itself uses the item.
      event.preventDefault();
      event.stopPropagation();
      if (item.isOwner) new RuleEditor(item).render(true);
    });
  }
  if (wrong) failed(`judging ${wrong[0]} for its seal`, wrong[1]);
  else if (!drawn && actor.items.size && !root.querySelector(".arc-seal")) trace("no seals on a sheet", actor.type);
}
/** The name of the item in its line, on dnd5e's own sheets and on those that write the name straight into the line. */
const NAME = ":scope > .item-row > .item-name, :scope > .item-name";
/** After a setting that decides what is read. */
export function judgeAgain() {
  judged = new WeakMap();
  for (const app of foundry.applications.instances?.values() ?? [])
    if (app.document?.documentName === "Actor" && app.rendered) app.render();
}
export function registerSeals() {
  // The second one is for sheets that other modules bring. Whoever hears both adds nothing twice.
  for (const event of ["renderBaseActorSheet", "renderActorSheetV2"]) listen(event, addSeals);
  listen("updateItem", item => judged.delete(item));
  for (const event of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"])
    listen(event, ({ parent }) => parent?.documentName === "Item" && judged.delete(parent));
}
