/** The three levels of automation: as cards to choose from, and compared setting by setting. */
import { esc } from "../shared.mjs";
import { FIRST_LEVEL, LEVELED, LEVELS, SETTINGS, TABS, defaultOf, worded } from "../settings-data.mjs";

const icon = name => `<i class="fa-solid fa-${name}" inert></i>`,
  IDS = Object.keys(LEVELS);
const points = (list, mark) => list.map(text => `<li class="${mark}">${icon(mark)} ${esc(text)}</li>`).join("");

/** `full`: with what each one does. The settings window has the switches themselves below. */
export const levelCards = (now, full = false) =>
  `<div class="arc-levels">${IDS.map(id => {
    const { name, icon: sign, hint, does, leaves } = LEVELS[id];
    return `<button type="button" data-level="${id}" class="${id === now ? "active" : ""}" aria-pressed="${id === now}">
      <strong>${icon(sign)} ${esc(name)}${id === FIRST_LEVEL ? "<em>Recommended</em>" : ""}</strong><small>${esc(hint)}</small>
      ${full ? `<ul>${points(does, "check")}${points(leaves, "minus")}</ul>` : ""}</button>`;
  }).join("")}</div>`;

/** What each level sets, where they differ. */
export function comparison(now) {
  const differs = LEVELED.filter(k => new Set(IDS.map(id => defaultOf(k, id))).size > 1);
  const cell = (key, id) => {
    const text = worded(key, defaultOf(key, id));
    return `<td class="${text === "Off" || text === "Never" ? "off" : ""} ${id === now ? "now" : ""}">${esc(text)}</td>`;
  };
  const part = tab => {
    const keys = differs.filter(k => SETTINGS[k].tab === tab);
    if (!keys.length) return "";
    return `<tbody><tr><th colspan="4" scope="rowgroup">${esc(TABS[tab][0])}</th></tr>${keys
      .map(k => `<tr><th scope="row">${esc(SETTINGS[k].name)}</th>${IDS.map(id => cell(k, id)).join("")}</tr>`)
      .join("")}</tbody>`;
  };
  return `<details class="arc-compare"><summary>Compare them, option by option</summary><table>
    <thead><tr><td></td>${IDS.map(id => `<th scope="col" class="${id === now ? "now" : ""}">${esc(LEVELS[id].name)}</th>`).join("")}</tr></thead>
    ${Object.keys(TABS).map(part).join("")}</table></details>`;
}
