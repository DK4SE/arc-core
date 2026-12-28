/**
 * The settings window: every setting in tabs, and a switch for each mechanic of the rule book.
 * Nothing is saved until Save. Players see only what is theirs to decide.
 */
import { ID, book, esc, setting } from "../shared.mjs";
import { LEVELS, SETTINGS, TABS, TABLE, defaultOf, valid } from "../settings-data.mjs";
import { followLevel, level } from "../levels.mjs";
import { levelCards } from "./level-cards.mjs";
import { interfaces } from "./interfaces.mjs";
import { GROUPS, groupOf, nameOf } from "../content/groups.mjs";
import { bugReport } from "../diagnostics.mjs";

/** How a mechanic behaves, in a word or two. */
function manner(rules) {
  if (rules.some(r => r.cost === "reaction")) return "Reaction";
  if (rules.some(r => r.cost === "bonus")) return "Bonus Action";
  return rules.some(r => r.ask) ? "Asks first" : "Automatic";
}
const plain = text =>
  String(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "");
const icon = name => `<i class="fa-solid fa-${name}" inert></i>`;
/** Few and short: all of them side by side. */
const SHORT = 34;
const same = (a, b) => a.size === b.size && [...a].every(x => b.has(x));

const Base = foundry.applications.api.ApplicationV2;
/** What a page is called for who looks at it. */
const about = tab => (!game.user.isGM && TABS[tab][3]) || TABS[tab];
export class SettingsPanel extends Base {
  static DEFAULT_OPTIONS = {
    id: "arc-settings",
    classes: ["arc-core", "arc-settings"],
    window: { title: "ARC settings", icon: "fa-solid fa-sliders", resizable: true },
    position: { width: 860, height: 700 }
  };
  /** One window: what is not saved yet stays when it is asked for again. */
  static open() {
    const now = foundry.applications.instances?.get("arc-settings");
    if (!now) return new SettingsPanel().render(true);
    now.bringToFront();
    return now;
  }
  /** The GM chose a level, or decided something for everyone, while this window was open. What is not saved yet stays. */
  static tableChanged() {
    const now = foundry.applications.instances?.get("arc-settings");
    if (now?.root && !game.user.isGM) now.obey();
  }
  /** A level was chosen in the welcome window. Choices that are not saved yet are not thrown away. */
  static levelChosen() {
    const now = foundry.applications.instances?.get("arc-settings");
    if (now?.root && !now.changes()) now.render();
  }
  tab = null;
  query = "";
  onlyChanged = false;

  /** The settings this person may change. */
  get keys() {
    const gm = game.user.isGM;
    return Object.keys(SETTINGS).filter(k => gm || (SETTINGS[k].scope === "client" && !SETTINGS[k].gmOnly));
  }
  /** What is saved now, copied to be edited. */
  load() {
    this.own = Object.fromEntries(this.keys.map(k => [k, game.settings.get(ID, k)]));
    this.level = this.savedLevel = level();
    const table = this.tableNow();
    this.saved = { ...this.own, ...table };
    this.savedHeld = new Set(Object.keys(table));
    this.held = new Set(this.savedHeld);
    this.savedOff = new Set(game.settings.get(ID, "disabled"));
    this.values = { ...this.saved };
    this.off = new Set(this.savedOff);
  }

  /** What the GM decided for everyone, as far as this version knows it. */
  tableNow() {
    const kept = setting("table") ?? {};
    return Object.fromEntries(TABLE.filter(k => valid(k, kept[k]) !== undefined).map(k => [k, kept[k]]));
  }
  /** How a setting comes with the level that is chosen in this window. */
  comes = key => defaultOf(key, this.level);
  /** On a player's screen: take over what the GM decided, and give back what is free again. */
  obey() {
    const table = this.tableNow();
    this.level = this.savedLevel = level();
    // What was never chosen follows the level.
    for (const k of this.keys) {
      const own = game.settings.get(ID, k);
      if (this.values[k] === this.own[k]) this.values[k] = own;
      this.own[k] = this.saved[k] = own;
    }
    for (const k of TABLE) {
      if (k in table) this.values[k] = table[k];
      else if (this.held.has(k)) this.values[k] = this.own[k];
      this.saved[k] = table[k] ?? this.own[k];
    }
    this.savedHeld = new Set(Object.keys(table));
    this.held = new Set(this.savedHeld);
    this.refresh();
  }
  /** Decided by the GM, and this is a player. */
  shut = key => this.held.has(key) && !game.user.isGM;

