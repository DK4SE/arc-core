/** The result on dnd5e's own chat card. */
import { ID, esc, executor, rootOf } from "../shared.mjs";
import { act } from "../foundry/authority.mjs";
import { docOf } from "../foundry/facts.mjs";
import { afterDamage } from "../foundry/perform.mjs";
import { finishUse, repeatUse } from "../foundry/progress.mjs";
import { isVeiled } from "../foundry/veil.mjs";
import { gathered } from "./crowd.mjs";
import { TracePanel } from "./trace-panel.mjs";

/** What a line is about, told by its icon: the card colours it. */
const TONES = {
  hit: ["bullseye", "check", "star", "battery-full"],
  crit: ["skull"],
  miss: ["xmark", "ban"],
  hurt: ["burst", "bolt"],
  heal: ["heart", "shield-heart", "heart-pulse"],
  guard: ["shield", "shield-halved", "clone"],
  warn: ["triangle-exclamation", "hand", "hand-pointer", "crosshairs"]
};
const toneOf = icon => Object.keys(TONES).find(tone => TONES[tone].includes(icon)) ?? "plain";
const icon = (name, more = "") => `<i class="fa-solid fa-${esc(name)} ${more}" inert></i>`;
/** Totals stand out from the words around them. */
const withNumbers = text => esc(text).replace(/\b((?:takes|regains|gains) )(\d+)/, "$1<b>$2</b>");

/** Each kind of damage in its own colour: styles/arc-core.css. */
const kindHTML = ({ value, type }) => {
  const { label = type, icon: img } = CONFIG.DND5E.damageTypes[type] ?? {},
    // As a mask, dnd5e's own picture takes the colour of the damage.
    picture = img
      ? `<i class="arc-kind" style="--picture:url(${esc(JSON.stringify(new URL(img, document.baseURI).href))})" inert></i>`
      : "";
  return `<span class="arc-damage" data-damage="${esc(type)}">${picture}<b>${Number(value)}</b> ${esc(label)}</span>`;
};
/** From what was rolled to what was taken, one step on each line. */
const tableHTML = steps =>
  `<dl>${[...steps, { label: "Final damage", value: steps.at(-1).value }]
    .map(({ label, value }) => `<div><dt>${esc(label)}</dt><dd>${Number(value)}</dd></div>`)
    .join("")}</dl>`;
const stepsHTML = steps => `<details class="arc-steps"><summary>Step by step</summary>${tableHTML(steps)}</details>`;
/** The same for a copied report: "Rolled 28 → −5 (Aura) 23 → Resistance (fire) 11". */
export const stepsText = steps =>
  steps?.length ? `\n    ${steps.map(({ label, value }) => `${label} ${value}`).join(" → ")}` : "";
function lineHTML({ icon: name, text, damage, times = 1, steps }) {
  // The text ends with the same numbers, for whoever copies the report.
  const said = damage?.length ? text.replace(/ \([^()]*\)$/, "") : text,
    many = times === 1 ? "" : `<span>${times === 0.5 ? "half damage" : `×${Number(times)}`}</span>`,
    kinds = damage?.length
      ? `<span class="arc-kinds"><span>Rolled</span>${damage.map(kindHTML).join("")}${many}</span>`
      : "",
    how = steps?.length ? stepsHTML(steps) : "";
  return `<li data-tone="${toneOf(name)}">${icon(name, "fa-fw")}<span>${withNumbers(said)}${kinds}${how}</span></li>`;
}

const FATES = { dead: "skull", unconscious: "bed" };
/** One creature of a crowd: did it save, with how much, what did it take, and did it fall. It opens when there is more to tell. */
function rowHTML({ name, save, lost, steps, fate, text }) {
  const tone = save ? (save.success ? "hit" : "miss") : "hurt",
    cells = `${icon(save ? (save.success ? "check" : "xmark") : "burst", "fa-fw")}<span class="arc-who">${esc(name)}${fate ? ` ${icon(FATES[fate] ?? "skull")}` : ""}</span>
      <span class="arc-total">${save ? esc(save.total ?? "auto") : ""}</span><b>${lost === undefined ? "" : Number(lost)}</b>`,
    said = [text, lost === undefined ? null : `${name} takes ${lost} damage`, fate ? `${name} is ${fate}` : null],
    label = `aria-label="${esc(said.filter(Boolean).join(". "))}"`;
  return steps?.length
    ? `<details class="arc-steps" data-tone="${tone}"><summary ${label}>${cells}</summary>${tableHTML(steps)}</details>`
    : `<div data-tone="${tone}" role="group" ${label}>${cells}</div>`;
}
function crowdHTML({ rows, save, damage }) {
  const kinds = damage ? `<span class="arc-kinds"><span>Damage</span>${damage.map(kindHTML).join("")}</span>` : "",
    title = save ? `${esc(save.ability.toUpperCase())} save, DC ${Number(save.dc)}` : `${rows.length} creatures`;
  return `<li class="arc-crowd"><header><span>${title}</span>${kinds}</header>${rows.map(rowHTML).join("")}</li>`;
}

