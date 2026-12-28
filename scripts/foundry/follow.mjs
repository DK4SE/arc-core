/**
 * Following: a token walks after another one, outside a fight. Whom it follows is kept on the token itself, so everyone
 * knows; one computer walks it, a GM's, or its player's when no GM looks at the scene.
 */
import { listen } from "../entrance.mjs";
import { ID, setting } from "../shared.mjs";
import { failed } from "../diagnostics.mjs";
import { bestWait, overAt, seenAt } from "../engine/convoy.mjs";
import { cellsApart, wayOf } from "../engine/path.mjs";
import {
  centreNow,
  endOf,
  footOf,
  inFight,
  movementOf,
  pathsWork,
  placesOf,
  planBehind,
  timed,
  unseen,
  walk
} from "./walk.mjs";

const KEY = "follows";
export const leaderOf = token => {
  const id = token.flags?.[ID]?.[KEY];
  return (id && token.parent?.tokens.get(id)) || null;
};
const followersOf = leader => [...(leader.parent?.tokens ?? [])].filter(t => leaderOf(t) === leader);
const setLeader = (token, leader) => token.setFlag(ID, KEY, leader?.id ?? null);

/** From now on they follow `leader`. Nobody follows somebody who follows them, not even through others. */
export async function follow(tokens, leader) {
  const seen = new Set();
  for (let t = leader; t && !seen.has(t); t = leaderOf(t)) {
    seen.add(t);
    if (tokens.includes(leaderOf(t))) await setLeader(t, null);
  }
  for (const token of tokens) if (token !== leader) await setLeader(token, leader);
}
export const stopFollowing = token => setLeader(token, null);

/** Finding a way needs the map: only somebody who has this scene open can walk the token. */
const looksAt = (user, scene) => (user.isSelf ? canvas.scene?.id : user.viewedScene) === scene?.id;
/** Is it this computer that walks the token? A GM's first, else its player's. */
function mine(token) {
  const here = game.users.filter(u => u.active && looksAt(u, token.parent));
  return (here.find(u => u.isGM) ?? here.find(u => token.testUserPermission(u, "OWNER")))?.isSelf === true;
}
const walking = new Set(),
  again = new Set(),
  /** Token id → the squares it is on its way to. The others keep clear of them before it is there. */
  headed = new Map(),
  /** Token → the walk it is on, or is about to begin. */
  walks = new Map();
const LOOK = 50,
  /** Longer than this nobody waits for the others, in milliseconds. */
  PATIENCE = 10000;
/** Notes where a token is going, from where it is on the screen now. */
function note(token, movement, operation) {
  const places = wayOf(movement);
  // It is there at once: nobody can come across it.
  if (operation?.animate === false || places.some(p => CONFIG.Token?.movement?.actions?.[p.action]?.teleport))
    walks.delete(token);
  else
    walks.set(
      token,
      timed(token, [unseen() ? movement.origin : { x: token.x, y: token.y }, ...places], performance.now())
    );
}
/** The walks that this token could come across. Those that are over are forgotten. */
function othersOf(token) {
  const now = performance.now(),
    height = t => (t._source ?? t).elevation ?? 0;
  for (const [t, way] of walks) {
    // A slow computer draws them later than reckoned.
    const real = unseen() ? way : seenAt(way, centreNow(t), now);
    if (overAt(real) < now + 1) walks.delete(t);
    else walks.set(t, real);
  }
  return [...walks]
    .filter(
      ([t]) =>
        t !== token &&
        t.parent === token.parent &&
        Math.abs(height(t) - height(token)) < (token.parent.grid?.distance || 5)
    )
    .map(([, way]) => way);
}
/**
 * Waits until the way is clear: for the leader that comes past, and for the others who follow. False: the leader has
 * gone on meanwhile, and the way is out of date.
 */
async function letPass(token, leader, route) {
  const latest = performance.now() + PATIENCE;
  while (!again.has(token.id)) {
    const way = timed(token, placesOf(route), performance.now()),
      others = othersOf(token),
      wait = way.since < latest ? bestWait(way, others, walks.get(leader)) : 0;
    walks.set(token, { ...way, since: way.since + wait });
    if (!wait) return true;
    await new Promise(done => setTimeout(done, LOOK));
  }
  return false;
}
const canWalk = token =>
  movementOf(token).speed > 0 &&
  !token.actor?.hasConditionEffect?.("noMovement") &&
  !token.actor?.statuses?.has("dead");

/** Walks up to its leader, and once more when the leader went on meanwhile. */
async function catchUp(token) {
  if (walking.has(token.id)) return void again.add(token.id);
  walking.add(token.id);
  try {
    do {
      again.delete(token.id);
      const leader = leaderOf(token);
      if (!leader) return;
      if (inFight(token) || !canWalk(token)) return void (await stopFollowing(token));
      headed.delete(token.id);
      const route = planBehind(token, leader, headed);
      // A closed door in between: it waits, and tries again at the leader's next step.
      if (!route?.stop) continue;
      headed.set(token.id, endOf(route));
      if (await letPass(token, leader, route)) await walk(token, route);
    } while (again.has(token.id));
  } finally {
    headed.delete(token.id);
    walking.delete(token.id);
  }
}
const start = token => catchUp(token).catch(err => failed("while following", err));
/** The nearest first: the next one sees where the one before is going, and lines up behind it. */
function allAfter(leader) {
  if (!setting("enabled")) return;
  const to = footOf(leader),
    far = token => cellsApart(footOf(token), to);
  followersOf(leader)
    .filter(mine)
    .sort((a, b) => far(a) - far(b))
    .forEach(start);
}
export function registerFollowing() {
  listen("moveToken", (token, movement, operation) => {
    if (!canvas.scene || token.parent !== canvas.scene || !pathsWork()) return;
    note(token, movement, operation);
    allAfter(token);
    // Somebody moved it by hand: it goes its own way again.
    if (leaderOf(token) && mine(token) && !walking.has(token.id))
      stopFollowing(token).catch(err => failed("while following", err));
  });
  listen("updateToken", (token, changes) => {
    if (changes.flags?.[ID]?.[KEY] && mine(token) && setting("enabled")) start(token);
  });
  listen("combatStart", combat => {
    for (const { token } of combat.combatants)
      if (token && leaderOf(token) && mine(token)) stopFollowing(token).catch(err => failed("while following", err));
  });
}
