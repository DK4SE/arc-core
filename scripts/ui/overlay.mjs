/** What is drawn on the map while aiming or moving. Only on this client; never touches targets or selection. */
import { esc } from "../shared.mjs";
const COLORS = {
  clear: 0x4fc35a,
  far: 0xf09a2a,
  unseen: 0x4a9ce8,
  blocked: 0xe0473c,
  move: 0x4fc35a,
  dash: 0xe6c637,
  beyond: 0xe0473c,
  leap: 0x9f86ff
};
let layer = null,
  badge = null,
  banner = null;

function sheet() {
  // A new scene throws the old one away.
  if (!layer?.parent || layer.destroyed)
    layer = canvas.controls.addChild(Object.assign(new PIXI.Container(), { eventMode: "none" }));
  return layer;
}
export function wipe() {
  if (layer && !layer.destroyed) for (const c of layer.removeChildren()) c.destroy({ children: true });
}
const width = () => Math.max(canvas.dimensions.size / 40, 2 / (canvas.stage?.scale?.x || 1));
function strokes(points, color, thick = width()) {
  const g = new PIXI.Graphics();
  for (const [w, c, a] of [
    [thick + 3, 0x000000, 0.45],
    [thick, color, 0.95]
  ]) {
    g.lineStyle({ width: w, color: c, alpha: a, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
    g.moveTo(points[0].x, points[0].y);
    for (const p of points.slice(1)) g.lineTo(p.x, p.y);
  }
  return g;
}
const middle = t => {
  const s = canvas.grid.size;
  return { x: t.x + (t.width * s) / 2, y: t.y + (t.height * s) / 2 };
};
export function drawLine(from, to, state) {
  const color = COLORS[state] ?? COLORS.clear,
    [a, z] = [middle(from), middle(to)],
    far = Math.hypot(z.x - a.x, z.y - a.y),
    // From edge to edge: the faces stay free.
    [skip, stop] = [edge(from), edge(to)];
  if (far > skip + stop + width() * 2) {
    const on = d => ({ x: a.x + ((z.x - a.x) * d) / far, y: a.y + ((z.y - a.y) * d) / far }),
      tip = on(far - stop);
    sheet().addChild(strokes([on(skip), tip], color));
    sheet().addChild(arrow(tip, Math.atan2(z.y - a.y, z.x - a.x), color));
  }
  drawFrame(to, color);
}
/** Half of the token, and a little air. */
const edge = t => Math.max(t.width, t.height) * canvas.grid.size * 0.56;
function arrow({ x, y }, angle, color) {
  const long = width() * 5,
    side = way => [x - long * Math.cos(angle + way), y - long * Math.sin(angle + way)];
  return new PIXI.Graphics()
    .lineStyle({ width: 2, color: 0x000000, alpha: 0.6 })
    .beginFill(color)
    .drawPolygon([x, y, ...side(0.45), ...side(-0.45)])
    .endFill();
}
/** A teleport: no way in between, only a ring at each end and a trail of dots. */
export function drawLeap(from, to, free) {
  const [a, z] = [middle(from), middle(to)],
    unit = canvas.grid.size,
    color = free ? COLORS.leap : COLORS.blocked,
    g = new PIXI.Graphics(),
    far = Math.hypot(z.x - a.x, z.y - a.y),
    // Over the straight line, as something thrown.
    top = { x: (a.x + z.x) / 2, y: (a.y + z.y) / 2 - Math.min(far * 0.25, unit * 2) },
    count = Math.min(60, Math.max(3, Math.round(far / (unit * 0.28))));
  for (let n = 1; n < count; n++) {
    const t = n / count,
      on = k => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * top[k] + t ** 2 * z[k];
    g.beginFill(color, 0.35 + 0.6 * t)
      .drawCircle(on("x"), on("y"), unit * 0.045)
      .endFill();
  }
  for (const [at, size, alpha] of [
    [a, from, 0.45],
    [z, to, 0.95]
  ]) {
    const r = (Math.max(size.width, size.height) * unit) / 2;
    g.lineStyle({ width: width() * 1.4, color, alpha }).drawCircle(at.x, at.y, r * 0.92);
    g.lineStyle({ width: width() * 0.6, color, alpha: alpha * 0.6 }).drawCircle(at.x, at.y, r * 0.7);
  }
  g.lineStyle(0)
    .beginFill(color, 0.18)
    .drawCircle(z.x, z.y, (Math.max(to.width, to.height) * unit * 0.92) / 2)
    .endFill();
  sheet().addChild(g);
}
export function drawFrame(token, color = 0xffffff) {
  const s = canvas.grid.size,
    { x, y } = token,
    [w, h] = [token.width * s, token.height * s],
    long = Math.min(w, h) * 0.27,
    g = new PIXI.Graphics();
  g.beginFill(color, 0.1)
    .drawRoundedRect(x, y, w, h, s * 0.08)
    .endFill();
  // Four corners, dark below, so that they show on any map.
  for (const [thick, tint, alpha] of [
    [width() * 1.1 + 3, 0x000000, 0.55],
    [width() * 1.1, color, 1]
  ]) {
    g.lineStyle({ width: thick, color: tint, alpha, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
    for (const [cx, cy, dx, dy] of [
      [x, y, 1, 1],
      [x + w, y, -1, 1],
      [x + w, y + h, -1, -1],
      [x, y + h, 1, -1]
    ])
      g.moveTo(cx + dx * long, cy)
        .lineTo(cx, cy)
        .lineTo(cx, cy + dy * long);
  }
  sheet().addChild(g);
}
/** The same line in short pieces: what is not reached this turn. */
function dashes(points, color, thick) {
  const long = thick * 3,
    out = new PIXI.Container();
  for (const [n, to] of points.slice(1).entries()) {
    const from = points[n],
      far = Math.hypot(to.x - from.x, to.y - from.y),
      on = d => ({ x: from.x + ((to.x - from.x) * d) / far, y: from.y + ((to.y - from.y) * d) / far });
    for (let d = 0; d < far; d += long * 2) out.addChild(strokes([on(d), on(Math.min(far, d + long))], color, thick));
  }
  return out;
}
/** One mark on each step of the way: a small dot, or a circle that fades towards its edge. */
function beads(points, colorOf, style) {
  const out = new PIXI.Graphics(),
    unit = canvas.grid.size,
    rings = style === "soft" ? [0.46, 0.38, 0.3, 0.2] : [0.15],
    alpha = style === "soft" ? 0.16 : 0.9;
  for (const [n, { x, y }] of points.entries()) {
    if (!n) continue;
    for (const r of rings)
      out
        .beginFill(colorOf(n), alpha)
        .drawCircle(x, y, unit * r)
        .endFill();
  }
  return out;
}
/**
 * The way: green squares and a line as far as this turn reaches, then yellow as far as a Dash would, and red beyond.
 * `said(n)`: the words for what it costs to get to cell n.
 */
export function drawPath(route, centre, said, style = "squares") {
  const { size, stop, dash } = { ...route, size: route.map.size },
    points = route.cells.map(c => centre(c, size)),
    last = points.length - 1,
    root = sheet(),
    unit = canvas.grid.size,
    seen = new Set(),
    squares = new PIXI.Graphics(),
    line = Math.max(width(), unit * 0.055);
  squares.beginFill(COLORS.move, 0.28);
  for (const c of route.cells.slice(0, stop + 1))
    for (let i = 0; i < size.h; i++)
      for (let j = 0; j < size.w; j++) {
        const key = `${c.i + i},${c.j + j}`;
        if (seen.has(key)) continue;
        seen.add(key);
        squares.drawRoundedRect(
          (c.j + j + 0.04) * unit,
          (c.i + i + 0.04) * unit,
          unit * 0.92,
          unit * 0.92,
          unit * 0.12
        );
      }
  squares.endFill();
  if (style === "squares") {
    root.addChild(squares);
    if (dash < last) root.addChild(dashes(points.slice(dash), COLORS.beyond, line));
    if (stop < dash) root.addChild(dashes(points.slice(stop, dash + 1), COLORS.dash, line));
    if (stop > 0) root.addChild(strokes(points.slice(0, stop + 1), COLORS.move, line));
  } else root.addChild(beads(points, n => (n <= stop ? COLORS.move : n <= dash ? COLORS.dash : COLORS.beyond), style));
  // Where it stops, and where the mouse is.
  for (const n of new Set([stop, last])) {
    if (!n) continue;
    const color = n <= stop ? COLORS.move : n <= dash ? COLORS.dash : COLORS.beyond,
      { x, y } = points[n],
      dot = new PIXI.Graphics();
    dot
      .lineStyle({ width: 2, color: 0x000000, alpha: 0.5 })
      .beginFill(color)
      .drawCircle(x, y, unit * 0.09)
      .endFill();
    root.addChild(dot);
    if (said) tag(root, said(n), { x, y: y + unit * size.h * 0.5 + unit * 0.2 }, color);
  }
}
function tag(root, text, at, color) {
  const Text = globalThis.foundry?.canvas?.containers?.PreciseText;
  if (!text || !Text) return;
  const style = Text.getTextStyle({ fontSize: Math.max(18, canvas.grid.size * 0.24), fill: 0xffffff }),
    words = new Text(text, style),
    pad = 10,
    box = new PIXI.Graphics();
  words.anchor.set(0.5);
  words.position.set(at.x, at.y);
  box
    .lineStyle({ width: 2, color, alpha: 1 })
    .beginFill(0x111113, 0.94)
    .drawRoundedRect(
      at.x - words.width / 2 - pad,
      at.y - words.height / 2 - pad / 2,
      words.width + pad * 2,
      words.height + pad,
      8
    )
    .endFill();
  root.addChild(box);
  root.addChild(words);
}

/** The small label beside the mouse. */
export function showBadge(event, lines, kind = "") {
  badge ??= Object.assign(document.createElement("div"), { id: "arc-badge" });
  if (!badge.isConnected) document.body.append(badge);
  badge.className = kind;
  const said = lines.filter(Boolean),
    // "65% to hit": the same, to see at a glance.
    odds = /^(\d+)%/.exec(said[0] ?? "")?.[1],
    meter = odds ? `<span class="arc-odds" style="--odds:${Number(odds)}"></span>` : "";
  badge.innerHTML = said
    .map((l, n) => (n ? `<small>${esc(l)}</small>` : `<strong>${esc(l)}</strong>${meter}`))
    .join("");
  moveBadge(event);
  badge.hidden = false;
}
export function moveBadge(event) {
  if (badge && event) {
    badge.style.left = `${event.clientX + 18}px`;
    badge.style.top = `${event.clientY + 18}px`;
  }
}
export function hideBadge() {
  if (badge) badge.hidden = true;
}
/** The keys and buttons that a sentence names, drawn as such. */
const withKeys = text => esc(text).replace(/\b(Right-click|Escape|Enter|Shift|Tab)\b/g, "<kbd>$1</kbd>");
export function showBanner(title, text) {
  banner ??= Object.assign(document.createElement("div"), { id: "arc-banner" });
  banner.setAttribute("role", "status");
  if (!banner.isConnected) document.body.append(banner);
  banner.innerHTML = `<strong>${esc(title)}</strong><span>${withKeys(text)}</span>`;
  banner.hidden = false;
}
export function hideBanner() {
  if (banner) banner.hidden = true;
}
/** A row of pictures to switch on and off. */
const drawer = ({ label, open }, n) =>
  `<button type="button" class="arc-fold" data-fold="${n}" aria-expanded="${!!open}"><i class="fa-solid fa-chevron-right fa-fw" inert></i><span>${esc(label)}</span></button>`;
const pictures = ({ label, icons, fold, open }, n) =>
  `<div class="arc-menu-row" role="group" aria-label="${esc(label)}" ${fold && !open ? "hidden" : ""}>${icons
    .map(
      (one, k) =>
        `<button type="button" role="menuitemcheckbox" class="${one.kept ? "arc-kept" : ""}" aria-checked="${!!one.on}" data-n="${n}" data-k="${k}" data-tooltip="${esc(one.label)}" aria-label="${esc(one.label)}"><img src="${esc(one.img)}" alt=""></button>`
    )
    .join("")}</div>`;
/**
 * The menu a right click opens. Entries: { label, icon, run, show }. `show` runs with the mouse or the focus on it.
 * { fold: true, open, onFold } puts such a row in a drawer; `keep()` of a picture is what a right click on it does.
 * { hostile: true }: an attack. With `calm` those wait until Shift is held; with `red` they stand out.
 * { line: true } sets groups apart; { label, icons: [{ img, label, on, run }] } is a row of pictures.
 */
let menu = null;
export function openMenu(event, title, entries, { calm = false, red = false } = {}) {
  closeMenu();
  menu = Object.assign(document.createElement("div"), { id: "arc-menu" });
  const attacks = entries.filter(e => e.hostile).length > 0;
  menu.classList.toggle("arc-calm", calm && attacks && !event.shiftKey);
  menu.classList.toggle("arc-red", red);
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", title);
  const head = title ? `<div class="arc-menu-title" aria-hidden="true">${esc(title)}</div>` : "",
    // No line at an end, nor two together.
    drawn = entries.filter((e, n) => !e.line || (n > 0 && n < entries.length - 1 && !entries[n - 1].line)),
    // Before the first thing that is always there, a line would hang in the air while the attacks are away.
    first = drawn.findIndex(e => !e.line && !e.hostile),
    list = drawn.map((e, n) =>
      e.line
        ? `<hr ${n < first ? "data-hostile" : ""}>`
        : e.icons
          ? `${e.fold ? drawer(e, n) : ""}${pictures(e, n)}`
          : `<button type="button" role="menuitem" data-n="${n}" ${e.hostile ? "data-hostile" : ""} ${e.off ? "disabled" : ""}><i class="fa-solid fa-${esc(e.icon)} fa-fw" inert></i><span>${esc(e.label)}</span></button>`
    );
  const hint = calm && attacks ? `<p class="arc-menu-hint">${withKeys("Hold Shift to attack")}</p>` : "";
  menu.innerHTML = head + list.join("") + hint;
  if (hint) watchShift(event);
  menu.addEventListener("click", e => {
    const fold = e.target.closest?.("[data-fold]");
    if (fold) {
      const open = fold.getAttribute("aria-expanded") !== "true";
      fold.setAttribute("aria-expanded", open);
      fold.nextElementSibling.hidden = !open;
      placeMenu(event);
      return void drawn[Number(fold.dataset.fold)].onFold?.(open);
    }
    const b = e.target.closest?.("[data-n]");
    if (b) {
      const entry = drawn[Number(b.dataset.n)];
      closeMenu();
      (entry.icons?.[Number(b.dataset.k)] ?? entry).run();
    }
  });
  for (const over of ["pointerover", "focusin"])
    menu.addEventListener(over, e => drawn[Number(e.target.closest?.("[data-n]")?.dataset.n)]?.show?.());
  menu.addEventListener("contextmenu", e => {
    e.preventDefault();
    const b = e.target.closest?.("[data-k]"),
      one = b && drawn[Number(b.dataset.n)].icons[Number(b.dataset.k)];
    if (!one?.keep) return;
    one.keep();
    b.classList.toggle("arc-kept");
  });
  document.body.append(menu);
  placeMenu(event);
}
/** While Shift is down the attacks are there. The menu grows, so it finds its place again. */
let watching = null;
function watchShift(event) {
  watching = new globalThis.AbortController();
  for (const [type, away] of [
    ["keydown", false],
    ["keyup", true]
  ])
    document.addEventListener(
      type,
      ({ key, repeat }) => {
        if (key !== "Shift" || repeat || !menu) return;
        menu.classList.toggle("arc-calm", away);
        placeMenu(event);
      },
      { capture: true, signal: watching.signal }
    );
}
/** Where the click was, and whole on the screen. */
function placeMenu(event) {
  menu.style.left = `${Math.max(8, Math.min(event.clientX, (globalThis.innerWidth ?? Infinity) - (menu.offsetWidth || 0) - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(event.clientY, (globalThis.innerHeight ?? Infinity) - (menu.offsetHeight || 0) - 8))}px`;
}
export const menuOpen = () => !!menu;
export const menuHas = target => !!menu?.contains?.(target);
export function closeMenu() {
  watching?.abort();
  watching = null;
  menu?.remove?.();
  menu = null;
}
/**
 * What a click would do: "move", "melee", "shoot", "spell", "far" (out of range), "no" (not possible), or "aim". The
 * style of an interface may draw them.
 */
export const cursor = kind => {
  if (kind) document.body.dataset.arcCursor = kind;
  else delete document.body.dataset.arcCursor;
};