const STATES = { open: "in progress", interrupted: "interrupted", repeated: "repeated", finished: "finished later" };
/** Very old cards do not say which item they are about, but dnd5e's part of them does. */
const itemOf = message => docOf(message.flags?.[ID]?.result?.item ?? message.flags?.dnd5e?.item?.uuid);
const mayRead = item => !!item && (game.user.isGM || item.testUserPermission(game.user, "OBSERVER"));

function headerHTML(message, { title, state }) {
  const item = itemOf(message),
    seen = mayRead(item),
    face = seen && item.img ? `<img src="${esc(item.img)}" alt="">` : icon("bolt"),
    hint = 'aria-expanded="false" data-tooltip="Show what it does"',
    name = seen
      ? `<button type="button" class="arc-name" data-arc="about" ${hint}>${esc(title)} ${icon("chevron-down")}</button>`
      : `<span>${esc(title)}</span>`;
  return `<header>${face}${name}${STATES[state] ? `<em>${STATES[state]}</em>` : ""}</header>`;
}
/** The use of this card, while this screen carries it out. */
const underWay = message => executor.running.find(action => (action.use?.message ?? action.card)?.id === message.id);

/** Uses, slots or Concentration that dnd5e wrote on the card: Undo gives them back, also when nothing else happened. */
const tookSomething = ({ system, flags }) => {
  const { deltas, concentration } =
    (system?.deltas || system?.concentration ? system : flags?.[ID]?.result?.owed) ?? {};
  return !!concentration || Object.values(deltas ?? {}).some(v => !!v && Object.keys(v).length > 0);
};
function buttonsHTML(message, { state, journal, plan, undone, activity, trace }) {
  const button = (id, name, label, more = "") =>
    `<button type="button" data-arc="${id}" ${more}>${icon(name)}${label ? ` ${label}` : ""}</button>`;
  const mine = game.user.isGM || message.isAuthor,
    open = state === "open" && message.author?.active !== false,
    out = [button("copy", "copy", "", 'aria-label="Copy report" data-tooltip="Copy report"')];
  // Only on the screen that carried it out, and until it is reloaded.
  if (trace && executor.traces.some(t => t.id === trace))
    out.unshift(
      button(
        "trace",
        "timeline",
        "",
        'aria-label="Rule by rule" data-tooltip="Rule by rule: what applied and what did not"'
      )
    );
  if (open && underWay(message)) out.push(button("cancel", "ban", "Cancel"));
  if (mine && state === "interrupted" && plan?.length)
    out.push(
      button(
        "finish",
        "forward",
        "Finish",
        'data-tooltip="Do what was left: damage not yet taken, and what follows damage"'
      )
    );
  // A turn or a walk is not repeated from its card.
  if (mine && state === "interrupted" && activity)
    out.push(
      button("repeat", "arrows-rotate", "Repeat", 'data-tooltip="Undo what was done and do it again, at no cost"')
    );
  if (mine && !open && (journal?.length || tookSomething(message)))
    out.push(button("undo", "rotate-left", undone ? "Undone" : "Undo", undone ? "disabled" : ""));
  return out.join("");
}

/**
 * With the chat closed Foundry shows a new card for five seconds, and aiming an area takes longer than that. So a card
 * that gets its result shows itself again, or for five seconds more.
 */
const born = new WeakMap(),
  /** Until then the first one is still there, or still on its way. */
  FRESH = 4000;
export const noteCard = message => void born.set(message, performance.now());
export function showResult(message, changed) {
  if (!(performance.now() - born.get(message) > FRESH)) return;
  // What has not changed since is not in `changed`.
  if (changed?.flags?.[ID]?.result?.state !== "done" || !message.visible) return;
  if (!message.flags[ID].result.lines?.length) return;
  const shown = document.querySelector(`#chat-notifications [data-message-id="${message.id}"]`);
  if (shown) shown._lifeSpan = 0;
  else if (!message.sound) ui.chat?.notify?.(message, { newMessage: true });
}

/** While others may still answer with Counterspell, they see that somebody casts, and not what. */
function hideSpell(message, root) {
  const box = document.createElement("section");
  box.className = "arc-result";
  box.innerHTML = `<header>${icon("wand-sparkles")}<span>${esc(message.speaker?.alias ?? "Somebody")} is casting a spell</span></header>`;
  (root.querySelector(".message-content") ?? root).replaceChildren(box);
  root.querySelector(".flavor-text")?.remove();
}
/** What this user may read of it. */
const linesFor = ({ lines = [] }) => lines.filter(l => !l.gm || game.user.isGM);

