import { RuleBook } from "./engine/rules.mjs";
import { Executor } from "./engine/executor.mjs";
import { defaultOf } from "./settings-data.mjs";
export const ID = "arc-core";
/** What applies, and what happens. */
export const book = new RuleBook();
export const executor = new Executor();
export const setting = key => {
  try {
    return game.settings.get(ID, key);
  } catch {
    return defaultOf(key);
  }
};
/** This person's own choice, whatever the table does. */
export function ownChoice(key) {
  try {
    return game.settings.get(ID, key);
  } catch {
    return defaultOf(key);
  }
}
/** What counts on this screen: the GM's choice for the whole table comes first. */
export const client = key => setting("table")?.[key] ?? ownChoice(key);
export const esc = s =>
  String(s ?? "").replace(
    /[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
/** The element that a render hook hands over. A form also answers to [0], with its first field, so that comes last. */
export const rootOf = html => (html?.querySelector ? html : (html?.[0] ?? null));
/** The last steps taken, for bug reports. Kept in memory only. */
const trail = [];
export function trace(step, detail = "") {
  const text =
    detail instanceof Error
      ? `${detail.message}\n${(detail.stack ?? "").split("\n").slice(0, 6).join("\n")}`
      : typeof detail === "string"
        ? detail
        : JSON.stringify(detail);
  trail.push(`${new Date().toTimeString().slice(0, 8)} ${step}${text ? `: ${text}` : ""}`);
  if (trail.length > 60) trail.shift();
}
export const trailText = () => trail.join("\n");
