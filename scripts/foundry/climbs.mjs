/** Leaving the ground: jumps across and up, climbing a wall or a ledge, and what holds a climber there. */
import { ID } from "../shared.mjs";
import { CANNOT_ACT } from "../engine/conditions.mjs";
import { jumpsOf, judgeJump, readLeap } from "../engine/jumps.mjs";
import { markUsed } from "./authority.mjs";
import { activeEffects, effectSource, itemNamed } from "./facts.mjs";
import { movementOf, centreOf, footOf, lieOf, rise, inFight, modesOf } from "./walk.mjs";
import { cellsAlong, moveThrough } from "./opportunity.mjs";
import { happen } from "./happen.mjs";
import { setStatus } from "./effects.mjs";
import { rollSkill } from "./checks.mjs";
import { ethereal } from "./planes.mjs";
import { refuse } from "./tell.mjs";
import { canvasFeet, inFeet, spot } from "./units.mjs";

const unit = () => canvas.scene.grid.distance || 5;
const inScene = canvasFeet;

/* The ground */

/** The height of what is under a place, at `position.elevation` or lower. Null when dnd5e cannot tell. */
function groundAt(token, position) {
  try {
    const { width, height, depth, shape, level } = token._source;
    return (
      token._findSupportingSurface?.({ position: { width, height, depth, shape, level, ...position } })?.elevation ??
      null
    );
  } catch {
    return null;
  }
}
const placeOf = (cell, elevation) => {
  const s = canvas.grid.size;
  return { x: cell.j * s, y: cell.i * s, elevation };
};
const heightNow = token => token._source.elevation ?? 0;

/** Something to climb beside the token: a wall that stops movement, or ground that is higher than it stands. */
function holdOf(token) {
  if (!token.object) return null;
  const foot = footOf(token),
    from = centreOf(foot, foot),
    z = heightNow(token),
    // A floor above its own head is a ceiling, not a ledge.
    above = groundAt(token, placeOf(foot, z + inScene(300)));
  for (const [i, j] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ]) {
    const next = { i: foot.i + i, j: foot.j + j };
    if (token.object.checkCollision(centreOf(next, foot), { origin: from, type: "move", mode: "any" })) return "wall";
    const ledge = groundAt(token, placeOf(next, z + inScene(300)));
    if (ledge !== null && ledge > z && ledge !== above) return "ledge";
  }
  return null;
}
/** A climber holds on, unless it cannot or there is nothing left to hold. */
export function clings(token) {
  if (token?.movementAction !== "climb" || !token.actor) return false;
  if (["prone", ...CANNOT_ACT].some(s => token.actor.statuses?.has(s))) return false;
  return !!holdOf(token);
}
/** After climbing away from the wall: does it hang in the air? */
export function letGo(token) {
  const { actor } = token,
    z = heightNow(token);
  if (token.movementAction !== "climb" || !inFight(token) || z <= 0 || ethereal(actor) || clings(token)) return false;
  const ground = groundAt(token, { x: token._source.x, y: token._source.y, elevation: z });
  return ground !== null && ground < z && !actor.statuses?.has("falling");
}
export const climb = (token, feet) => rise(token, feet, "climb");
/** How far one climb goes from here: { up, down, hold } in the scene's units. The GM knows of ropes the map does not show. */
export function climbsOf(token) {
  const step = 2 * (canvas.scene.grid.distance || 5),
    height = Math.max(0, spot(token).elevation ?? 0),
    hold = holdOf(token),
    flies = modesOf(token).includes("fly"),
    may = !!hold || (height > 0 && !flies) || game.user.isGM;
  return { up: may ? step : 0, down: may ? Math.min(step, height) : 0, hold };
}

/* Jumps */

