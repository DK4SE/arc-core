/** What ARC adds to windows that are not its own: walls, regions, and the rules button on items. */
import { listen } from "../entrance.mjs";
import { ID, esc, rootOf } from "../shared.mjs";
import { KINDS } from "../engine/terrain.mjs";
import { COVER_NAMES } from "../engine/cover.mjs";
import { RuleEditor } from "./editor.mjs";

const openRules = item => new RuleEditor(item).render(true);
const button = { label: "ARC rules", icon: "arc-sign" };

export function registerWindows() {
  listen("renderWallConfig", addWallFields);
  listen("renderRegionConfig", addTerrain);
  listen("renderSceneConfig", addSunlight);
  listen("dnd5e.getItemContextOptions", (item, options) => {
    if (item.isOwner)
      options.push({ ...button, name: button.label, onClick: () => openRules(item), callback: () => openRules(item) });
  });
  listen("getHeaderControlsItemSheet5e", (app, controls) => {
    if (app.document?.isOwner) controls.push({ ...button, action: "arcRules", onClick: () => openRules(app.document) });
  });
}

const row = (label, control) =>
  `<div class="form-group"><label>${label}</label><div class="form-fields">${control}</div></div>`;
const input = (name, value, type = "text", more = "") =>
  `<input type="${type}" name="flags.${ID}.${name}" value="${esc(value ?? "")}" ${more}>`;
const select = (name, value, choices) =>
  `<select name="flags.${ID}.${name}">${Object.entries(choices)
    .map(([k, text]) => `<option value="${k}" ${k === (value ?? "") ? "selected" : ""}>${esc(text)}</option>`)
    .join("")}</select>`;
const box = (className, legend, html) =>
  Object.assign(document.createElement("fieldset"), { className, innerHTML: `<legend>${legend}</legend>${html}` });

/** The lock's DCs, and how much a low wall covers, on Foundry's own wall window. */
function addWallFields(app, html) {
  const root = rootOf(html),
    wall = app.document;
  if (!game.user.isGM || !wall || !root?.querySelector || root.querySelector(".arc-wall")) return;
  const { lock = {}, cover } = wall.flags?.[ID] ?? {},
    { half, threeQuarters } = COVER_NAMES,
    number = (name, label) => row(label, input(`lock.${name}`, lock[name], "number"));
  const cut = row(
      "A low wall or an arrow slit gives",
      select("cover", cover, { "": "Nothing special", half, threeQuarters })
    ),
    secret =
      wall.door === CONST.WALL_DOOR_TYPES.SECRET ? number("secret", "DC to notice (Search). Empty: never found") : "",
    locks = wall.door
      ? number("dc", "DC to pick (Sleight of Hand)") +
        number("force", "DC to force (Athletics)") +
        row("Name of the key item", input("lock.key", lock.key))
      : "";
  const place = root.querySelector("footer") ?? root.querySelector("form")?.lastElementChild;
  place?.before(box("arc-wall", "ARC", cut + secret + locks));
}

/** Nothing in Foundry says that a scene is outdoors by day, and some monsters suffer in sunlight. */
function addSunlight(app, html) {
  const root = rootOf(html),
    place = root?.querySelector?.(".tab[data-tab='environment']") ?? root?.querySelector?.(".tab[data-tab='basics']");
  if (!game.user.isGM || !place || root.querySelector(".arc-sunlight")) return;
  const now = app.document?.flags?.[ID]?.sunlight ? "checked" : "",
    said = "Bright light here is sunlight: for Sunlight Sensitivity and the like.";
  place.append(
    box(
      "arc-sunlight",
      "ARC",
      `${row("In sunlight", input("sunlight", "true", "checkbox", now))}<p class="hint">${said}</p>`
    )
  );
}

/** What a region means for the rules, on Foundry's own region window. */
function addTerrain(app, html) {
  const root = rootOf(html),
    region = app.document,
    place = root?.querySelector?.(".tab[data-tab='appearance'], .tab.region-appearance");
  if (!game.user.isGM || !place || root.querySelector(".arc-terrain")) return;
  const env = region.flags?.[ID]?.environment ?? {},
    names = (table, none) => ({
      ...(none ? { "": none } : {}),
      ...Object.fromEntries(Object.entries(table).map(([k, v]) => [k, v.label ?? k]))
    }),
    tick = (name, label) => row(label, input(`environment.${name}`, "true", "checkbox", env[name] ? "checked" : ""));
  const kinds = select("environment.kind", env.kind, { "": "Nothing special", ...KINDS });
  place.append(
    box(
      "arc-terrain",
      "ARC",
      row("This place is", kinds) +
        `<div class="arc-hazard">${[
          row("Damage", input("environment.formula", env.formula, "text", 'placeholder="2d6"')),
          row("Damage type", select("environment.type", env.type ?? "fire", names(CONFIG.DND5E.damageTypes))),
          tick("enter", "When entering"),
          tick("turnStart", "At the start of a turn there"),
          tick("turnEnd", "At the end of a turn there"),
          row("Saving throw", select("environment.ability", env.ability, names(CONFIG.DND5E.abilities, "None"))),
          row("DC", input("environment.dc", env.dc, "number")),
          tick("half", "Half damage on a success")
        ].join("")}</div>`
    )
  );
  const kind = place.querySelector(`[name="flags.${ID}.environment.kind"]`),
    hazard = place.querySelector(".arc-hazard"),
    show = () => (hazard.hidden = kind.value !== "hazard");
  kind.addEventListener("change", show);
  show();
}
