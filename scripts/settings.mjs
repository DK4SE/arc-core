/** Registers the settings. What they are is in settings-data.mjs; the window is ui/settings-panel.mjs. */
import { ID, book } from "./shared.mjs";
import { SETTINGS, defaultOf } from "./settings-data.mjs";
import { followLevel, level } from "./levels.mjs";
import { switched } from "./ui/api.mjs";
import { changed } from "./ui/session.mjs";
import { CoverageReport } from "./ui/coverage.mjs";
import { judgeAgain } from "./ui/seals.mjs";
import { SettingsPanel } from "./ui/settings-panel.mjs";
import { TracePanel } from "./ui/trace-panel.mjs";
import { Levels, Welcome } from "./ui/welcome.mjs";
import { WorldCheck } from "./ui/world-check.mjs";

export function registerSettings() {
  const again = () => {
    changed();
    SettingsPanel.tableChanged();
  };
  // First of all: what the others are by themselves depends on it.
  game.settings.register(ID, "level", {
    scope: "world",
    config: false,
    type: String,
    default: defaultOf("level"),
    onChange: id => {
      followLevel(id);
      again();
    }
  });
  for (const [key, { scope = "world", name, hint, type, choices, range }] of Object.entries(SETTINGS))
    game.settings.register(ID, key, {
      name,
      hint,
      type,
      scope,
      // Only in our own window: one place for everything.
      config: false,
      default: defaultOf(key, level()),
      ...(choices ? { choices } : {}),
      ...(range ? { range } : {}),
      ...(key === "enabled" ? { onChange: on => switched(on) } : {}),
      ...(["seals", "textReader"].includes(key) ? { onChange: judgeAgain } : {})
    });
  // Identifiers of the mechanics this world switched off.
  game.settings.register(ID, "disabled", {
    scope: "world",
    config: false,
    type: Array,
    default: defaultOf("disabled"),
    onChange: ids => {
      switchOff(ids);
      judgeAgain();
      changed();
    }
  });
  switchOff(game.settings.get(ID, "disabled"));
  // What the GM decided for everyone: { key: value }. Each person's own choice stays kept underneath.
  game.settings.register(ID, "table", {
    scope: "world",
    config: false,
    type: Object,
    default: defaultOf("table"),
    onChange: again
  });
  // What the engine learned from its own work on this computer.
  game.settings.register(ID, "lessons", { scope: "client", config: false, type: Object, default: {} });
  // Favourite conditions and effects, and the drawer of the menu: ui/kept.mjs.
  game.settings.register(ID, "kept", { scope: "client", config: false, type: Object, default: {} });
  // The version whose welcome window this person has seen in this world.
  game.settings.register(ID, "welcomed", {
    scope: "user",
    config: false,
    type: String,
    default: defaultOf("welcomed")
  });

  // Whose data under an old name is here already: world/heritage.mjs.
  game.settings.register(ID, "inherited", { scope: "world", config: false, type: Array, default: [] });

  registerMenus();
}
function registerMenus() {
  game.settings.registerMenu(ID, "welcome", {
    name: "Welcome",
    label: "How to begin",
    hint: "The first window, with the few things to know at the table.",
    icon: "fa-solid fa-dragon",
    type: Welcome,
    restricted: false
  });
  game.settings.registerMenu(ID, "levels", {
    name: "Level of automation",
    label: "Choose a level",
    hint: "Essentials, Assisted or Full, compared option by option.",
    icon: "fa-solid fa-bolt",
    type: Levels,
    restricted: true
  });

  game.settings.registerMenu(ID, "panel", {
    name: "Settings",
    label: "Open settings",
    hint: "Everything ARC does, and a switch for each spell, feat and class feature.",
    icon: "fa-solid fa-sliders",
    type: SettingsPanel,
    restricted: false
  });
  game.settings.registerMenu(ID, "trace", {
    name: "What happened, and why",
    label: "Open the trace",
    hint: "The last actions on this screen, rule by rule: what applied, what did not, and the reason.",
    icon: "fa-solid fa-timeline",
    type: TracePanel,
    restricted: false
  });
  game.settings.registerMenu(ID, "world", {
    name: "World check",
    label: "Check this world",
    hint: "Finds what other automation modules left behind and items without their mechanics. Repairs only what you tick, and keeps copies.",
    icon: "fa-solid fa-stethoscope",
    type: WorldCheck,
    restricted: true
  });
  game.settings.registerMenu(ID, "coverage", {
    name: "Coverage report",
    label: "Open report",
    hint: "See what is automated in your compendiums, and copy what is missing.",
    icon: "fa-solid fa-list-check",
    type: CoverageReport,
    restricted: true
  });
}
const switchOff = ids => {
  book.off = new Set(Array.isArray(ids) ? ids : []);
};
