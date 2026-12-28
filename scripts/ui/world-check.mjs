/** The world check: what may get in the way, a box to tick for each repair, and the way back. */
import { esc } from "../shared.mjs";
import { failed } from "../diagnostics.mjs";
import { KINDS } from "../world/scan.mjs";
import { check, repair, ignore, copies, restore } from "../world/repair.mjs";

const icon = name => `<i class="fa-solid fa-${name}" inert></i>`;
const Base = foundry.applications.api.ApplicationV2;
export class WorldCheck extends Base {
  static DEFAULT_OPTIONS = {
    id: "arc-world-check",
    classes: ["arc-core", "arc-world-check"],
    window: { title: "ARC: world check", icon: "fa-solid fa-stethoscope", resizable: true },
    position: { width: 680, height: 640 }
  };
  tab = "check";
  found = null;
  saved = [];

  async _renderHTML() {
    if (this.tab === "restore") this.saved = await copies();
    const root = document.createElement("div"),
      tab = (id, label) =>
        `<button type="button" role="tab" data-tab="${id}" class="${id === this.tab ? "active" : ""}" aria-selected="${id === this.tab}">${label}</button>`;
    root.className = "arc-panel";
    root.innerHTML = `<nav role="tablist">${tab("check", "Check")}${tab("restore", "Restore")}</nav>
      <main>${this.tab === "check" ? this.findings() : this.backups()}</main>
      <footer>${
        this.tab === "check"
          ? `<button type="button" data-do="scan">${icon("magnifying-glass")} ${this.found ? "Check again" : "Check"}</button>
             <button type="button" data-do="all" ${this.found?.length ? "" : "disabled"}>Tick all</button>
             <span class="arc-pending" role="status"></span>
             <button type="button" class="arc-save" data-do="repair" disabled>${icon("wrench")} Repair</button>`
          : ""
      }</footer>`;
    root.addEventListener("click", e => this.click(e.target.closest("button")));
    root.addEventListener("change", () => this.count());
    this.root = root;
    return root;
  }
  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  findings() {
    if (!this.found)
      return `<p>Looks at every actor for what other automation modules left behind, effects that lost their cause, and
        items that came without their mechanics.</p><p class="hint">Checking changes nothing. A repair only does what you tick, and keeps a copy of the actor first.</p>`;
    if (!this.found.length) return `<p>${icon("circle-check")} Nothing gets in the way.</p>`;
    return this.found
      .map(
        (
          { name, findings },
          a
        ) => `<details open><summary><strong>${esc(name)}</strong><span data-tally>${findings.length}</span></summary>
        ${findings.map((f, n) => this.row(f, a, n)).join("")}</details>`
      )
      .join("");
  }
  row(finding, a, n) {
    const { name, fix } = KINDS[finding.kind],
      skip = finding.item && ["mechanics", "passive"].includes(finding.kind);
    return `<div class="arc-finding"><label><input type="checkbox" data-a="${a}" data-n="${n}">
      <span><strong>${esc(finding.name)}</strong><small>${esc(name)}: ${esc(finding.text)}</small><small>${esc(fix)}</small></span></label>
      ${skip ? `<button type="button" data-do="ignore" data-a="${a}" data-n="${n}">Ignore this item</button>` : ""}</div>`;
  }
  backups() {
    if (!this.saved.length) return `<p class="hint">No copies yet. The first repair makes one.</p>`;
    return `<p class="hint">Puts back only the items and effects that the repair touched. The copies stay in the compendium "ARC backups".</p>${this.saved
      .map(
        b => `<div class="arc-finding"><span><strong>${esc(b.name)}</strong><small>${esc(new Date(b.at).toLocaleString())}</small></span>
        <button type="button" data-do="restore" data-copy="${esc(b.uuid)}">${icon("rotate-left")} Restore</button></div>`
      )
      .join("")}`;
  }

  get ticked() {
    return [...this.root.querySelectorAll("input[data-a]:checked")].map(el => [
      Number(el.dataset.a),
      Number(el.dataset.n)
    ]);
  }
  count() {
    const { length } = this.ticked,
      button = this.root.querySelector("[data-do=repair]");
    if (button) button.disabled = !length;
    const line = this.root.querySelector(".arc-pending");
    if (line) line.textContent = length ? `${length} ticked` : "";
  }
  async click(button) {
    if (!button) return;
    const { tab, do: what } = button.dataset;
    if (tab) {
      this.tab = tab;
      return this.render();
    }
    button.disabled = true;
    try {
      await this[`on${what}`](button.dataset);
    } catch (err) {
      failed("in the world check", err, err.message);
      this.render();
    }
  }
  async onscan() {
    this.found = await check();
    this.render();
  }
  onall() {
    for (const el of this.root.querySelectorAll("input[data-a]")) el.checked = true;
    this.count();
  }
  async onrepair() {
    const chosen = this.found.map(({ uuid }, a) => ({
      uuid,
      findings: this.ticked.filter(([at]) => at === a).map(([, n]) => this.found[a].findings[n])
    }));
    const count = await repair(chosen);
    ui.notifications.info(`ARC repaired ${count}. The Restore tab can take it back.`);
    await this.onscan();
  }
  async onignore({ a, n }) {
    const { uuid, findings } = this.found[Number(a)];
    await ignore(uuid, findings[Number(n)].item);
    await this.onscan();
  }
  async onrestore({ copy }) {
    const name = await restore(copy);
    ui.notifications.info(`${name} is as it was before the repair.`);
    this.found = null;
    this.render();
  }
}