  async _renderHTML() {
    this.load();
    const gm = game.user.isGM,
      tabs = Object.keys(TABS).filter(t => (t === "mechanics" ? gm : this.keys.some(k => SETTINGS[k].tab === t))),
      root = document.createElement("div");
    this.tab = tabs.includes(this.tab) ? this.tab : tabs[0];
    root.className = "arc-panel arc-sided";
    root.innerHTML = `
      <header>
        <label class="arc-find">${icon("magnifying-glass")}<input type="search" data-find placeholder="${gm ? "Search every tab: settings, spells, feats, features" : "Search"}" aria-label="Search" value="${esc(this.query)}"></label>
        <label class="arc-only"><input type="checkbox" data-only ${this.onlyChanged ? "checked" : ""}> Only what I changed</label>
      </header>
      <nav role="tablist">${tabs
        .map(
          t =>
            `<button type="button" role="tab" data-tab="${t}" title="${about(t)[0]}">${icon(about(t)[1])}<span>${about(t)[0]}</span><b data-count="${t}"></b></button>`
        )
        .join("")}</nav>
      <main>${tabs.map(t => this.page(t)).join("")}<p class="arc-none" hidden>Nothing found.</p></main>
      <footer>
        ${
          gm
            ? `<button type="button" data-do="export" title="Save these settings to a file">${icon("file-export")} Export</button>
        <button type="button" data-do="import" title="Read settings from a file">${icon("file-import")} Import</button>`
            : ""
        }
        <button type="button" data-do="defaults" title="Back to what the level sets, and every spell and feature on">${icon("rotate-left")} Undo my changes</button>
        <button type="button" data-do="bug" title="Tell the author what went wrong, on GitHub">${icon("bug")} Report a bug</button>
        <span class="arc-pending" role="status"></span>
        <button type="button" data-do="save" class="arc-save">${icon("floppy-disk")} Save</button>
      </footer>`;
    root.addEventListener("click", e => this.click(e));
    root.addEventListener("input", e => this.input(e));
    this.root = root;
    this.refresh();
    this.filter();
    return root;
  }
  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  bug = bugReport;

  /* What it looks like */

  page(tab) {
    const rows = tab === "mechanics" ? this.mechanics() : this.groups(tab);
    return `<section role="tabpanel" data-page="${tab}"><h2>${about(tab)[0]}</h2><p class="hint">${about(tab)[2]}</p>${rows}${tab === "start" ? this.levels() + this.faces() : ""}</section>`;
  }
  /** The settings of a tab, under a title for each group. */
  groups(tab) {
    const keys = this.keys.filter(k => SETTINGS[k].tab === tab);
    return [...new Set(keys.map(k => SETTINGS[k].group))]
      .map(
        g =>
          `<div class="arc-group">${g ? `<h3>${esc(g)}</h3>` : ""}${keys
            .filter(k => SETTINGS[k].group === g)
            .map(k => this.row(k))
            .join("")}</div>`
      )
      .join("");
  }

