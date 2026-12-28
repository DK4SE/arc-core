/** Actions that depend on the map: Hide, Search, locked doors, and a look at someone. */
import { ID, setting } from "../shared.mjs";
import { act, wasUsed, markUsed } from "./authority.mjs";
import { canHideFrom } from "../engine/senses.mjs";
import { afford } from "./legality.mjs";
import { distance, itemNamed } from "./facts.mjs";
import { look, faint, hiddenEffect, sightBlocked } from "./sight.mjs";
import { coverBetween, screened } from "./cover.mjs";
import { isEnemy } from "./aim.mjs";
import { footOf, inFight, centreOf } from "./walk.mjs";
import { happen } from "./happen.mjs";
import { rollSkill, skillCheck } from "./checks.mjs";
import { canvasFeet } from "./units.mjs";

const HIDE_DC = 15;
const warn = text => {
  ui.notifications.warn(text);
  return false;
};
const foes = token =>
  [...token.parent.tokens].filter(t => t.actor && !t.hidden && (isEnemy(token, t) || isEnemy(t, token)));
const awake = token => foes(token).filter(t => !["dead", "unconscious"].some(s => t.actor.statuses?.has(s)));
/** Has the token nothing to hide behind from this one? */
function exposed(t, token) {
  const { sees } = look(t, token, distance(t, token), { plainly: true }),
    small = !!itemNamed(token.actor, "naturally-stealthy");
  return sees && !canHideFrom({ sees, cover: coverBetween(t, token).degree, screened: small && screened(t, token) });
}
const watcherOf = token => awake(token).find(t => exposed(t, token));
export const isHiding = token => !!hiddenEffect(token?.actor);
/** The enemies this person sees on the map, and whether each could see the token where it stands. */
export const watchersOf = token =>
  awake(token)
    .filter(t => t.object?.visible !== false && !t.actor.statuses?.has("blinded"))
    .map(t => ({ token: t, sees: exposed(t, token) }));

/** Why this person cannot hide where it stands, or null. */
export function whyNotHide(token) {
  const watcher = watcherOf(token);
  return watcher ? `${watcher.name} can see ${token.name}: hiding is not possible here.` : null;
}
/** Hide: out of every enemy's sight or behind enough cover, Stealth DC 15; the total is what others need to find you. */
export async function hide(token, { paid = false } = {}) {
  const seen = whyNotHide(token);
  if (seen) return warn(seen);
  const { actor } = token,
    pays = paid ? () => {} : await afford(actor, "Hide", "hide");
  if (!pays) return false;
  let hidden = false;
  await happen("action", { actor, token, title: "Hide" }, async log => {
    await pays(log);
    // Skulker, "Fog of War": in a fight only.
    const advantage = inFight(token) && !!itemNamed(actor, "skulker"),
      total = await skillCheck(actor, "ste", HIDE_DC, log, { advantage });
    if (total === null) return;
    if (total >= HIDE_DC) {
      const about = { kind: "effect", target: actor, source: actor, statuses: ["invisible"] },
        data = hiddenData(actor, total);
      hidden = !!(await log.step("effect", { ...about, data }, async given =>
        log.did(await act("effect", { actor: actor.uuid, data: given.data }))
      ));
    }
    log.note(`${token.name}: Stealth ${total}, ${hidden ? "hidden" : `not hidden (DC ${HIDE_DC})`}`, "mask", {
      mark: [actor, hidden ? "Hidden" : "Not hidden", hidden, total, "check"]
    });
  });
  return hidden;
}
const hiddenData = (actor, dc) => ({
  name: "Hidden",
  img: "systems/dnd5e/icons/svg/statuses/hiding.svg",
  statuses: ["invisible"],
  showIcon: 2,
  description: "Ends when you attack, cast a spell or are found.",
  system: { changes: [] },
  flags: { [ID]: { effect: { source: "hide", origin: actor.uuid, item: null, level: 0, part: "", dc } } }
});

