/**
 * The first window. A GM goes through three steps: the way in, how much to automate, how to help. A player sees one.
 * Once for each person in each world, and again after an update. Opened again from Game Settings.
 */
import { ID, esc, setting } from "../shared.mjs";
import { chooseLevel, level } from "../levels.mjs";
import { bugReport } from "../diagnostics.mjs";
import { wake } from "./watching-die.mjs";
import { comparison, levelCards } from "./level-cards.mjs";
import { SettingsPanel } from "./settings-panel.mjs";
import { WorldCheck } from "./world-check.mjs";

const icon = name => `<i class="fa-solid fa-${name}" inert></i>`;
const START = [
  ["hand-pointer", "Use", "Click an attack or a spell on the sheet, then its target on the map."],
  [
    "computer-mouse",
    "Right-click",
    "A creature or the ground, for everything you can do there. Hold <b>Shift</b> for the attacks."
  ],
  ["scroll", "Read the card", "<b>Why?</b> has every reason behind a result."],
  ["rotate-left", "Undo", "It stands on every card, and takes all of it back."]
];
const QUESTS = [
  [
    "dragon",
    "Fight as you always do",
    "Nothing special is needed. Strange creatures and rare spells are worth the most."
  ],
  [
    "rotate-left",
    "Something is wrong?",
    "Press <b>Undo</b> on the card and play on. The die with the eye in the token controls switches ARC off."
  ],
  [
    "bug",
    "Tell us",
    "<b>Report a bug</b> writes the report for you. Nothing is sent before you press the button on GitHub."
  ]
];
const list = entries =>
  `<div class="arc-start">${entries.map(([i, name, text]) => `<div>${icon(i)}<strong>${name}</strong><small>${text}</small></div>`).join("")}</div>`;
const press = (act, i, text, more = "") => `<button type="button" data-do="${act}" ${more}>${icon(i)} ${text}</button>`;
const version = () => game.modules.get(ID)?.version ?? "";
const lair = text => `<section class="arc-lair">
  <canvas aria-hidden="true"></canvas>
  <img src="modules/${ID}/assets/name.webp" alt="ARC – CORE">
  <p class="arc-saying">It watches every roll.</p>
  ${text}</section>`;

/** What the GM goes through. Each step brings its page, and what its button says. */
const STEPS = [
  {
    next: "Enter the lair",
    page: () => lair(`<p>${icon("flask")} This is a <b>playtest</b>. Enter with a copy of your world.</p>`)
  },
  {
    next: "Next",
    page: () => `<h2>How much should ARC do for you?</h2>
      <p class="hint">It takes effect at once. You can change it, or any part of it, at any moment.</p>
      ${levelCards(level(), true)}${comparison(level())}`
  },
  {
    next: "Begin the fight",
    page: () => `<h2>At the table</h2>${list(START)}
      <h2>Your quest: find what breaks</h2>${list(QUESTS)}
      <p class="arc-links">${press("bug", "bug", "Report a bug")}
        ${press("check", "stethoscope", "Check this world", 'title="Finds what other automation modules left behind"')}
        ${press("settings", "sliders", "All settings")}</p>`
  }
];
const PLAYER = {
  next: "Enter the lair",
  page: () => `${lair("<p>ARC runs the fight for you. This is all you need to know:</p>")}${list(START)}
    <p class="arc-links">${press("bug", "bug", "Report a bug")}${press("settings", "sliders", "My settings")}</p>`
};

const Base = foundry.applications.api.ApplicationV2;
export class Welcome extends Base {
  static DEFAULT_OPTIONS = {
    id: "arc-welcome",
    classes: ["arc-core", "arc-welcome"],
    window: { title: "ARC", icon: "arc-sign", resizable: true },
    position: { width: 760, height: 660 }
  };
  step = 0;
  get steps() {
    return game.user.isGM ? STEPS : [PLAYER];
  }
  async _renderHTML() {
    const root = document.createElement("div"),
      { page, next } = this.steps[this.step],
      many = this.steps.length;
    root.className = "arc-panel";
    root.innerHTML = `<main data-step="${this.step}">${page()}</main>
      <footer>
        ${this.step ? press("back", "arrow-left", "Back") : ""}
        <span class="arc-pending">${many > 1 ? `${this.step + 1} of ${many}` : ""}</span>
        <button type="button" data-do="next" class="arc-save">${esc(next)}</button>
      </footer>`;
    root.addEventListener("click", e => this.click(e.target.closest("button")));
    return root;
  }
  /** When another level is chosen the comparison stays open, and the page where it was. */
  _replaceHTML(result, content) {
    const before = content.querySelector("main"),
      same = before?.dataset.step === `${this.step}`,
      open = same && before.querySelector(".arc-compare")?.open,
      top = same ? before.scrollTop : 0;
    content.replaceChildren(result);
    if (open) result.querySelector(".arc-compare").open = true;
    result.querySelector("main").scrollTop = top;
    const eye = result.querySelector("canvas"),
      still = !setting("liveEye") || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (eye) wake(eye, { still });
  }
  async click(button) {
    if (button?.dataset.level) {
      await chooseLevel(button.dataset.level);
      SettingsPanel.levelChosen();
      return this.render();
    }
    const run = {
      check: () => new WorldCheck().render(true),
      settings: () => SettingsPanel.open(),
      bug: bugReport,
      back: () => this.go(-1),
      next: () => this.go(1)
    }[button?.dataset.do];
    return run?.();
  }
  async go(by) {
    this.step += by;
    if (this.step >= this.steps.length) return this.close();
    await this.render();
    return this.element.querySelector("[data-do=next]")?.focus();
  }
}
/** The same window, opened from the settings at the levels. */
export class Levels extends Welcome {
  step = 1;
}
export async function welcome() {
  if (setting("welcomed") === version()) return;
  await game.settings.set(ID, "welcomed", version());
  new Welcome().render(true);
}