/** Adds the result to dnd5e's own card. */
export function renderCard(message, html) {
  const result = message.flags?.[ID]?.result,
    root = rootOf(html);
  if (root?.querySelector && isVeiled(message)) return void hideSpell(message, root);
  if (!(result?.lines?.length || STATES[result?.state]) || !root?.querySelector) return;
  root.querySelector(".arc-result")?.remove();
  const unneeded = settledButtons(root, result);
  const box = document.createElement("section"),
    why = (result.why ?? []).map(w => `<li>${esc(w)}</li>`).join("");
  box.className = `arc-result${result.undone ? " undone" : ""}`;
  box.innerHTML = `${headerHTML(message, result)}
    <div class="arc-about" hidden></div>
    <ul>${gathered(linesFor(result))
      .map(line => (line.rows ? crowdHTML(line) : lineHTML(line)))
      .join("")}</ul>
    ${result.missed ? `<p class="arc-missed">${Number(result.missed)} part(s) could not be taken back. Check them by hand.</p>` : ""}
    <footer><span class="arc-buttons">${buttonsHTML(message, result)}</span>${unneeded.length ? handButton : ""}
      ${why ? `<details><summary>Why?</summary><ul>${why}</ul></details>` : ""}</footer>`;
  box.addEventListener("click", async event => {
    const button = event.target.closest("[data-arc]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    await PRESSED[button.dataset.arc]?.({ message, result, box, button });
  });
  (root.querySelector(".message-content") ?? root).append(box);
}

/** Nothing here waits for anyone: what dnd5e's dice buttons would roll was rolled already. */
const settled = ({ state, undone, targets, lines = [] }) =>
  state === "done" &&
  !undone &&
  targets?.length > 0 &&
  !lines.some(l => ["triangle-exclamation", "ban"].includes(l.icon));
const handButton = `<button type="button" class="arc-by-hand" data-arc="byHand" aria-label="Show dnd5e's dice buttons" data-tooltip="Show dnd5e's dice buttons">${icon("dice-d20")}</button>`;
/** Put away the dice buttons of dnd5e that have nothing left to do. Returns them. */
function settledButtons(root, result) {
  const names = [
      "rollAttack",
      "rollDamage",
      "rollHealing",
      "rollSave",
      ...(result.rolledFormula ? ["rollFormula"] : [])
    ],
    dice = settled(result) ? [...root.querySelectorAll(names.map(n => `[data-action="${n}"]`).join())] : [];
  for (const button of dice) button.hidden = true;
  return dice;
}

const PRESSED = {
  trace: ({ result }) => void TracePanel.open(result.trace),
  byHand({ box, button }) {
    const root = box.closest(".message") ?? box.parentElement;
    for (const b of root?.querySelectorAll('[data-action^="roll"][hidden]') ?? []) b.hidden = false;
    button.remove();
  },
  async about({ message, box, button }) {
    const panel = box.querySelector(".arc-about"),
      show = panel.hidden;
    if (show && !panel.childElementCount) panel.innerHTML = await aboutHTML(itemOf(message));
    panel.hidden = !show;
    button.setAttribute("aria-expanded", String(show));
  },
  sheet: ({ message }) => void itemOf(message)?.sheet?.render(true),
  async copy({ result }) {
    const versions = `Foundry ${game.version}, dnd5e ${game.system.version}, ARC ${game.modules.get(ID).version}`,
      lines = linesFor(result).map(l => `- ${l.text}${stepsText(l.steps)}`),
      why = (result.why ?? []).map(w => `- ${w}`);
    await game.clipboard.copyPlainText([result.title, versions, "", ...lines, "", "Why:", ...why].join("\n"));
    ui.notifications.info("Report copied.");
  },
  async undo({ message, button }) {
    button.disabled = true;
    if (!(await act("undo", { message: message.uuid }))) button.disabled = false;
  },
  /** Before any die is rolled, the cost comes back too. */
  cancel({ message, button }) {
    const action = underWay(message);
    button.disabled = true;
    action?.cancel(`Cancelled by ${game.user.name}.`, { undo: true, refund: !action.passed("roll") });
  },
  async finish({ message, button }) {
    button.disabled = true;
    await finishUse(message, afterDamage);
  },
  async repeat({ message, button }) {
    button.disabled = true;
    await repeatUse(message);
  }
};

/** What the item does, in its own words. */
async function aboutHTML(item) {
  if (!item) return "<p>The item is no longer there.</p>";
  const editor = foundry.applications.ux.TextEditor.implementation,
    options = { relativeTo: item, rollData: item.getRollData?.() ?? {}, secrets: item.isOwner },
    text = await editor.enrichHTML(item.system.description?.value ?? "", options);
  return `${text || "<p>This item has no description.</p>"}
    <button type="button" data-arc="sheet">${icon("up-right-from-square")} Open the item</button>`;
}