/** At the end of its turn: whoever stands in plain view of an enemy is not hidden any more. */
export async function foundInTheOpen(token, log) {
  const hidden = hiddenEffect(token?.actor);
  if (!hidden || !setting("light") || !setting("plainView")) return;
  const watcher = watcherOf(token);
  if (!watcher) return;
  log.did(await act("removeEffect", { uuid: hidden.uuid }));
  log.note(`${token.name} ends its turn in plain view of ${watcher.name}: no longer hidden`, "eye", {
    mark: [token.actor, "No longer hidden", false]
  });
}

const OUT_OF_REACH = ["behind a wall", "on another plane"],
  DOOR_RANGE = 30;
/**
 * Search: a Perception check finds hidden creatures that are not behind a wall, and secret doors nearby.
 * What is Lightly Obscured is found with Disadvantage: a second die, and the lower one counts for it.
 */
export async function search(token, { paid = false } = {}) {
  let found = [];
  const { actor } = token,
    pays = paid ? () => {} : await afford(actor, "Search", "search");
  if (!pays) return found;
  await happen("action", { actor, token, title: "Search" }, async log => {
    await pays(log);
    const total = await rollSkill(log, actor, "prc");
    if (total === null) return;
    const hiding = foes(token).filter(
        t => hiddenEffect(t.actor) && !OUT_OF_REACH.includes(look(token, t, distance(token, t)).why)
      ),
      dim = new Set(hiding.filter(t => faint(token, t, distance(token, t)))),
      worse = dim.size ? Math.min(total, (await rollSkill(log, actor, "prc")) ?? total) : total;
    found = hiding.filter(t => (dim.has(t) ? worse : total) >= hiddenEffect(t.actor).flags[ID].effect.dc);
    for (const t of found) log.did(await act("removeEffect", { uuid: hiddenEffect(t.actor).uuid }));
    const doors = [];
    for (const wall of secretsNear(token))
      if (await act("door", { wall: wall.uuid, way: "find", total })) doors.push(wall);
    // Say nothing about what was missed.
    const things = [...found.map(t => t.name), ...doors.map(() => "a secret door")],
      dice = dim.size ? `${total}, in poor light ${worse}` : total;
    log.note(
      `${token.name}: Perception ${dice}. ${things.length ? `Found ${things.join(", ")}.` : "Nothing found."}`,
      "magnifying-glass",
      { mark: [actor, things.length ? "Found!" : "Nothing found", things.length > 0, total, "check"] }
    );
  });
  return found;
}
/** Secret doors that the GM gave a DC, near the token and with nothing in between. */
function secretsNear(token) {
  const { size, distance: unit = 5 } = canvas.scene.grid,
    from = centreOf(footOf(token), footOf(token)),
    range = (canvasFeet(DOOR_RANGE) / unit) * size;
  return [...(canvas.scene.walls ?? [])].filter(wall => {
    if (wall.door !== CONST.WALL_DOOR_TYPES.SECRET || !Number(wall.flags?.[ID]?.lock?.secret)) return false;
    const [x1, y1, x2, y2] = wall.c,
      door = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 },
      far = Math.hypot(door.x - from.x, door.y - from.y),
      // Up to the door itself, not through it.
      short = Math.max(0, 1 - 6 / (far || 1)),
      before = { x: from.x + (door.x - from.x) * short, y: from.y + (door.y - from.y) * short };
    return far <= range && !sightBlocked(from, before);
  });
}

/** What anyone can tell by looking. */
export function examine(other) {
  const { actor } = other;
  if (actor.testUserPermission?.(game.user, "LIMITED") && actor.sheet) return actor.sheet.render(true);
  const hp = actor.system.attributes?.hp ?? {},
    part = (hp.value ?? 0) / (hp.max || 1);
  const health = part <= 0 ? "down" : part <= 0.5 ? "Bloodied" : part < 1 ? "wounded" : "unhurt";
  ui.notifications.info(`${other.name}: ${[health, ...(actor.statuses ?? [])].join(", ")}.`);
}

