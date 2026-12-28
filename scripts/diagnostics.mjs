/** Everything a bug report needs, as text, and the way to GitHub. The user reads it, and decides whether to send it. */
import { lessonsLearned } from "./foundry/learning.mjs";
import { ID, esc, executor, setting, trace, trailText } from "./shared.mjs";
import { KEPT, SETTINGS } from "./settings-data.mjs";

/** The last errors, kept apart so that later steps do not push them out. In memory only. */
const errors = [];
const remember = (where, err) => {
  errors.push(`${where}: ${err?.message ?? err}\n${(err?.stack ?? "").split("\n").slice(1, 6).join("\n")}`);
  if (errors.length > 10) errors.shift();
};

export function diagnostics() {
  const token = canvas.tokens?.controlled?.[0]?.document,
    combat = game.combat,
    grid = canvas.scene?.grid;
  const fighting = !!token && !!combat?.combatants?.some(c => c.tokenId === token.id);
  const about = {
    Versions: `Foundry ${game.version}, dnd5e ${game.system.version}, ARC ${game.modules.get(ID).version}`,
    User: game.user.isGM ? "GM" : "player",
    Settings: Object.keys({ ...KEPT, ...SETTINGS })
      .map(key => `${key}=${typeof setting(key) === "object" ? JSON.stringify(setting(key)) : setting(key)}`)
      .join(", "),
    Scene: `grid type ${grid?.type}, ${grid?.distance} ${grid?.units}`,
    Combat: combat?.started ? `round ${combat.round}, turn of ${combat.combatant?.name}` : "not started",
    "Under way":
      executor.running
        .map(a => `${a.item?.name ?? a.title ?? a.kind}: ${a.path}${a.paused ? ", waiting" : ""}`)
        .join("; ") || "nothing",
    Selected: token ? `${token.name}${fighting ? ", in the combat" : ""}` : "nothing",
    Modules: game.modules
      .filter(m => m.active)
      .map(m => `${m.id} ${m.version}`)
      .join(", ")
  };
  const lines = Object.entries(about).map(([name, text]) => `${name}: ${text}`);
  const learned = lessonsLearned().map(({ about, text }) => `${about}: ${text}`);
  const part = (title, list) => ["", `${title}:`, ...(list.length ? list : ["none"])];
  return withoutNames(
    [...lines, ...part("Worth a look", learned), ...part("Errors", errors), "", trailText()].join("\n")
  );
}
/** People, their characters and the world become "Player 1", "Character 1" and "(world)". */
export function withoutNames(text) {
  let players = 0,
    characters = 0;
  const known = [
    [game.world?.title, "(world)"],
    [game.world?.id, "(world)"],
    ...(game.users ?? []).map(u => [u.name, u.isGM ? "GM" : `Player ${++players}`]),
    // A token is often called by another name than its sheet.
    ...(game.actors ?? [])
      .filter(a => a.hasPlayerOwner)
      .flatMap(a => {
        const role = `Character ${++characters}`,
          tokens = (a.getActiveTokens?.(false, true) ?? []).map(t => t.name);
        return [...new Set([a.name, a.prototypeToken?.name, ...tokens])].map(name => [name, role]);
      })
  ].filter(([name]) => (name ?? "").trim().length > 1);
  // The longest first, so that "Ana Maria" does not become "Player 1 Maria".
  for (const [name, role] of known.sort((a, b) => b[0].length - a[0].length)) {
    const exact = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${exact}(?![\\p{L}\\p{N}])`, "gu"), role);
  }
  return text;
}
/** Where bug reports go. GitHub takes an address of about this many characters. */
const ISSUES = "https://github.com/DK4SE/arc-core/issues/new",
  LONGEST = 7500;
const fence = "```";
/**
 * The page on GitHub with the report already written in. Whoever sends it reads it there first, and presses the button.
 * When it is too long, the middle goes: how things are is at the beginning, what just happened at the end.
 */
export function issueUrl({ title, what, report }) {
  const address = text => {
    const body = `### What happened\n\n${what || "(not said)"}\n\n### Report\n\n${fence}\n${text}\n${fence}`;
    return `${ISSUES}?${new URLSearchParams({ title: title.toWellFormed(), body: body.toWellFormed() })}`;
  };
  const whole = report.replaceAll(fence, "'''");
  let url = address(whole);
  for (let room = LONGEST; url.length > LONGEST && room > 0; room -= 250)
    url = address(
      `${whole.slice(0, Math.floor(room / 3))}\n[…] shortened: the whole report is in your clipboard\n${whole.slice(-Math.ceil((room * 2) / 3))}`
    );
  return url;
}
/** Asks what went wrong and shows the report. Nothing leaves this computer before the person sends it on GitHub. */
export async function bugReport() {
  const report = diagnostics();
  const copy = async () => {
    await game.clipboard.copyPlainText(report);
    ui.notifications.info("Report copied.");
  };
  await foundry.applications.api.DialogV2.wait({
    window: { title: "Report a bug", icon: "fa-solid fa-bug" },
    classes: ["arc-core", "arc-report"],
    position: { width: 640 },
    rejectClose: false,
    content: `<label>In a few words <input type="text" name="title" maxlength="120" placeholder="Shield does not stop Magic Missile" autofocus></label>
      <label>What happened, and what should have <textarea name="what" rows="4" maxlength="1500"></textarea></label>
      <details><summary>What goes with it</summary>
      <textarea rows="14" readonly spellcheck="false" aria-label="Report">${esc(report)}</textarea></details>
      <p class="hint">The names of players, their characters and the world are taken out. <b>Continue on GitHub</b> opens a page with all of this filled in. Nothing is sent until you press the button there, and you need a GitHub account.</p>`,
    buttons: [
      {
        action: "send",
        label: "Continue on GitHub",
        icon: "fa-brands fa-github",
        default: true,
        callback: async (event, button) => {
          const { title, what } = button.form.elements,
            url = issueUrl({ title: title.value.trim() || "Bug report", what: what.value.trim(), report });
          // First the page: a browser only opens one right after a click.
          window.open(url, "_blank", "noopener");
          await copy();
        }
      },
      { action: "copy", label: "Copy", icon: "fa-solid fa-copy", callback: copy },
      { action: "close", label: "Close", icon: "fa-solid fa-xmark" }
    ]
  });
}

/** Report an error once: in the console, in the trail, and on screen when `tell` says how. */
export function failed(where, err, tell = null) {
  console.error(`${ID} | ${where}`, err);
  trace(`ERROR ${where}`, err);
  remember(where, err);
  if (tell) ui.notifications.error(tell);
}

export function watchErrors() {
  globalThis.addEventListener?.("unhandledrejection", event => {
    if (!/arc-core/.test(event.reason?.stack ?? "")) return;
    trace("ERROR", event.reason);
    remember("not caught", event.reason);
  });
}
