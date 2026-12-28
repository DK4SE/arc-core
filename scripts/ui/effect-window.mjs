/** "Apply an effect": a GM gives a creature any condition, or the effect of any spell, feature or item, without using it. */
import { esc } from "../shared.mjs";
import { failed } from "../diagnostics.mjs";
import { GROUPS, giveByHand, library } from "../foundry/effect-library.mjs";
import { keptOf, keepOrDrop } from "./kept.mjs";

const icon = name => `<i class="fa-solid fa-${name}" inert></i>`,
  /** More than this nobody reads: the search is faster. */
  MOST = 150;
const Base = foundry.applications.api.ApplicationV2;
export class EffectWindow extends Base {
  static DEFAULT_OPTIONS = {
    id: "arc-effects",
    classes: ["arc-core"],
    window: { title: "Apply an effect", icon: "fa-solid fa-wand-magic-sparkles", resizable: true },
    position: { width: 520, height: 620 }
  };
  static open(tokens) {
    const now = foundry.applications.instances?.get("arc-effects") ?? new EffectWindow();
    Object.assign(now, { tokens, chosen: null });
    now.render(true);
    return now;
  }
  tokens = [];
  group = "all";
  words = "";
  passive = false;
  bestiaries = false;
  chosen = null;
  list = null;

  async _renderHTML() {
    const root = document.createElement("div"),
      tab = ([id, label]) =>
        `<button type="button" role="tab" data-tab="${id}" class="${id === this.group ? "active" : ""}" aria-selected="${id === this.group}">${label}</button>`,
      box = (id, label) =>
        `<label><input type="checkbox" data-box="${id}" ${this[id] ? "checked" : ""}> ${label}</label>`;
    root.className = "arc-panel";
    root.innerHTML = `<header><strong>On: ${esc(this.tokens.map(t => t.name).join(", "))}</strong>
        <label class="arc-find">${icon("magnifying-glass")}<input type="search" placeholder="Search" aria-label="Search the effects" value="${esc(this.words)}"></label>
        <button type="button" data-do="again" data-tooltip="Read the compendiums again" aria-label="Read the compendiums again">${icon("rotate")}</button></header>
      <nav role="tablist">${[["all", "All"], ["kept", "Favourites"], ...Object.entries(GROUPS)].map(tab).join("")}</nav>
      <div class="arc-boxes">${box("passive", "Passive effects")}${box("bestiaries", "Bestiaries")}</div>
      <main class="arc-effect-list" role="listbox" aria-label="Effects"></main>
      <footer><span class="arc-pending" role="status"></span><button type="button" class="arc-save" data-do="apply" disabled>${icon("check")} Apply</button></footer>`;
    root.addEventListener("click", e => this.click(e));
    root.addEventListener("dblclick", e => e.target.closest("[data-key]") && this.apply());
    root.addEventListener("input", e => {
      if (e.target.type !== "search") return;
      this.words = e.target.value;
      this.show();
    });
    root.addEventListener("change", e => {
      const { box: id } = e.target.dataset;
      if (!id) return;
      this[id] = e.target.checked;
      if (id === "bestiaries") this.load();
      else this.show();
    });
    this.root = root;
    this.load();
    return root;
  }
  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }
  /** The first time it takes a moment: every compendium says what it has. */
  async load(again = false) {
    if (!this.list || again) this.root.querySelector("main").innerHTML = `<p class="hint">Reading the compendiums…</p>`;
    try {
      this.list = await library({ bestiaries: this.bestiaries, again });
      this.show();
    } catch (err) {
      failed("reading the effects", err);
    }
  }
  /** What the tab, the boxes and the search leave. */
  matching() {
    const words = this.words.toLowerCase().split(/\s+/).filter(Boolean),
      stars = keptOf("effects");
    return this.list.filter(
      e =>
        (this.group === "all" || (this.group === "kept" ? stars.includes(e.key) : e.group === this.group)) &&
        (this.passive || this.group === "kept" || !e.passive) &&
        words.every(w => `${e.name} ${e.from}`.toLowerCase().includes(w))
    );
  }
  show() {
    if (!this.list) return;
    const found = this.matching(),
      stars = keptOf("effects"),
      main = this.root.querySelector("main");
    if (!found.some(e => e.key === this.chosen?.key)) this.chosen = null;
    main.innerHTML =
      found
        .slice(0, MOST)
        .map(e => {
          const star = stars.includes(e.key),
            about = [e.from, e.passive && "passive"].filter(Boolean).join(", ");
          return `<div class="arc-effect ${e.key === this.chosen?.key ? "active" : ""}" role="option" tabindex="0" aria-selected="${e.key === this.chosen?.key}" data-key="${esc(e.key)}">
            <button type="button" class="arc-star" data-star="${esc(e.key)}" aria-pressed="${star}" aria-label="Favourite: ${esc(e.name)}">${icon("star")}</button>
            <img src="${esc(e.img)}" alt="" loading="lazy"><span><strong>${esc(e.name)}</strong>${about ? `<small>${esc(about)}</small>` : ""}</span><small>${esc(e.time)}</small></div>`;
        })
        .join("") +
      (found.length > MOST ? `<p class="hint">${found.length - MOST} more: search for them.</p>` : "") +
      (found.length ? "" : `<p class="hint">Nothing here.</p>`);
    this.say();
  }
  say() {
    this.root.querySelector(".arc-pending").textContent = this.chosen?.name ?? "Pick an effect in the list.";
    this.root.querySelector(".arc-save").disabled = !this.chosen;
  }
  click(event) {
    const button = event.target.closest("button"),
      row = event.target.closest("[data-key]");
    if (button?.dataset.star) return void keepOrDrop("effects", button.dataset.star).then(() => this.show());
    if (button?.dataset.tab) {
      this.group = button.dataset.tab;
      for (const b of this.root.querySelectorAll("[data-tab]")) {
        b.classList.toggle("active", b === button);
        b.setAttribute("aria-selected", b === button);
      }
      return this.show();
    }
    if (button?.dataset.do === "again") return void this.load(true);
    if (button?.dataset.do === "apply") return void this.apply();
    if (!row) return;
    this.chosen = this.list.find(e => e.key === row.dataset.key);
    for (const one of this.root.querySelectorAll("[data-key]")) {
      one.classList.toggle("active", one === row);
      one.setAttribute("aria-selected", one === row);
    }
    this.say();
  }
  async apply() {
    const { chosen } = this,
      there = this.tokens.filter(t => t.actor && t.parent?.tokens.get(t.id));
    if (!chosen) return;
    if (!there.length) return void ui.notifications.warn("That creature is not on the map any more.");
    await giveByHand(chosen, there).catch(err => failed(`giving ${chosen.name}`, err));
  }
}
