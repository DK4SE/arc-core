/** The ground and what lies on it: hazards, water, oil and webs that burn, and the lights creatures carry. */
import { listen } from "../entrance.mjs";
import { ID, setting } from "../shared.mjs";
import { FUELS, LIGHTS, burnsUntil, isOut, cellKey, standsIn, hazardOf } from "../engine/terrain.mjs";
import { act } from "./authority.mjs";
import { afford, handOrAsk } from "./legality.mjs";
import { noHandFor } from "./hands.mjs";
import { docOf, identifierOf, inside, kindlesFast, tokenOf } from "./facts.mjs";
import { onGround } from "./sight.mjs";
import { ethereal } from "./planes.mjs";
import { dealDamage } from "./perform.mjs";
import { rollSave } from "./saves.mjs";
import { nameOf } from "./log.mjs";
import { footOf, inFight, centreOf } from "./walk.mjs";
import { happen, piece } from "./happen.mjs";
import { canvasFeet } from "./units.mjs";

/* Items that do something to the place, or that shine */

/** What stands in for an activity's own work (see actionOf in basic-actions.mjs), or null. */
export function usesFor(activity) {
  const { item, type } = activity,
    id = item && identifierOf(item);
  if (LIGHTS[id] && type === "utility")
    return { run: (token, how) => toggleLight(token, item, how), instead: true, noArea: true };
  if (id === "oil" && type === "damage" && setting("environment"))
    return { run: (token, { results } = {}) => pourOil(token, results?.templates), instead: true, area: true };
  return null;
}
async function pourOil(token, areas) {
  for (const area of [areas ?? []].flat().filter(Boolean)) {
    await happen("action", { actor: token.actor, token, title: "Oil" }, async log => {
      log.did(await act("fuel", { uuid: area.uuid, fuel: "oil" }));
      log.note(`${token.name} pours oil on the ground. It can be set on fire from the menu on that square.`, "droplet");
    });
  }
}

/** Using it from the sheet: dnd5e must not take one as well, for lighting it does. */
export const paysByBurning = ({ item, type }) => type === "utility" && !!LIGHTS[item && identifierOf(item)]?.burns;
const litOf = token => token.flags?.[ID]?.light ?? null;
/** Lights on the sheet of a token, with the one that burns now. The last torch is not in the inventory any more. */
export const lightsOf = token =>
  [...(token.actor?.items ?? [])]
    .filter(i => LIGHTS[identifierOf(i)])
    .map(item => ({
      item,
      lit: litOf(token)?.item === item.id,
      left: LIGHTS[identifierOf(item)].burns ? (item.system.quantity ?? 1) : null,
      // The world time at which it burns out.
      until: litOf(token)?.item === item.id ? (litOf(token).until ?? null) : null,
      why: litOf(token)?.item === item.id ? null : noHandFor(token.actor, item.name, { light: true })
    }))
    .filter(({ item, lit }) => lit || (item.system.quantity ?? 1) > 0);
/** Light it, or put it out. */
export async function toggleLight(token, item, { paid = false } = {}) {
  const lit = litOf(token)?.item === item.id,
    { actor } = token,
    { bright, dim, angle = 360, burns } = LIGHTS[identifierOf(item)];
  if (!lit && burns && !((item.system.quantity ?? 0) > 0))
    return void ui.notifications.warn(`${token.name} has no ${item.name} left.`);
  if (!lit && !(await handOrAsk(item.name, noHandFor(actor, item.name, { light: true })))) return;
  const pays = paid ? () => {} : await afford(actor, item.name, "utilize", { bonus: !lit && kindlesFast(actor, item) });
  if (!pays) return;
  await happen("action", { actor, token, title: item.name }, async log => {
    await pays(log);
    const scale = canvasFeet(1),
      light = lit
        ? null
        : { item: item.id, bright: bright * scale, dim: dim * scale, angle, ...(burns ? { burns } : {}) };
    if (log.did(await act("light", { token: token.uuid, light })))
      log.note(
        `${token.name} ${lit ? "puts out" : "lights"} ${item.name}${!lit && burns ? `: ${item.system.quantity} left` : ""}`,
        lit ? "moon" : "fire"
      );
  });
}

