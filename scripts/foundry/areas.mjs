/**
 * Areas that stay: who is in them, what they do and when. An area is a region that a spell placed, or the space around a
 * creature that a spell brought (`replay.around`). Runs only on the active GM's client.
 */
import { ID, executor } from "../shared.mjs";
import { check } from "../engine/conditions.mjs";
import { act } from "./authority.mjs";
import { context, rulesFor } from "./candidates.mjs";
import { distance, docOf, identifierOf, inside, tokenOf } from "./facts.mjs";
import { Flow } from "./flow.mjs";
import { happen, piece } from "./happen.mjs";
import { Log } from "./log.mjs";
import { giveEffect } from "./effects.mjs";
import { elsewhere } from "./planes.mjs";

/* Areas that hold a condition for as long as someone is inside: Silence, Antimagic Field */

const AREA = "area-";
/** Give the condition to whoever is inside, take it from whoever left. The card would only repeat what the token shows. */
export async function syncAreas(scene, action) {
  if (!scene) return;
  const log = Object.assign(new Log(), { action });
  for (const token of [...scene.tokens].filter(t => t.actor)) {
    // Out of the webs, nothing holds it any more.
    for (const effect of [...token.actor.effects].filter(e => e.flags?.[ID]?.effect?.inArea))
      if (![...scene.regions].some(r => r.flags?.dnd5e?.item === effect.flags[ID].effect.item && inside(token, r)))
        await act("removeEffect", { uuid: effect.uuid });
    const mine = [...token.actor.effects].filter(e => e.flags?.[ID]?.effect?.source?.startsWith(AREA)),
      here = zoneRules(token).filter(
        z =>
          !elsewhere(token.actor) &&
          z.rule.when === "zoneInside" &&
          isIn(token, z.region) &&
          (!z.rule.if || check(z.rule.if, context({ self: token.actor, other: z.activity.actor })))
      ),
      keyOf = z => `${AREA}${z.region.id}`;
    for (const effect of mine)
      if (!here.some(z => keyOf(z) === effect.flags[ID].effect.source))
        await act("removeEffect", { uuid: effect.uuid });
    for (const z of here.filter(z => !mine.some(e => e.flags[ID].effect.source === keyOf(z)))) {
      const { item, activity, rule } = z,
        c = { identifier: keyOf(z), name: item.name, rule, item, actor: activity.actor, ctx: {} };
      await piece(log, item.name, () => giveEffect(token.actor, { ...rule.do.effect, source: keyOf(z) }, c, log));
    }
  }
}
export const areasChanged = scene =>
  happen("area", { title: "Areas" }, (log, action) =>
    log.step("arrive", { scene, token: null, trail: [] }, () => syncAreas(scene, action))
  );

const visited = new Map();
/** The creatures of this scene that came from a spell, each with the item that brought it. */
function* brought(scene) {
  for (const by of scene?.tokens ?? []) {
    const summon = by.actor?.flags?.dnd5e?.summon,
      item = summon?.origin && docOf(summon.origin);
    if (!item?.system?.activities || by.actor.statuses?.has("dead")) continue;
    const activity = item.system.activities.get?.(summon.activity) ?? [...item.system.activities][0];
    if (activity) yield { by, item, activity, level: summon.level };
  }
}
/** Is the token in this area, here or at `position`? */
export function isIn(token, area, position) {
  if (!area.around) return inside(token, area, position);
  const { by, feet } = area.around;
  if (by === token) return false;
  const { width, height, parent, elevation, actor, depth } = token,
    here = position ? { width, height, parent, elevation, actor, depth, ...position } : token;
  return distance(here, by) <= feet;
}
/** Areas placed by a spell, on the token's scene, and the space around what a spell brought. */
export function zoneRules(token) {
  const out = [];
  for (const { by, item, activity, level } of brought(token?.parent))
    for (const rule of rulesFor(item, identifierOf(item)).rules) {
      const feet = rule.holder === "zone" ? rule.do.replay?.around : undefined;
      if (feet === undefined) continue;
      const region = { id: `by-${by.id ?? by.uuid}`, name: item.name, around: { by, feet } };
      out.push({ region, activity, item, rule, level: item.type === "spell" ? level : undefined });
    }
  for (const region of token?.parent?.regions ?? []) {
    const f = region.flags?.dnd5e;
    if (!f?.activity) continue;
    const activity = docOf(f.activity),
      item = activity?.item;
    if (!item) continue;
    for (const rule of rulesFor(item, identifierOf(item)).rules)
      if (rule.holder === "zone" && rule.do.replay?.around === undefined)
        out.push({ region, activity, item, rule, level: f.spellLevel });
  }
  return out;
}
/** Earthquake: it shakes everybody at the end of each of the caster's turns. */
export async function castersAreas(caster, { log, action }) {
  for (const token of [...(tokenOf(caster)?.parent?.tokens ?? [])].filter(t => t.actor))
    await zones(token.actor, "zoneCasterTurnEnd", { log, action, token, from: caster });
}
export async function zones(
  actor,
  when,
  { log, action, token = tokenOf(actor), within = area => isIn(token, area), from }
) {
  // An area is taken to be on the Material Plane.
  if (!token || elsewhere(actor)) return;
  const acting = zoneRules(token).filter(({ rule, region, activity }) => {
    const caster = activity.actor;
    if (rule.when !== when || !rule.do.replay || !within(region) || !caster) return false;
    if ((from && caster !== from) || (caster === actor && rule.if?.hostile)) return false;
    return check(rule.if, context({ self: actor, other: caster, activity }));
  });
  for (const zone of acting) {
    const { rule, region, item } = zone,
      spared = alreadyHit(region, actor, when, rule.do.replay.once);
    // The effects of the same spell do not add up: where two of its areas overlap, the stronger one acts.
    if (spared || strongest(acting, item).region !== region) continue;
    await piece(log, item.name, () => replay(zone, actor, action));
  }
}
/** Of the areas of this spell among these, the one that counts: the higher level, then the higher DC, then the later one. */
export function strongest(zones, item) {
  const power = ({ item, activity, level }) => [level ?? item.system.level ?? 0, Number(activity.save?.dc?.value) || 0],
    id = identifierOf(item);
  return zones
    .filter(z => z.item === item || (item.type === "spell" && z.item.type === "spell" && identifierOf(z.item) === id))
    .reduce((best, z) => {
      const [level, dc] = power(z),
        [bestLevel, bestDc] = power(best);
      return level > bestLevel || (level === bestLevel && dc >= bestDc) ? z : best;
    });
}
/**
 * A creature that enters again in the same turn is spared. `once`: "only once per turn", so one that entered and then
 * ends its turn there is spared too.
 */
