/** "What did it do, and why?": the last actions of this screen, rule by rule. Nothing here is saved or sent. */
import { esc, executor } from "../shared.mjs";
import { withoutNames } from "../diagnostics.mjs";
import { REASONS, metrics } from "../engine/trace.mjs";

const TONES = {
  applied: "hit",
  eligible: "guard",
  skipped: "warn",
  blocked: "warn",
  failed: "hurt",
  unsupported: "hurt"
};
const icon = name => `<i class="fa-solid fa-${name}" inert></i>`;
const ms = n => (n < 1000 ? `${Math.round(n)} ms` : `${(n / 1000).toFixed(1)} s`);

const Base = foundry.applications.api.ApplicationV2;
export class TracePanel extends Base {
  static DEFAULT_OPTIONS = {
    id: "arc-trace",
    classes: ["arc-core", "arc-trace"],
    window: { title: "What happened, and why", icon: "fa-solid fa-timeline", resizable: true },
    position: { width: 760, height: 620 }
  };
  static open(id = null) {
    const panel = foundry.applications.instances?.get("arc-trace") ?? new TracePanel();
    if (id) panel.chosen = id;
    return panel.render(true);
  }
  chosen = null;
  /** Rules that were looked at and left out are many, so they wait for a click. */
  everything = false;

  async _renderHTML() {
    const { traces } = executor,
      trace = traces.find(t => t.id === this.chosen) ?? traces[0],
      root = document.createElement("div");
    root.className = "arc-trace-body";
    root.innerHTML = traces.length
      ? `<nav aria-label="Actions">${traces.map(t => this.entry(t, t === trace)).join("")}</nav><main>${this.page(trace)}</main>`
      : `<p class="hint">Nothing has happened on this screen since it was loaded.</p>`;
    root.addEventListener("click", event => this.click(event, trace));
    return root;
  }
  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }
  entry(t, now) {
    const time = new Date(t.at).toTimeString().slice(0, 8);
    return `<button type="button" data-trace="${esc(t.id)}" ${now ? 'aria-current="true"' : ""}>
      <strong>${esc(t.title ?? t.kind)}</strong><small>${time} · ${esc(t.status)}</small></button>`;
  }
  page(trace) {
    const { counts, entries, times, own, before, waited, dropped } = trace,
      shown = entries.filter(e => this.everything || e.status !== "discarded"),
      stages = Object.entries(times).sort((a, b) => b[1] - a[1]);
    const chips = Object.entries(counts)
      .filter(([, n]) => n)
      .map(([status, n]) => `<span data-tone="${TONES[status] ?? "plain"}">${n} ${esc(status)}</span>`)
      .join("");
    const children = executor.traces.filter(t => t !== trace && t.correlation === trace.correlation);
    return `<header><h3>${esc(trace.title ?? trace.kind)}</h3><div class="arc-chips">${chips || "<span>no rule was involved</span>"}</div></header>
      ${trace.error ? `<p class="arc-trace-error">${esc(trace.error)}</p>` : ""}
      <ul>${shown.map(lineHTML).join("") || "<li>Nothing but dnd5e's own roll.</li>"}</ul>
      ${dropped ? `<p class="hint">${dropped} more lines were not kept.</p>` : ""}
      ${children.length ? `<p class="hint">Part of the same: ${children.map(t => `<button type="button" class="arc-link" data-trace="${esc(t.id)}">${esc(t.title ?? t.kind)}</button>`).join(", ")}</p>` : ""}
      <details><summary>Time: ${ms(own)}${before > 200 ? `, after ${ms(before)} of dnd5e and placing the area` : ""}${waited ? `, and ${ms(waited)} waiting for answers` : ""}</summary>
        <ul>${stages.map(([stage, n]) => `<li>${esc(stage)}: ${ms(n)}</li>`).join("")}</ul></details>
      <footer><button type="button" data-do="all" aria-pressed="${this.everything}">${icon("filter")} ${this.everything ? "Hide" : "Show"} the ${counts.discarded} that did not apply</button>
        <button type="button" data-do="copy">${icon("copy")} Copy JSON</button>
        <button type="button" data-do="save">${icon("file-export")} Export all</button></footer>`;
  }
  async click(event, trace) {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.trace) this.chosen = button.dataset.trace;
    else if (button.dataset.do === "all") this.everything = !this.everything;
    else if (button.dataset.do === "copy") {
      await game.clipboard.copyPlainText(asText(trace));
      return void ui.notifications.info("Copied. Players and their characters have no names in it.");
    } else if (button.dataset.do === "save") {
      const all = asText({ metrics: metrics(executor.traces), traces: executor.traces });
      return void foundry.utils.saveDataToFile(all, "application/json", "arc-core-trace.json");
    }
    this.render();
  }
}
const asText = data => withoutNames(JSON.stringify(data, null, 2));
function lineHTML({ name, rule, when, who, word, executor: by, target, status, reason, detail, times }) {
  const about = [who, word ? `${word}${target ? ` → ${target}` : ""}` : null, `at "${when}"`, by].filter(Boolean),
    why = reason ? `<em>${esc(REASONS[reason] ?? reason)}${detail ? ` <code>${esc(detail)}</code>` : ""}</em>` : "";
  return `<li data-tone="${TONES[status] ?? "plain"}"><b>${esc(status)}</b><span><strong>${esc(name ?? rule)}</strong>${times > 1 ? ` ×${times}` : ""}
    <small>${esc(about.join(" · "))}</small>${why}</span></li>`;
}