/** Puts out the lights for which this is true, on every scene. */
async function lightsOut(over, why) {
  for (const scene of game.scenes ?? [])
    for (const token of scene.tokens) {
      const light = litOf(token);
      if (!light || !over(light, token)) continue;
      await happen("action", { actor: token.actor, token, title: "Light" }, async log => {
        if (log.did(await act("light", { token: token.uuid, light: null }))) log.note(`${token.name}: ${why}`, "moon");
      });
    }
}
/** A torch burns down as time goes by, and one that leaves the inventory shines no more. */
export function registerLights() {
  const ours = () => game.users.activeGM?.isSelf && setting("enabled");
  const go = (over, why) => ours() && lightsOut(over, why).catch(err => console.error(`${ID} | lights`, err));
  listen("updateWorldTime", now => go(({ until }) => until <= now, "the light has burned down"));
  listen("deleteItem", item =>
    go(
      ({ item: id }, { actor }) => id === item.id && !!actor && actor.uuid === item.actor?.uuid,
      `${item.name} is gone, and its light with it`
    )
  );
  // Its picture on the token, taken off by hand or by Foundry when the time is up.
  const gone = effect => {
    const mine = effect.flags?.[ID]?.light;
    if (mine) go(({ item }, { uuid }) => uuid === mine.token && item === mine.item, `${effect.name} is out`);
  };
  listen("deleteActiveEffect", gone);
  listen("updateActiveEffect", (effect, changes) => changes.disabled && gone(effect));
}

/* Fire */

const burningOf = region => region.flags?.[ID]?.burning ?? null;
/** "oil" or "web", when this region can burn. */
function fuelOf(region) {
  const own = region.flags?.[ID]?.fuel;
  if (own) return own;
  const item = docOf(region.flags?.dnd5e?.item);
  return item && identifierOf(item) === "web" ? "web" : null;
}
const holds = (region, cell) => {
  const { bottom } = region.elevation ?? {};
  try {
    void region.polygonTree;
    return region.testPoint({ ...centreOf(cell), elevation: Number.isFinite(bottom) ? bottom : 0 });
  } catch {
    return false;
  }
};
/** The squares of an area. None of the ones that burn is larger than this. */
const REACH = 12;
function cellsIn(region) {
  const s = canvas.grid.size,
    [shape] = region.shapes ?? [],
    at = { i: Math.floor((shape?.y ?? 0) / s), j: Math.floor((shape?.x ?? 0) / s) },
    out = [];
  if (!shape) return out;
  for (let i = at.i - REACH; i <= at.i + REACH; i++)
    for (let j = at.j - REACH; j <= at.j + REACH; j++) if (holds(region, { i, j })) out.push({ i, j });
  return out;
}
const now = () => (game.combat?.started ? { round: game.combat.round, turn: game.combat.turn ?? 0 } : null);

/** Something here that would burn and does not yet: { region, fuel }, or null. */
function fuelAt(cell) {
  if (!setting("environment")) return null;
  for (const region of canvas.scene.regions) {
    const fuel = fuelOf(region);
    if (fuel && !burningOf(region)?.cells.includes(cellKey(cell)) && holds(region, cell)) return { region, fuel };
  }
  return null;
}
async function ignite(region, fuel, touched, log) {
  const cells = (FUELS[fuel].whole ? cellsIn(region) : touched).map(cellKey);
  if (!cells.length) return;
  const until = burnsUntil(fuel, now());
  if (log.did(await act("ignite", { uuid: region.uuid, cells, until }))) log.note(`${FUELS[fuel].name}!`, "fire");
}
/** From the menu: a torch or a tinderbox put to the square beside it. */
async function setFireTo(token, cell) {
  const { actor } = token,
    found = fuelAt(cell),
    pays = found && (await afford(actor, "Set on fire", "utilize"));
  if (!pays) return;
  await happen("action", { actor, token, title: "Set on fire" }, async log => {
    await pays(log);
    await ignite(found.region, found.fuel, [cell], log);
  });
}
/** Fire that covers an area reaches what lies there. */
export async function fireOver(areas, log) {
  if (!setting("environment") || !areas.length || !canvas?.scene) return;
  for (const region of [...canvas.scene.regions]) {
    const fuel = fuelOf(region);
    if (!fuel || areas.includes(region)) continue;
    const burning = burningOf(region)?.cells ?? [],
      touched = cellsIn(region).filter(c => !burning.includes(cellKey(c)) && areas.some(area => holds(area, c)));
    if (touched.length) await piece(log, FUELS[fuel].name, () => ignite(region, fuel, touched, log));
  }
}
/** After a turn: fires whose time has come. Oil is gone, webs have holes. Runs at the GM. */
export async function burnOut(combat) {
  const at = { round: combat.round, turn: combat.turn ?? 0 };
  for (const region of [...((combat.scene ?? canvas.scene)?.regions ?? [])]) {
    const burning = burningOf(region),
      fuel = burning && fuelOf(region);
    if (!fuel) continue;
    // Lit before the fight: its rounds are counted from here.
    if (!burning.until) await region.update({ [`flags.${ID}.burning.until`]: burnsUntil(fuel, at) });
    else if (isOut(burning.until, at)) await consumed(region, fuel, burning.cells);
  }
}
async function consumed(region, fuel, cells) {
  const left = FUELS[fuel].whole ? [] : cellsIn(region).filter(c => !cells.includes(cellKey(c)));
  if (!left.length) return void (await region.delete());
  const s = canvas.grid.size,
    holes = cells.map(key => {
      const [i, j] = key.split(",").map(Number);
      return { type: "rectangle", x: j * s, y: i * s, width: s, height: s, rotation: 0, hole: true };
    });
  await region.update({
    shapes: [...region.toObject().shapes, ...holes],
    color: region.flags[ID].burning.color,
    [`flags.${ID}.burning`]: null
  });
}

