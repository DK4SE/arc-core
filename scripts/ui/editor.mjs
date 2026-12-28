/** Rules on an item: pick a feature it behaves like, or build rules from the same blocks the module uses. */
import { ID, book, esc } from "../shared.mjs";
import { MOMENTS, HOLDERS, LIMITS, ACTIONS, problems } from "../engine/rules.mjs";
import { CONDITIONS } from "../engine/conditions.mjs";
import { rulesFor } from "../foundry/candidates.mjs";
import { RECIPES, build } from "../content/recipes.mjs";

const HOLDER_LABELS = {
  item: "The creature that has this item",
  effect: "The creature under its effect",
  concentration: "The caster, while concentrating",
  mark: "The caster, against its marked target",
  use: "This item, when it is used",
  aura: "Allies near the creature that has it",
  zone: "Creatures in its area",
  mastery: "The wielder of a weapon with this mastery",
  everyone: "Every creature, always"
};
const words = key =>
  key
    .replace(/([A-Z0-9]+)/g, " $1")
    .toLowerCase()
    .replace(/^./, c => c.toUpperCase());
const options = (map, chosen, blank) =>
  `${blank ? `<option value="">${blank}</option>` : ""}${Object.entries(map)
    .map(([k, l]) => `<option value="${esc(k)}" ${k === chosen ? "selected" : ""}>${esc(l)}</option>`)
    .join("")}`;
const HINTS = {
  boolean: "yes or no",
  number: "a number",
  list: "comma-separated",
  statuses: "poisoned, prone…",
  identifier: "feature-name",
  formula: "1d6 + @prof",
  damage: "1d6 fire",
  size: "tiny, sm, med, lg, huge, grg",
  object: "JSON",
  text: "text"
};

export function parseValue(type, text) {
  const t = String(text).trim();
  if (type === "boolean") return !/^(no|false|0)$/i.test(t);
  if (type === "number") return Number(t);
  if (["list", "statuses", "identifier"].includes(type))
    return t
      .split(",")
      .map(s => s.trim())
      .filter(Boolean);
  if (type === "damage") {
    const m = /^(.*\S)\s+([a-z]+)$/i.exec(t);
    return m ? { formula: m[1], type: m[2].toLowerCase() } : { formula: t, type: "weapon" };
  }
  if (type === "object") return t ? JSON.parse(t) : {};
  return t;
}
export function showValue(type, v) {
  if (type === "boolean") return v ? "yes" : "no";
  if (type === "damage" && v?.formula) return `${v.formula} ${v.type}`;
  if (Array.isArray(v) && v.every(x => typeof x !== "object")) return v.join(", ");
  return typeof v === "object" ? JSON.stringify(v) : String(v ?? "");
}
const simple = rule =>
  !Object.keys(rule.if ?? {}).some(k => ["any", "all", "not"].includes(k)) && !Array.isArray(rule.do?.addDamage);

const Base = foundry.applications.api.ApplicationV2;
export class RuleEditor extends Base {
  constructor(item, options = {}) {
    super({ ...options, id: `arc-rules-${item.uuid.replace(/\W/g, "-")}` });
    this.item = item;
    this.like = item.flags?.[ID]?.behavesLike ?? "";
    this.rules = foundry.utils.deepClone(item.flags?.[ID]?.rules ?? []);
    this.custom = Array.isArray(item.flags?.[ID]?.rules);
  }
  static DEFAULT_OPTIONS = {
    classes: ["arc-core", "arc-editor"],
    window: { title: "ARC rules", icon: "arc-sign", resizable: true },
    position: { width: 620, height: "auto" }
  };
  get title() {
    return `Rules: ${this.item.name}`;
  }