  /** The interface in use, which is another module and may be missing. */
  faces() {
    const all = interfaces(),
      known = all.map(
        f =>
          `<div><span>${icon("window-maximize")} <strong>${esc(f.title)}</strong> draws the interface.</span>${
            f.open ? `<button type="button" data-face="${esc(f.id)}">${icon("gear")} Its settings</button>` : ""
          }</div>`
      ),
      none = `<div><span>${icon("window-maximize")} No interface is active: ARC works from the sheet and the map. The module <strong>ARC – UI</strong> adds an action bar, portraits and the turn order.</span></div>`;
    return `<div class="arc-faces">${known.join("") || none}</div>`;
  }
  levels() {
    if (!game.user.isGM) return "";
    return `<div class="arc-group"><h3>Level of automation</h3>${levelCards(this.level)}
      <p class="hint" data-apart></p></div>`;
  }
  row(key) {
    const s = SETTINGS[key],
      id = `arc-set-${key}`,
      mine = s.scope === "client" ? `<em data-whose="${key}"></em>` : "",
      lock =
        s.table && game.user.isGM
          ? `<button type="button" class="arc-lock" data-hold="${key}" aria-label="The same for the whole table">${icon("lock-open")}</button>`
          : "<span></span>";
    return `<div class="arc-row ${s.needs ? "under" : ""}" data-row="${key}" data-text="${esc(plain(`${s.name} ${s.hint}`))}">
      <label for="${id}" id="${id}-name"><strong>${esc(s.name)}${mine}</strong><small id="${id}-hint">${esc(s.hint)}</small></label>
      <button type="button" class="arc-undo" data-reset="${key}" aria-label="As the level has it" title="As the level has it">${icon("rotate-left")}</button>
      ${lock}
      ${this.control(key, id, s)}</div>`;
  }
  control(key, id, { type, choices, range }) {
    const attrs = `id="${id}" data-key="${key}" aria-describedby="${id}-hint"`;
    if (type === Boolean) return `<input type="checkbox" class="arc-switch" role="switch" ${attrs}>`;
    if (choices && Object.keys(choices).length < 4 && Object.values(choices).join("").length <= SHORT)
      return `<span class="arc-pick" role="radiogroup" aria-labelledby="${id}-name">${Object.entries(choices)
        .map(
          ([v, label]) =>
            `<label><input type="radio" name="${id}" value="${esc(v)}" data-key="${key}"><span>${esc(label)}</span></label>`
        )
        .join("")}</span>`;
    if (choices)
      return `<select ${attrs}>${Object.entries(choices)
        .map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`)
        .join("")}</select>`;
    const { min, max, step } = range;
    return `<span class="arc-range"><input type="range" min="${min}" max="${max}" step="${step}" ${attrs}><output></output></span>`;
  }
  mechanics() {
    const groups = new Map(GROUPS.map(g => [g, []]));
    for (const entry of book.entries) groups.get(groupOf(entry)).push({ ...entry, name: nameOf(entry) });
    return `<p class="hint">Switched off, a mechanic has no special rule: the item's own attack, save, damage and effects still work.</p>${[
      ...groups
    ]
      .filter(([, list]) => list.length)
      .map(
        ([
          group,
          list
        ]) => `<details data-group="${esc(group)}"><summary><strong>${esc(group)}</strong><span data-tally></span>
        <button type="button" data-all="on">All on</button><button type="button" data-all="off">All off</button></summary>
        <div class="arc-grid">${list
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(m => this.mechanic(m, group))
          .join("")}</div></details>`
      )
      .join("")}`;
  }
  mechanic({ id, name, rules }, group) {
    const how = manner(rules);
    return `<label class="arc-mechanic" data-text="${esc(plain(`${name} ${group} ${how}`))}">
      <input type="checkbox" class="arc-switch" role="switch" data-mechanic="${esc(id)}"><span>${esc(name)}</span><small>${how}</small></label>`;
  }

  /* Keeping what is on screen true, without drawing it again */

  refresh() {
    const { root } = this,
      changed = this.changes();
    for (const el of root.querySelectorAll("[data-key]")) {
      const value = this.values[el.dataset.key];
      if (el.type === "checkbox") el.checked = value;
      else if (el.type === "radio") el.checked = el.value === value;
      else el.value = value;
      if (el.type === "range") {
        const { unit, zero } = SETTINGS[el.dataset.key].range;
        el.nextElementSibling.textContent = zero && !value ? zero : `${value}${unit}`;
      }
      const { needs } = SETTINGS[el.dataset.key],
        idle = !!needs && this.values[needs] === false;
      el.disabled = this.shut(el.dataset.key) || idle;
      const row = el.closest(".arc-row");
      row.classList.toggle("changed", value !== this.comes(el.dataset.key));
      row.classList.toggle("shut", el.disabled);
    }
    this.refreshLocks();
    for (const el of root.querySelectorAll("[data-mechanic]")) el.checked = !this.off.has(el.dataset.mechanic);
    for (const box of root.querySelectorAll("[data-group]")) {
      const all = [...box.querySelectorAll("[data-mechanic]")],
        on = all.filter(el => el.checked).length;
      box.querySelector("[data-tally]").textContent = on === all.length ? `${on}` : `${on} of ${all.length} on`;
      box.classList.toggle("changed", on < all.length);
    }
    for (const b of root.querySelectorAll("[data-level]")) {
      b.classList.toggle("active", b.dataset.level === this.level);
      b.setAttribute("aria-pressed", String(b.dataset.level === this.level));
    }
    for (const b of root.querySelectorAll("[data-tab]"))
      b.classList.toggle("has-changes", !!root.querySelector(`[data-page="${b.dataset.tab}"] .changed`));
    const apart = this.apart().length,
      about = root.querySelector("[data-apart]");
    if (about)
      about.textContent = apart
        ? `${LEVELS[this.level].name}, with ${apart} ${apart === 1 ? "setting" : "settings"} of your own. "Only what I changed" shows them.`
        : `Everything is as ${LEVELS[this.level].name} has it.`;
    root.querySelector(".arc-pending").textContent = changed
      ? `${changed} unsaved ${changed === 1 ? "change" : "changes"}`
      : "";
    root.querySelector("[data-do=save]").disabled = !changed;
  }
  refreshLocks() {
    const gm = game.user.isGM;
    for (const el of this.root.querySelectorAll("[data-whose]")) {
      const held = this.held.has(el.dataset.whose);
      el.textContent = gm ? (held ? "For the whole table" : "Only for you") : held ? "Decided by the GM" : "";
    }
    for (const b of this.root.querySelectorAll("[data-hold]")) {
      const held = this.held.has(b.dataset.hold);
      b.setAttribute("aria-pressed", String(held));
      b.title = held ? "Let each person choose again" : "The same for the whole table: nobody else can change it";
      b.innerHTML = icon(held ? "lock" : "lock-open");
    }
  }
  changes() {
    const toggled = [...this.off].filter(id => !this.savedOff.has(id)).length,
      back = [...this.savedOff].filter(id => !this.off.has(id)).length;
    return this.keys.filter(k => this.differs(k)).length + toggled + back + (this.level !== this.savedLevel);
  }
  differs = k => this.values[k] !== this.saved[k] || this.held.has(k) !== this.savedHeld.has(k);
  /** Searching looks through every tab at once. */
  filter() {
    const { root } = this,
      words = plain(this.query).split(/\s+/).filter(Boolean),
      looking = words.length > 0 || this.onlyChanged,
      found = {};
    const fits = (el, differs) => words.every(w => el.dataset.text.includes(w)) && (!this.onlyChanged || differs);
    for (const page of root.querySelectorAll("[data-page]")) {
      const tab = page.dataset.page;
      let shown = 0;
      for (const el of page.querySelectorAll(".arc-row, .arc-mechanic")) {
        const box = el.querySelector("[data-mechanic]"),
          ok = fits(el, box ? !box.checked : el.classList.contains("changed"));
        el.hidden = !ok;
        shown += ok;
      }
      for (const group of page.querySelectorAll("details")) {
        group.hidden = !group.querySelector(".arc-mechanic:not([hidden])");
        if (looking) group.open = !group.hidden;
        else if (this.looking) group.open = false;
      }
      found[tab] = shown;
      page.hidden = looking ? !shown : tab !== this.tab;
      for (const group of page.querySelectorAll(".arc-group"))
        group.hidden = looking && !group.querySelector(".arc-row:not([hidden])");
    }
    for (const b of root.querySelectorAll("[data-tab]")) {
      const { tab } = b.dataset;
      b.classList.toggle("active", !looking && tab === this.tab);
      b.setAttribute("aria-selected", String(!looking && tab === this.tab));
      b.querySelector("b").textContent = looking ? found[tab] || "" : "";
    }
    root.classList.toggle("looking", looking);
    root.querySelector(".arc-none").hidden = !looking || Object.values(found).some(Boolean);
    this.looking = looking;
  }

  /* What a click does */

  input({ target }) {
    if ("find" in target.dataset) this.query = target.value;
    else if ("only" in target.dataset) this.onlyChanged = target.checked;
    else if (target.dataset.mechanic) this.toggle([target.dataset.mechanic], target.checked);
    else if (target.dataset.key) {
      const { type } = SETTINGS[target.dataset.key];
      this.values[target.dataset.key] = type === Boolean ? target.checked : type(target.value);
    } else return;
    this.refresh();
    // Not after a switch: it must not vanish from under the mouse.
    if ("find" in target.dataset || "only" in target.dataset) this.filter();
  }
  toggle(ids, on) {
    for (const id of ids)
      if (on) this.off.delete(id);
      else this.off.add(id);
  }
  click(event) {
    const b = event.target.closest("button");
    if (!b) return;
    const { tab, level: id, reset, all, face, hold } = b.dataset;
    if (face)
      return void interfaces()
        .find(f => f.id === face)
        ?.open?.();
    if (tab) {
      Object.assign(this, { tab, query: "", onlyChanged: false });
      this.root.querySelector("[data-find]").value = "";
      this.root.querySelector("[data-only]").checked = false;
      this.root.querySelector("main").scrollTop = 0;
      this.filter();
    } else if (id) this.choose(id);
    else if (reset) this.values[reset] = this.comes(reset);
    else if (hold) this.hold(hold);
    else if (all) {
      // Inside a summary: do not open or close the group.
      event.preventDefault();
      const shown = b.closest("details").querySelectorAll(".arc-mechanic:not([hidden]) [data-mechanic]");
      this.toggle(
        [...shown].map(el => el.dataset.mechanic),
        all === "on"
      );
    } else if (b.dataset.do) return this[b.dataset.do]();
    this.refresh();
  }
  /** The value shown becomes everyone's. Let go, the GM's own choice is back too. */
  hold(key) {
    if (this.held.delete(key)) this.values[key] = this.own[key];
    else this.held.add(key);
  }
  /** Everything that a level decides. House rules, and what is locked for the table, stay. */
  choose(id) {
    this.level = id;
    for (const k of this.keys) if (SETTINGS[k].levels && !this.held.has(k)) this.values[k] = this.comes(k);
  }
  /** What is not as the level has it. */
  apart = () => this.keys.filter(k => this.values[k] !== this.comes(k));
  /** Back to what the level sets, mechanics included. Still needs Save. */
  defaults() {
    for (const k of this.keys) if (!this.shut(k)) this.values[k] = this.comes(k);
    if (game.user.isGM) {
      this.off = new Set();
      this.held = new Set();
    }
    this.refresh();
  }

  async save() {
    const gm = game.user.isGM;
    if (gm && this.level !== this.savedLevel) {
      await game.settings.set(ID, "level", this.level);
      followLevel(this.level);
    }
    if (gm && TABLE.some(k => this.differs(k) && (this.held.has(k) || this.savedHeld.has(k))))
      await game.settings.set(ID, "table", Object.fromEntries([...this.held].map(k => [k, this.values[k]])));
    // What the table has does not write over anybody's own choice.
    for (const k of this.keys) {
      // Asked again: another level may have changed it already.
      this.own[k] = game.settings.get(ID, k);
      if (this.held.has(k) || this.values[k] === this.own[k]) continue;
      await game.settings.set(ID, k, this.values[k]);
      this.own[k] = this.values[k];
    }
    if (gm && !same(this.off, this.savedOff)) await game.settings.set(ID, "disabled", [...this.off].sort());
    ui.notifications.info("ARC settings saved.");
    this.savedLevel = this.level;
    this.saved = { ...this.values };
    this.savedHeld = new Set(this.held);
    this.savedOff = new Set(this.off);
    this.refresh();
  }
  export() {
    const data = {
      module: ID,
      version: game.modules.get(ID).version,
      level: this.level,
      settings: this.values,
      table: [...this.held].sort(),
      disabled: [...this.off].sort()
    };
    foundry.utils.saveDataToFile(JSON.stringify(data, null, 2), "application/json", "arc-core-settings.json");
  }
  import() {
    const file = Object.assign(document.createElement("input"), { type: "file", accept: ".json,application/json" });
    file.addEventListener("change", async () => {
      try {
        this.read(JSON.parse(await file.files[0].text()));
      } catch (err) {
        ui.notifications.error(`ARC could not read that file: ${err.message}`);
      }
    });
    file.click();
  }
  /** Only what fits is taken; the rest of the file is ignored. */
  read(data) {
    if (data?.module !== ID) throw new Error("it is not an ARC settings file.");
    if (Object.hasOwn(LEVELS, data.level)) this.level = data.level;
    for (const k of this.keys) this.values[k] = valid(k, data.settings?.[k]) ?? this.values[k];
    if (Array.isArray(data.table)) this.held = new Set(TABLE.filter(k => data.table.includes(k)));
    if (Array.isArray(data.disabled)) this.off = new Set(data.disabled.filter(id => typeof id === "string"));
    this.refresh();
    ui.notifications.info("Settings read from the file. Press Save to keep them.");
  }
}