/* Whoever stands there */

/** The same place hurts a creature once in a turn, whether it entered or stayed. */
const struck = new Map();
function firstTime(region, actor) {
  const at = now(),
    key = `${region.id}:${actor.uuid}`,
    stamp = at && `${game.combat.id}:${at.round}:${at.turn}`;
  if (stamp && struck.get(key) === stamp) return false;
  struck.set(key, stamp);
  return true;
}
/**
 * Hazards, fires and water, for one creature.
 * @param {string} when  "enter", "turnStart" or "turnEnd"
 * @param {object} about  `within(region)`: did it come into this area? By default: is it there now?
 */
export async function terrain(actor, when, log, { token = tokenOf(actor), within = r => inside(token, r) } = {}) {
  if (!setting("environment") || !token || ethereal(actor)) return;
  if (actor.statuses?.has("burning") && onGround(token, "water")) {
    log.did(await act("status", { actor: actor.uuid, status: "burning", active: false }));
    log.note(`The water puts out the fire on ${nameOf(actor)}`, "water");
  }
  for (const region of [...(token.parent?.regions ?? [])]) {
    const hazard = hazardOf(region.flags?.[ID]?.environment, when);
    if (hazard && within(region) && firstTime(region, actor))
      await piece(log, region.name, () => suffer(actor, region.name, hazard, log));
    const burning = burningOf(region),
      fuel = burning && FUELS[fuelOf(region)];
    if (fuel?.when.includes(when) && within(region) && standsIn(footOf(token), burning.cells))
      if (firstTime(region, actor))
        await piece(log, fuel.name, () => dealDamage(actor, fuel.formula, "fire", log, { label: fuel.name }));
  }
}
async function suffer(actor, label, { formula, type, save }, log) {
  let multiplier = 1;
  if (save) {
    const result = await rollSave({ target: actor, ability: save.ability, dc: save.dc, log });
    if (!result) return;
    log.save(actor, save.ability, save.dc, result, ` (${label})`);
    if (result.success) multiplier = save.half && !result.evasion ? 0.5 : 0;
  }
  if (multiplier) await dealDamage(actor, formula, type, log, { multiplier, label });
}

/** Entries for the menu on a square: { label, icon, run }. */
export function groundEntries(token, cell) {
  const foot = footOf(token),
    beside = cell.i >= foot.i - 1 && cell.i <= foot.i + foot.h && cell.j >= foot.j - 1 && cell.j <= foot.j + foot.w,
    found = beside ? fuelAt(cell) : null;
  return found
    ? [
        {
          label: `Set the ${found.fuel === "web" ? "webs" : "oil"} on fire${inFight(token) ? " (action)" : ""}`,
          icon: "fire",
          run: () => setFireTo(token, cell)
        }
      ]
    : [];
}