  async _renderHTML() {
    const now = rulesFor(this.item),
      root = document.createElement("div");
    root.className = "arc-editor-body";
    root.innerHTML = `
      <p class="hint">${now.from ? `Now using ${now.rules.length} rule${now.rules.length === 1 ? "" : "s"} from: <strong>${esc(book.cite(now.from, now.from))}</strong>.` : "No special rule. Its own attack, save, damage and effects are still resolved."}</p>
      <div class="form-group"><label for="${this.id}-like">Behaves like</label><input id="${this.id}-like" name="like" list="${this.id}-list" value="${esc(this.like)}" placeholder="sneak-attack, hold-person…">
        <datalist id="${this.id}-list">${book.identifiers
          .sort()
          .map(i => `<option value="${esc(i)}">`)
          .join("")}</datalist></div>
      <label class="arc-check"><input type="checkbox" name="custom" ${this.custom ? "checked" : ""}> Write my own rules for this item</label>
      <div class="arc-rules" ${this.custom ? "" : "hidden"}>${this.rules.map((r, i) => this.row(r, i)).join("")}
        <div class="form-group"><label for="${this.id}-recipe">Start from</label><select id="${this.id}-recipe" name="recipe">${options(
          Object.fromEntries(Object.entries(RECIPES).map(([id, r]) => [id, r.label])),
          ""
        )}</select><button type="button" data-do="add"><i class="fa-solid fa-plus" inert></i> Add rule</button></div></div>
      <p class="arc-problem" role="alert" hidden></p>
      <footer class="form-footer"><button type="button" data-do="save"><i class="fa-solid fa-floppy-disk" inert></i> Save</button></footer>`;
    root.addEventListener("click", e => this.click(e));
    root.addEventListener("change", e => {
      if (e.target.name === "custom") {
        this.read(root, true);
        this.custom = e.target.checked;
        this.render();
      }
    });
    return root;
  }
  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  row(rule, i) {
    if (!simple(rule))
      return `<fieldset data-rule="${i}" data-json><legend>Rule ${i + 1} (advanced)</legend><textarea name="json" rows="7" spellcheck="false">${esc(JSON.stringify(rule, null, 2))}</textarea>${this.remove(i)}</fieldset>`;
    const pairs = (group, defs, data) =>
      `${Object.entries(data ?? {})
        .map(([k, v]) => this.pair(group, defs, k, v))
        .join(
          ""
        )}<button type="button" data-do="more" data-group="${group}" data-rule-index="${i}"><i class="fa-solid fa-plus" inert></i> ${group === "if" ? "Condition" : "Action"}</button>`;
    return `<fieldset data-rule="${i}"><legend>Rule ${i + 1}</legend>
      <div class="form-group"><label>When it</label><select name="when">${options(MOMENTS, rule.when)}</select></div>
      <div class="form-group"><label>Applies to</label><select name="holder">${options(HOLDER_LABELS, rule.holder ?? "item")}</select></div>
      <div class="arc-pairs"><strong>If</strong>${pairs("if", CONDITIONS, rule.if)}</div>
      <div class="arc-pairs"><strong>Do</strong>${pairs("do", ACTIONS, rule.do)}</div>
      <div class="form-group"><label>Limit</label><select name="limit">${options({ turn: "Once per turn", ownTurn: "Once on each of your turns", target: "Once per turn for each target" }, rule.limit, "No limit")}</select></div>
      <div class="form-group"><label>Costs</label><select name="cost">${options({ reaction: "Reaction", bonus: "Bonus Action" }, rule.cost, "Nothing")}</select></div>
      <label class="arc-check"><input type="checkbox" name="ask" ${rule.ask ? "checked" : ""}> Ask before using it</label>
      <label class="arc-check"><input type="checkbox" name="uses" ${rule.spend?.uses ? "checked" : ""}> Spend one use of this item</label>${this.remove(i)}</fieldset>`;
  }
  remove(i) {
    return `<button type="button" class="arc-remove" data-do="remove" data-rule-index="${i}"><i class="fa-solid fa-trash" inert></i> Remove rule</button>`;
  }
  pair(group, defs, key, value) {
    const names = Object.fromEntries(Object.keys(defs).map(k => [k, words(k)])),
      type = group === "if" ? CONDITIONS[key]?.type : ACTIONS[key];
    return `<div class="arc-pair" data-group="${group}"><select name="key" aria-label="${group === "if" ? "Condition" : "Action"}">${options(names, key)}</select><input name="value" aria-label="Value" value="${esc(showValue(type, value))}" placeholder="${esc(HINTS[type] ?? "")}"><button type="button" data-do="drop" aria-label="Remove"><i class="fa-solid fa-xmark" inert></i></button></div>`;
  }
  /** Read the form back into rules. With `quiet`, half-typed values are kept as they are. */
  read(root, quiet = false) {
    this.like = root.querySelector("[name=like]").value.trim();
    const kept = this.rules;
    this.rules = [...root.querySelectorAll("fieldset[data-rule]")].map(f => {
      const old = kept[Number(f.dataset.rule)] ?? {};
      try {
        if ("json" in f.dataset) return JSON.parse(f.querySelector("textarea").value);
        const get = n => f.querySelector(`[name=${n}]`),
          rule = { when: get("when").value };
        if (get("holder").value !== "item") rule.holder = get("holder").value;
        for (const group of ["if", "do"])
          for (const p of f.querySelectorAll(`.arc-pair[data-group=${group}]`)) {
            const key = p.querySelector("[name=key]").value,
              type = group === "if" ? CONDITIONS[key].type : ACTIONS[key];
            (rule[group] ??= {})[key] = parseValue(type, p.querySelector("[name=value]").value);
          }
        rule.do ??= {};
        for (const k of ["limit", "cost"]) if (get(k).value) rule[k] = get(k).value;
        if (get("ask").checked) rule.ask = true;
        if (get("uses").checked) rule.spend = { uses: true };
        else if (old.spend && !old.spend.uses) rule.spend = old.spend;
        for (const k of ["radius", "label"]) if (old[k] !== undefined) rule[k] = old[k];
        return rule;
      } catch (err) {
        if (quiet) return old;
        throw err;
      }
    });
  }
  async click(event) {
    const b = event.target.closest("[data-do]");
    if (!b) return;
    const root = event.currentTarget,
      i = Number(b.dataset.ruleIndex);
    if (b.dataset.do === "drop") return b.closest(".arc-pair").remove();
    if (b.dataset.do === "save") return this.save(root);
    this.read(root, true);
    if (b.dataset.do === "add") this.rules.push(build(root.querySelector("[name=recipe]").value));
    if (b.dataset.do === "remove") this.rules.splice(i, 1);
    if (b.dataset.do === "more") {
      const g = b.dataset.group,
        defs = g === "if" ? CONDITIONS : ACTIONS,
        group = (this.rules[i][g] ??= {}),
        key = Object.keys(defs).find(k => !(k in group));
      if (key) group[key] = true;
    }
    this.render();
  }
  async save(root) {
    const alert = root.querySelector(".arc-problem"),
      say = text => {
        alert.textContent = text;
        alert.hidden = false;
      };
    try {
      this.read(root);
    } catch (err) {
      return say(`A value is not valid: ${err.message}`);
    }
    if (this.like && !book.has(this.like))
      return say(`"${this.like}" is not in the rule book. Pick a name from the list.`);
    if (this.custom)
      for (const [i, r] of this.rules.entries()) {
        const bad = problems(r);
        if (bad.length) return say(`Rule ${i + 1}: ${bad.join("; ")}.`);
      }
    // Unset first: Foundry merges flags, so removed keys would come back.
    await this.item.unsetFlag(ID, "rules");
    await this.item.unsetFlag(ID, "behavesLike");
    if (this.custom) await this.item.setFlag(ID, "rules", this.rules);
    if (this.like) await this.item.setFlag(ID, "behavesLike", this.like);
    ui.notifications.info(`Rules saved on ${this.item.name}.`);
    this.close();
  }
}
export { HOLDERS, LIMITS };
