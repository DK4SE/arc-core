/** Choices the rules leave to a player. Asked only on the screen of the creature's owner, and they time out. */
import { ID, setting, esc } from "../shared.mjs";
import { nameOf } from "./log.mjs";

export const ownerOf = actor => {
  const players = game.users.filter(u => u.active && !u.isGM && actor.testUserPermission(u, "OWNER"));
  return players.find(u => u.character?.id === actor.id) ?? players[0] ?? game.users.activeGM;
};
/** "No time limit", in seconds: a game does not last longer. */
const ENDLESS = 6 * 60 * 60;
export const ask = (actor, request) => askTogether([{ actor, ...request }]).answers[0];

/**
 * Ask several creatures at the same moment. Creatures with the same owner share one window.
 * `one`: only one of the options can be chosen, and the first is chosen already.
 * `user`: who is asked, when it is not the owner of the creature.
 * @param {Array<{actor, title, text, options, one, user}>} requests
 * @returns {{answers: Array<Promise<string[]>>, close: Function}}  one answer per request; `close` takes back open windows
 */
export function askTogether(requests) {
  const seconds = setting("promptWait") ? ENDLESS : setting("promptSeconds"),
    groups = new Map(),
    answers = requests.map(() => Promise.resolve([]));
  for (const [index, request] of requests.entries()) {
    const user = request.options.length ? (request.user ?? ownerOf(request.actor)) : null;
    if (!user) continue;
    if (!groups.has(user)) groups.set(user, []);
    groups.get(user).push({ index, ...request });
  }
  const open = new Map();
  for (const [user, asked] of groups) {
    const id = foundry.utils.randomID();
    const sections = asked.map(({ index, title, text = "", options, one = false }) => ({
      title,
      text,
      one,
      options: options.map(o => ({ id: `${index}:${o.id}`, label: o.label, img: o.img, hint: o.hint }))
    }));
    const names = [...new Set(asked.map(({ actor }) => nameOf(actor)))],
      actors = [...new Set(asked.map(({ actor }) => actor.uuid))],
      told = waiting => user.isSelf || Hooks.callAll(`${ID}.asking`, { id, waiting, user, names, actors, seconds });
    told(true);
    const answer = send(user, { id, sections, seconds }).finally(() => {
      open.delete(id);
      told(false);
    });
    open.set(id, user);
    for (const { index } of asked) {
      const mine = `${index}:`;
      answers[index] = answer.then(ids => ids.filter(x => x.startsWith(mine)).map(x => x.slice(mine.length)));
    }
  }
  const close = () => {
    for (const [id, user] of open) {
      if (user.isSelf) dismissPrompt({ id });
      else user.query(`${ID}.dismiss`, { id }, { timeout: 5000 }).catch(() => {});
    }
  };
  return { answers, close };
}
async function send(user, payload) {
  try {
    const picked = user.isSelf
      ? await showPrompt(payload)
      : await user.query(`${ID}.ask`, payload, { timeout: (payload.seconds + 5) * 1000 });
    return Array.isArray(picked) ? picked : [];
  } catch (err) {
    console.warn(`${ID} | ask`, err);
    return [];
  }
}

let queue = Promise.resolve();
/** Windows on this screen, waiting or open: id → { app, over }. */
const windows = new Map();
export function showPrompt(payload) {
  const state = { app: null, over: false };
  windows.set(payload.id, state);
  const next = queue.then(() => (state.over ? [] : dialog(payload, state))).finally(() => windows.delete(payload.id));
  queue = next.catch(() => {});
  return next;
}
/** The question no longer matters: someone else already settled it. */
export function dismissPrompt({ id } = {}) {
  const state = windows.get(id);
  if (!state) return false;
  state.over = true;
  state.app?.close();
  return true;
}

/** "Reaction, costs 2, 3 left" becomes one tag for each. */
const tags = hint =>
  hint
    ? `<small class="arc-tags">${hint
        .split(", ")
        .map(t => `<span${/^(Reaction|Bonus Action)$/.test(t) ? ` data-cost="${esc(t)}"` : ""}>${esc(t)}</span>`)
        .join("")}</small>`
    : "";
const face = o =>
  `${o.img ? `<img src="${esc(o.img)}" alt="">` : ""}<span><strong>${esc(o.label)}</strong>${tags(o.hint)}</span>`;
const row = (o, n, one, group) =>
  `<label class="arc-option"><input type="${one ? "radio" : "checkbox"}" name="pick${one ? group : ""}" data-pick value="${esc(o.id)}" ${one && !n ? "checked" : ""}> ${face(o)}</label>`;
/** One option needs no checkbox, and one creature needs no heading: the window's title already names it. */
function promptHTML(sections, single) {
  return sections
    .map(({ title, text, options, one }, group) => {
      const heading = sections.length > 1 ? `<h4>${esc(title)}</h4>` : "",
        rows = single
          ? `<div class="arc-option">${face(options[0])}</div>`
          : options.map((o, n) => row(o, n, one, group)).join("");
      return `${heading}<p>${esc(text)}</p>${rows}`;
    })
    .join("");
}
async function dialog({ sections, seconds }, state) {
  const all = sections.flatMap(s => s.options),
    single = all.length === 1;
  const read = d =>
    single ? [all[0].id] : [...(d.element ?? d).querySelectorAll("input[data-pick]:checked")].map(i => i.value);
  const wait = foundry.applications.api.DialogV2.wait({
    window: { title: sections.length === 1 ? sections[0].title : "Reactions" },
    classes: ["arc-core", "arc-prompt"],
    rejectClose: false,
    modal: false,
    content: `${seconds < ENDLESS ? `<div class="arc-timer" style="animation-duration:${Number(seconds)}s"></div>` : ""}${promptHTML(sections, single)}`,
    render: (event, d) => {
      state.app = d;
      if (state.over) d.close();
    },
    buttons: [
      { action: "use", label: "Use", icon: "fa-solid fa-check", default: single, callback: (e, b, d) => read(d) },
      { action: "skip", label: "Skip", icon: "fa-solid fa-forward", callback: () => [] }
    ]
  });
  const timer = setTimeout(() => state.app?.close(), seconds * 1000);
  try {
    const r = await wait;
    return Array.isArray(r) ? r : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