function alreadyHit(region, actor, when, once) {
  const key = `${region.id}:${actor.uuid}`,
    now = game.combat?.started ? `${game.combat.round}:${game.combat.turn}` : null;
  const before = !!now && visited.get(key) === now && (["zoneEnter", "zoneArrives"].includes(when) || !!once);
  visited.set(key, now);
  return before;
}
/** The area does its save or damage again, at the level it was cast. */
async function replay({ activity, item, rule, region, level }, actor, parent) {
  const base = item.system.level ?? 0,
    above = Math.max(0, (level ?? base) - base);
  const scaled = above ? (item.scaledClone?.(above) ?? item) : item,
    all = [...scaled.system.activities];
  const { damageType: type, named, type: kind } = rule.do.replay,
    own = scaled.system.activities.get(activity.id);
  const again =
    (named && all.find(a => a.name === named)) ||
    (kind && all.find(a => a.type === kind)) ||
    (type && all.find(a => a.damage?.parts?.some(p => p.types?.has(type)))) ||
    [own, ...["save", "damage"].map(kind => all.find(a => a.type === kind))].find(a =>
      ["save", "damage"].includes(a?.type)
    );
  if (!again) return;
  const flow = new Flow(again, {
    action: executor.start("use", { parent, activity: again, item: again.item, actor: activity.actor }),
    usage: { scaling: above, arc: { targets: [actor.uuid], zone: true, reaction: true } }
  });
  flow.log.because(region.name);
  await flow.run();
}

/* Areas that move: Moonbeam, the spirits around a Cleric, a sphere that rolls */

/** Who is in each region now, by id. */
const occupants = new Map();
const peopleIn = region =>
  new Set([...(region.parent?.tokens ?? [])].filter(t => t.actor && inside(t, region)).map(t => t.id));
const isSpells = region => !!region.flags?.dnd5e?.activity;
/** Remember who is where, without doing anything to anybody. */
export function noteOccupants(regions) {
  for (const region of regions ?? []) if (isSpells(region)) occupants.set(region.id, peopleIn(region));
}
/** A creature that walked is in its new areas because of its own steps. */
export function noteWalker(token) {
  for (const region of token.parent?.regions ?? []) {
    const known = occupants.get(region.id);
    if (!known) continue;
    if (inside(token, region)) known.add(token.id);
    else known.delete(token.id);
  }
}
/** "When the area moves into its space": for whoever was not in it before. */
export async function regionMoved(region) {
  const before = occupants.get(region.id),
    now = peopleIn(region);
  occupants.set(region.id, now);
  await areasChanged(region.parent);
  const reached = before ? [...region.parent.tokens].filter(t => now.has(t.id) && !before.has(t.id)) : [];
  await arrive(reached, area => area.id === region.id);
}
/** What a spell brought has moved: whoever was outside its reach where it started, and is inside now. */
export async function bearerMoved(by, origin) {
  if (![...brought(by.parent)].some(b => b.by === by)) return;
  const { width, height, parent, actor, depth } = by,
    start = { width, height, parent, actor, depth, ...origin };
  const others = [...parent.tokens].filter(t => t.actor && t !== by);
  for (const token of others)
    await arrive([token], area => {
      if (area.around?.by !== by || !isIn(token, area)) return false;
      return !isIn(token, { around: { by: start, feet: area.around.feet } });
    });
}
async function arrive(tokens, within) {
  if (!tokens.length) return;
  await happen("area", { title: "Areas" }, async (log, action) => {
    for (const token of tokens) await zones(token.actor, "zoneArrives", { log, action, token, within });
  });
}