/** Doors that the token can open or close from where it stands. Secret ones say nothing. */
export const doorsBeside = token =>
  [...(canvas.scene.walls ?? [])].filter(
    w => w.door === CONST.WALL_DOOR_TYPES.DOOR && w.ds !== CONST.WALL_DOOR_STATES.LOCKED && besideDoor(token, w)
  );
/** Open or close it. The first thing of this kind in a turn is free, another one takes the Utilize action. */
export async function useDoor(token, wall) {
  const { actor } = token,
    open = wall.ds === CONST.WALL_DOOR_STATES.OPEN,
    free = !wasUsed(actor, "interaction"),
    pays = free
      ? async log => void log.did(await markUsed(actor, "interaction"))
      : await afford(actor, "Door", "utilize");
  if (!pays) return;
  await happen("action", { actor, token, title: "Door" }, async log => {
    await pays(log);
    if (await act("door", { wall: wall.uuid, way: open ? "close" : "open" }))
      log.note(`${token.name} ${open ? "closes" : "opens"} the door.`, open ? "door-closed" : "door-open");
  });
}

/** Locked doors: a key, Thieves' Tools or a shoulder. The DC stays with the GM. */
export async function tryDoor(token, wall) {
  if (!besideDoor(token, wall)) return warn("Too far from the door.");
  const { actor } = token,
    keyName = wall.flags?.[ID]?.lock?.key?.trim().toLowerCase();
  const key = keyName && actor.items.find(i => i.name.trim().toLowerCase() === keyName);
  const way = await chooseWay(key, itemNamed(actor, ["thieves-tools"]));
  if (!way) return;
  // Turning a key is the one thing a turn gives for free.
  const free = way === "key" && !wasUsed(actor, "interaction"),
    pays = free
      ? async log => void log.did(await markUsed(actor, "interaction"))
      : await afford(actor, "Locked door", "door");
  if (!pays) return;
  // With proficiency in both the tools and the skill, 2024 gives Advantage.
  const both = actor.system.tools?.thief?.value > 0 && actor.system.skills?.slt?.value > 0;
  await happen("action", { actor, token, title: "Locked door" }, async log => {
    await pays(log);
    const skill = way === "pick" ? "slt" : "ath",
      total = way === "key" ? null : await rollSkill(log, actor, skill, { advantage: way === "pick" && both });
    if (way !== "key" && total === null) return;
    const opened = await act("door", { wall: wall.uuid, way, total });
    const did = { key: "uses a key", pick: `picks the lock (${total})`, force: `forces the door (${total})` }[way];
    log.note(`${token.name} ${did}: ${opened ? "it opens" : "it holds"}.`, opened ? "door-open" : "lock", {
      mark: [actor, opened ? "The door opens" : "The door holds", !!opened, total, "check"]
    });
    Hooks.callAll(`${ID}.door`, { token, wall, way, total, opened: !!opened });
  });
}
export function besideDoor(token, wall) {
  const s = canvas.grid.size,
    [x1, y1, x2, y2] = wall.c,
    foot = footOf(token),
    door = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
  const closest = (value, cell, cells) => Math.max(cell * s, Math.min((cell + cells) * s, value));
  return Math.hypot(closest(door.x, foot.j, foot.w) - door.x, closest(door.y, foot.i, foot.h) - door.y) <= s * 1.1;
}
async function chooseWay(key, tools) {
  const buttons = [
    key && { action: "key", label: `Use ${key.name}`, icon: "fa-solid fa-key" },
    tools && { action: "pick", label: "Pick the lock", icon: "fa-solid fa-screwdriver" },
    { action: "force", label: "Force it", icon: "fa-solid fa-hand-fist" }
  ].filter(Boolean);
  const way = await foundry.applications.api.DialogV2.wait({
    window: { title: "Locked door" },
    classes: ["arc-core"],
    rejectClose: false,
    content: "<p>The door is locked.</p>",
    buttons
  });
  return buttons.some(b => b.action === way) ? way : null;
}