/** Feet moved on foot right before now, this turn. */
function runUpOf(token) {
  let feet = 0;
  for (const { action, cost } of [...(token.movementHistory ?? [])].reverse()) {
    if (["jump", "fall", "displace", "fly", "swim", "climb", "burrow"].includes(action)) break;
    feet += Number.isFinite(cost) ? cost : 0;
  }
  return inFeet(feet);
}
export function jumpOf(token) {
  const { actor } = token,
    { str, dex } = actor.system.abilities ?? {},
    has = id => !!itemNamed(actor, id),
    bears = id => activeEffects(actor).some(e => effectSource(e).source === id),
    traits = [...actor.items].filter(i => i.type === "feat");
  const said = traits.map(i => i.system.description?.value ?? "").filter(text => /jump/i.test(text));
  return jumpsOf({
    strength: str?.value,
    dexterity: dex?.value,
    ran: runUpOf(token),
    byDexterity: has("second-story-work") || said.some(text => /jump distance[^.]*using[^.]*dexterity/i.test(text)),
    runUp: has("athlete") ? 5 : 10,
    more: bears("peerless-athlete") ? 10 : 0,
    leap: said.map(text => readLeap(text.replace(/<[^>]+>/g, ""))).find(Boolean) ?? null,
    spell: bears("jump") && !rebated(token)
  });
}
/** The spell works once a turn: its cheap jump has left a mark. */
const rebated = token => !!movementOf(token).rebate;

/** What a jump to a cell takes: { why } when it cannot be made. */
export function jumpTo(token, cell) {
  const from = footOf(token),
    z = heightNow(token),
    can = jumpOf(token);
  if (token.actor.statuses?.has("prone")) return { can, why: "It has to stand up first" };
  const across = inFeet(Math.max(Math.abs(cell.i - from.i), Math.abs(cell.j - from.j)) * unit()),
    ledge = groundAt(token, placeOf(cell, z + inScene(can.high))),
    top = Math.max(z, ledge ?? z),
    way = { across, up: inFeet(top - z) },
    { cost, refusal } = judgeJump(way, can);
  if (refusal) return { can, why: refusal.replace(/\.$/, "") };
  if (inScene(cost) > movementOf(token).left + 0.01) return { can, why: "Not enough movement left" };
  const { free, rough } = lieOf(token, cell);
  if (!free) return { can, why: "Someone is standing there" };
  const wall = token.object.checkCollision(centreOf(cell, from), {
    origin: centreOf(from, from),
    type: "move",
    mode: "any"
  });
  if (wall) return { can, why: "A wall is in the way" };
  return { can, way, cost, top, rough };
}
/** A jump to a cell: over creatures and gaps, up to a ledge, not through walls. */
export async function jump(token, cell) {
  const { actor } = token,
    from = footOf(token),
    z = heightNow(token),
    { can, why, way, cost, top, rough } = jumpTo(token, cell);
  if (why) return refuse(token, why);

  const options = { showRuler: false, constrainOptions: { ignoreTokens: true }, [ID]: { checked: true } },
    cells = cellsAlong([placeOf(from, z), placeOf(cell, top)], canvas.grid.size / 2);
  const landed = await moveThrough(token, cells, async (_, to) => {
    const place = { ...cells[to], elevation: to === cells.length - 1 ? top : Math.max(z, cells[to].elevation) };
    await token.move([{ ...placeOf(place, place.elevation), action: "jump" }], options);
    const now = footOf(token);
    return now.i === cells[to].i && now.j === cells[to].j;
  });
  // The spell: whatever the distance, 10 feet of movement.
  const saved = Math.round(way.across + way.up - cost);
  if (landed && can.spell && saved > 0 && inFight(token)) await markUsed(actor, `rebate${saved}`);
  if (landed && rough && way.across > 0) await stumble(token);
  return landed;
}
/** Landing in Difficult Terrain. */
async function stumble(token) {
  const { actor } = token;
  await happen("action", { actor, token, title: "Jump" }, async log => {
    const total = await rollSkill(log, actor, "acr");
    if (total === null) return;
    log.note(`${token.name} lands on difficult ground: Acrobatics ${total} vs DC 10`, total >= 10 ? "check" : "xmark", {
      mark: [actor, total >= 10 ? "Lands well" : "Stumbles", total >= 10, total]
    });
    if (total < 10) await setStatus(actor, "prone", log);
  });
}
