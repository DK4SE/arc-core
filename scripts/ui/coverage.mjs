import { ID, book, esc } from "../shared.mjs";
import { summarize, LEVELS } from "../engine/coverage.mjs";
import { identifierOf } from "../foundry/facts.mjs";
import { judge } from "../foundry/judged.mjs";

const Base = foundry.applications.api.ApplicationV2;
export class CoverageReport extends Base {
  static DEFAULT_OPTIONS = {
    id: "arc-coverage",
    classes: ["arc-core", "arc-coverage"],
    window: { title: "ARC coverage", icon: "fa-solid fa-list-check", resizable: true },
    position: { width: 640, height: 640 }
  };
  rows = null;
  pack = null;
  async _renderHTML() {
    const root = document.createElement("div"),
      packs = game.packs.filter(p => p.documentName === "Item");
    const s = this.rows && summarize(this.rows);
    root.innerHTML = `<div class="form-group"><label for="arc-pack">Compendium</label><select id="arc-pack">${packs.map(p => `<option value="${esc(p.collection)}" ${p.collection === this.pack ? "selected" : ""}>${esc(p.title)} (${esc(p.metadata.packageName)})</option>`).join("")}</select>
        <button type="button" data-do="scan">Scan</button></div>
      ${
        s
          ? `<table><tbody>${Object.entries(LEVELS)
              .map(([k, l]) => `<tr><td>${esc(l)}</td><td>${s.count[k] ?? 0}</td></tr>`)
              .join("")}</tbody></table>
      <h3>By hand (${s.count.manual ?? 0} of ${s.total})</h3><p class="arc-names">${
        this.rows
          .filter(r => r.level === "manual")
          .map(r => esc(r.name))
          .join(", ") || "Nothing."
      }</p>
      <button type="button" data-do="copy"><i class="fa-solid fa-copy" inert></i> Copy report</button>`
          : `<p class="hint">Scan a compendium to see what is automated. Nothing is changed.</p>`
      }`;
    root.addEventListener("click", async e => {
      const b = e.target.closest("[data-do]");
      if (!b) return;
      if (b.dataset.do === "scan") {
        b.disabled = true;
        await this.scan(root.querySelector("select").value);
        this.render();
      } else {
        // Names and identifiers only: no text from the books leaves the world.
        await game.clipboard.copyPlainText(
          [
            `ARC ${game.modules.get(ID).version} | ${this.pack}`,
            ...Object.keys(LEVELS).map(
              k =>
                `${k}: ${this.rows
                  .filter(r => r.level === k)
                  .map(r => r.identifier)
                  .join(", ")}`
            )
          ].join("\n")
        );
        ui.notifications.info("Report copied.");
      }
    });
    return root;
  }
  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }
  async scan(id) {
    this.pack = id;
    const items = await game.packs.get(id).getDocuments({ type__in: ["feat", "spell"] });
    this.rows = items
      .map(item => ({ name: item.name, identifier: identifierOf(item), level: judge(item) ?? "manual" }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}
export { book };
