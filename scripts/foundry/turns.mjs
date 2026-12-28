/**
 * What the beginning and the end of a turn bring, and what movement, effects and rests bring. Runs only on the active GM's
 * client, one step at a time. When a turn begins or ends is up to the Director (director.mjs).
 */
import { listen } from "../entrance.mjs";
import { ID, executor, setting } from "../shared.mjs";
import { Lanes } from "../engine/lanes.mjs";
import { failed } from "../diagnostics.mjs";
import { happen, piece } from "./happen.mjs";
import { nameOf } from "./log.mjs";
import { applicable, limitKey } from "../engine/rules.mjs";
import { act, lastHurt, SPARE, weWrite } from "./authority.mjs";
import { gather, gatherTogether } from "./choices.mjs";
import { perform, dealDamage, repeatSave } from "./perform.mjs";
import { Flow } from "./flow.mjs";
import { secondHow, secondly } from "./demands.mjs";
import { dying, hpEdited, land, plummet, restless, withoutRest } from "./hazards.mjs";
import { clings, letGo } from "./climbs.mjs";
import { losesGrip, tornAway } from "./grips.mjs";
import { foundInTheOpen } from "./stunts.mjs";
import { withoutOrders } from "./bonds.mjs";
import { terrain } from "./environment.mjs";
import {
  areasChanged,
  bearerMoved,
  castersAreas,
  isIn,
  noteOccupants,
  noteWalker,
  regionMoved,
  syncAreas,
  zoneRules,
  zones
} from "./areas.mjs";
import { inFight, footOf } from "./walk.mjs";
import { apart, ethereal, clearOf, nearestFree, isPlaneEffect, ETHEREAL } from "./planes.mjs";
import { isEnemy } from "./aim.mjs";
import { AREAS_TWICE } from "../content/errata.mjs";
import { identifierOf, inside, docOf, actorOf, tokenOf } from "./facts.mjs";
import { effectSource, distance, creature } from "./facts.mjs";
import { formulaFor } from "./formulas.mjs";
import { chooseAura } from "./aura-choice.mjs";
import { auras } from "./auras.mjs";
import { rulesFor, context, candidates, othersOf } from "./candidates.mjs";
import { CANNOT_ACT, check } from "../engine/conditions.mjs";
import { trailOf, entersAlong, stepsInside } from "../engine/path.mjs";
import { inFeet, spot } from "./units.mjs";

/** One thing after another, in the order they happened. After three minutes a stuck one no longer holds up the rest. */
const line = new Lanes(180000);
export const inTurn = job => line.run("turns", job).catch(err => failed("in a turn or a move", err));
const inCharge = () => game.users.activeGM?.isSelf && setting("enabled");

/* Turns */

/** Is a use of this creature still going on, here or on a player's screen? */
export const stillActing = actor =>
  executor.running.some(a => a.kind === "use" && !a.parent && a.actor === actor) ||
  game.messages.contents.slice(-10).some(message => {
    const result = message.flags?.[ID]?.result;
    return result?.state === "open" && message.author?.active && docOf(result.item)?.actor === actor;
  });
/** Those in the middle of an action of several parts on this screen: "moves up to half its Speed, and makes one Rend attack". */
const occupied = new Map();
export const isOccupied = actor => (occupied.get(actor?.uuid) ?? 0) > 0;
/** Until work is over, ctor is not done. */
export function occupy({ uuid }, work) {
  const count = by => occupied.set(uuid, (occupied.get(uuid) ?? 0) + by);
  count(1);
  return work.finally(() => count(-1));
}
const TITLES = { turnStart: "Start of turn", turnEnd: "End of turn" };
export const turnMoment = (actor, when) =>
  happen(when, { actor, title: TITLES[when] }, (log, action) =>
    log.step("moment", { when, actor }, () => everythingAt(when, actor, log, action))
  );
/** Each part on its own: an error in one does not take the others away. */
async function everythingAt(when, actor, log, action) {
  if (when === "turnStart") await piece(log, "Aura of Protection", () => chooseAura(actor));
  if (when === "turnStart") await piece(log, "Death saving throw", () => dying(actor, log));
  for (const c of await gather({ self: actor }, when, log)) {
    if (c.effect?.flags?.[ID]?.settled) continue;
    // An effect a previous rule already removed has nothing left to do.
    if (c.effect && !docOf(c.effect.uuid)) continue;
    // It has its own second save, below.
    if (c.rule.do.repeatSave && c.effect?.flags?.[ID]?.effect?.worse) continue;
    await piece(log, c.name, () => perform(c, { target: actor, log }));
  }
  for (const c of auras(actor, {}, when)) await piece(log, c.name, () => perform(c, { target: actor, log }));
  await neighbours(actor, when === "turnStart" ? "otherTurnStart" : "otherTurnEnd", log);
  // Effects made by ARC that say when they repeat their save.
  for (const effect of [...(actor.effects ?? [])]) {
    const mine = effect.flags?.[ID]?.effect;
    // Something before it may have ended this one.
    if (mine?.repeat !== when || !effect.active || !actor.effects.has(effect.id)) continue;
    const again = { identifier: mine.source, name: effect.name, rule: { do: { repeatSave: {} } }, effect, actor },
      c = { ...again, item: docOf(mine.item), src: mine, ctx: { origin: mine.origin } };
    await piece(log, effect.name, () =>
      mine.worse ? secondSave(effect, actor, mine, log) : perform(c, { target: actor, log })
    );
  }
  await zones(actor, when === "turnStart" ? "zoneTurnStart" : "zoneTurnEnd", { log, action });
  if (when === "turnEnd") await castersAreas(actor, { log, action });
  await piece(log, "Terrain", () => terrain(actor, when, log));
  if (when === "turnEnd") await piece(log, "No command", () => withoutOrders(actor, log));
  if (when === "turnEnd") await piece(log, "Hidden", () => foundInTheOpen(tokenOf(actor), log));
}

/** "Second Failure": the Restrained creature is Petrified instead. */
async function secondSave(effect, actor, { worse, origin, item, dc, ability }, log) {
  const activity = docOf(worse.activity),
    next = activity?.item?.effects.get(worse.effect);
  const ended = await repeatSave({}, { effect, actor, ctx: { origin } }, log);
  if (ended !== false || !(next || worse.words)) return;
  log.did(await act("removeEffect", { uuid: effect.uuid }));
  if (!next) return secondly({ item: docOf(item), actor: actorOf(origin), log }, actor, { dc, ability });
  const flow = new Flow(activity);
  flow.log = log;
  await flow.applyEffect(actor, next, secondHow(activity.item, next));
}

/** Creatures that act when someone else's turn starts or ends: Holy Nimbus, Branches of the Tree. */
async function neighbours(actor, when, log) {
  if (!game.combat?.started) return;
  const events = othersOf(actor).map(({ actor: self }) => ({ when, args: () => ({ self, other: actor }) }));
  for (const turn of gatherTogether(events, log).turns)
    for (const c of await turn()) await piece(log, c.name, () => perform(c, { target: actor, log }));
}

/* When a creature can act no more, when an effect is over, and after a rest */

/** "It ends early if you have the Incapacitated condition": whatever `effect` puts an end to on this creature. */
export async function overcome(actor, effect) {
  if (!CANNOT_ACT.some(s => effect.statuses?.has(s))) return;
  await losesGrip(actor, effect);
  const over = applicable(candidates({ self: actor }), "unable");
  if (!over.length) return;
  await happen("effectEnd", { actor, title: "Incapacitated" }, log =>
    log.step("moment", { when: "unable", actor }, async () => {
      for (const c of over) await piece(log, c.name, () => perform(c, { target: actor, log }));
    })
  );
}

/** Haste: Lethargy when it ends. Rules that wait for the end of their own effect. */
async function ended(effect) {
  const actor = effect.parent,
    src = effectSource(effect),
    item = docOf(src.item);
  if (actor?.documentName !== "Actor" || src.concentration) return;
  const rules = rulesFor(item, src.source).rules.filter(r => r.when === "ended" && r.holder === "effect");
  const ctx = { ...context({ self: actor }), origin: src.origin, effectName: effect.name },
    due = rules.filter(r => check(r.if, ctx));
  if (!due.length) return;
  await happen("effectEnd", { actor, title: effect.name }, log =>
    log.step("moment", { when: "ended", actor, effect }, async () => {
      for (const rule of due) {
        const c = { identifier: src.source, name: effect.name, rule, actor, item, src, ctx };
        await piece(log, effect.name, () => perform(c, { target: actor, log }));
      }
    })
  );
}
/** Whatever had less time left than the rest takes. The clock of the world may stand still while they sleep. */
async function wearOff(actor, minutes, log) {
  const over = [...(actor.effects ?? [])].filter(e => {
    const left = e.duration?.secondsRemaining;
    return e.type !== "enchantment" && !e.disabled && typeof left === "number" && left <= minutes * 60;
  });
  // Concentration takes its effects along.
  over.sort((a, b) => b.statuses.has("concentrating") - a.statuses.has("concentrating"));
  for (const effect of over) {
    if (!actor.effects.get(effect.id) || !log.did(await act("removeEffect", { uuid: effect.uuid }))) continue;
    const name = effect.statuses.has("concentrating") ? effect.name.replace(/^[^:]+: /, "") : effect.name;
    log.note(`${name} is over`, "hourglass-end", { mark: [actor, `${name}: over`] });
  }
}
/** New dice for Portent, and counts that start over after a Long Rest. Runs for whoever rested. */
const rested = (actor, when, minutes) =>
  happen("rest", { actor, title: when === "rested" ? "Long Rest" : "Short Rest" }, log =>
    log.step("moment", { when, actor }, async () => {
      if (minutes > 0) await wearOff(actor, minutes, log);
      if (when === "rested" && !restless(actor, when))
        for (const key of Object.keys(actor.flags?.[ID]?.counts ?? {}))
          await act("count", { actor: actor.uuid, key, value: 0 });
      const over = new Set();
      const all = applicable(candidates({ self: actor }), when, log.used(actor), log.dropped(actor)),
        curse = all.find(c => c.rule.do.noRest);
      for (const c of curse ? [curse] : all) {
        // One day of a penalty that was given for several.
        const key = limitKey(c.identifier, c.rule, c.ctx);
        if (key && over.has(key)) continue;
        over.add(key);
        await piece(log, c.name, () => perform(c, { target: actor, log }));
      }
    })
  );

/* Leaving the Ethereal Plane */

/** Back where someone else stands: shunted to the nearest free space, and hurt twice as many feet. */
async function comeBack(actor) {
  if (!setting("ethereal") || actor.statuses?.has("ethereal")) return;
  for (const token of actor.getActiveTokens(false, true)) {
    if (token.movementAction === ETHEREAL) await token.update({ movementAction: null });
    const { grid, tokens, dimensions } = token.parent;
    if (!grid.isSquare) continue;
    const others = [...tokens]
      .filter(t => t !== token && t.actor && !t.actor.statuses?.has("dead") && !apart(t.actor, actor))
      .filter(t => Math.abs((spot(t).elevation ?? 0) - (spot(token).elevation ?? 0)) < (grid.distance || 5))
      .map(footOf);
    const { sceneRect } = dimensions,
      size = grid.size;
    const free = c => sceneRect.contains((c.j + c.w / 2) * size, (c.i + c.h / 2) * size) && clearOf(c, others);
    const found = nearestFree(footOf(token), free);
    if (!found) {
      const about = { actor, token, title: "Ethereal Plane" },
        said = `${token.name} is in an occupied space, and no free one is near. Move it by hand.`;
      await happen("arrival", about, async log => log.note(said, "hand"));
      continue;
    }
    if (!found.steps) continue;
    const feet = Math.round(inFeet(found.steps * (grid.distance || 5))),
      to = { x: found.cell.j * size, y: found.cell.i * size, action: "displace" };
    await happen("arrival", { actor, token, title: "Ethereal Plane" }, async log => {
      if ((await token.move([to], { [ID]: { forced: true } })) === false)
        return log.note(`${token.name} is in an occupied space and could not be moved. Move it by hand.`, "hand");
      log.note(`${token.name} is pushed out of an occupied space, ${feet} ft away`, "ghost");
      await dealDamage(actor, String(feet * 2), "force", log, { label: "Leaving the Ethereal Plane" });
    });
  }
}
async function goEthereal(actor) {
  if (!setting("ethereal")) return;
  for (const token of actor.getActiveTokens(false, true)) await token.update({ movementAction: ETHEREAL });
}

/* Movement. The walk itself is in opportunity.mjs, on the screen of whoever moves; this is what it brings about. */

/** A push goes through the squares in between, whatever Foundry calls it. */
const appears = ({ action }) => action !== "displace" && !!CONFIG.Token?.movement?.actions?.[action]?.teleport;
async function moved(token, movement, { undone = false } = {}) {
  if (!token.actor || !movement?.passed?.waypoints?.length) return;
  // Undo puts a token back: it walks through nothing.
  if (undone) return void (await areasChanged(token.parent));
  const { actor } = token,
    trail = trailOf(movement.origin, movement.passed.waypoints, token.parent.grid.size, appears);
  noteWalker(token);
  await happen("arrival", { actor, token, title: "Movement" }, (log, action) =>
    log.step("arrive", { token, trail }, async () => {
      for (const z of zoneRules(token).filter(z => z.rule.when === "zoneMove"))
        await piece(log, z.item.name, () => dragged(token, z, trail, log));
      await syncAreas(token.parent, action);
      // It enters where one square was outside and the next is inside, also when it goes on and out again.
      const within = r => entersAlong(trail, p => isIn(token, r, p));
      await zones(actor, "zoneEnter", { log, action, token, within });
      await piece(log, "Terrain", () => terrain(actor, "enter", log, { token, within }));
      await approached(token, trail, log);
      // Away from the wall it was climbing: what follows is a fall like any other.
      if (setting("falling") && letGo(token))
        await act("status", { actor: actor.uuid, status: "falling", active: true });
    })
  );
  if (movement.passed.waypoints.some(p => p.action === "displace" || appears(p))) await tornAway(token);
  await bearerMoved(token, movement.origin);
}
/** Spike Growth: damage for every 5 feet inside the area, and only for those. */
async function dragged(token, { region, rule, item, activity }, trail, log) {
  if (ethereal(token.actor)) return;
  const squares = stepsInside(trail, p => inside(token, region, p)),
    feet = inFeet(squares * (token.parent.grid.distance || 5)),
    times = Math.floor(feet / 5 + 0.01),
    { formula, type } = rule.do.damagePer5ft;
  if (times < 1) return;
  const all = formula.replace(/^(\d+)d/, (m, n) => `${n * times}d`);
  await dealDamage(token.actor, all, type, log, { from: activity.actor, label: `${item.name} (${times * 5} ft)` });
}
/** Whoever waited for an enemy to come within reach: a readied attack. */
async function approached(token, trail, log) {
  if (!inFight(token)) return;
  const { actor, width, height, parent } = token,
    at = p => ({ width, height, parent, ...p });
  const near = [...parent.tokens].filter(t => {
    if (!isEnemy(t, token) || !inFight(t)) return false;
    const { reach } = creature(t.actor);
    return distance(t, at(trail.at(-1))) <= reach && distance(t, at(trail[0])) > reach;
  });
  if (!near.length) return;
  const events = near.map(t => ({ when: "approached", args: () => ({ self: t.actor, other: actor }) }));
  for (const turn of gatherTogether(events, log).turns)
    for (const c of await turn()) await piece(log, c.name, () => perform(c, { target: actor, log }));
}

export function registerTurns() {
  listen("moveToken", (token, movement, operation) => {
    if (!inCharge()) return;
    const fell = operation?.dnd5e?.fall?.distance;
    if (fell && setting("falling")) inTurn(() => land(token, fell));
    else if (!operation?.[ID]?.quiet) inTurn(() => moved(token, movement, operation?.[ID]));
  });
  // Hit Points changed by hand. The screen that changes them notes what they were, and the GM's screen acts on it.
  listen("preUpdateActor", (actor, changed, options) => {
    if (changed.system?.attributes?.hp?.value !== undefined || "system.attributes.hp.value" in changed)
      options[ID] = { ...options[ID], hpWas: actor.system.attributes?.hp?.value };
  });
  listen("updateActor", (actor, changed, options) => {
    const was = options?.[ID]?.hpWas;
    if (typeof was === "number" && inCharge() && !weWrite(actor)) inTurn(() => hpEdited(actor, was));
  });
  listen("preCreateActiveEffect", effect => {
    // Nothing falls on the Ethereal Plane, nor while it holds on to a wall.
    if (!setting("enabled") || !effect.statuses?.has("falling")) return;
    if (ethereal(effect.parent) || clings(tokenOf(effect.parent))) return false;
  });
  listen("createActiveEffect", effect => {
    if (inCharge() && isPlaneEffect(effect)) inTurn(() => goEthereal(effect.parent));
  });
  listen("createActiveEffect", effect => {
    if (!inCharge() || !setting("falling") || effect.parent?.documentName !== "Actor") return;
    if (effect.statuses?.has("falling")) inTurn(() => plummet(effect.parent));
  });
  listen("createActiveEffect", effect => {
    const holder = effect.parent;
    if (inCharge() && holder?.documentName === "Actor") inTurn(() => overcome(holder, effect));
  });
  listen("canvasReady", () => noteOccupants(canvas.scene?.regions));
  listen("preCreateRegionBehavior", behavior => {
    const item = docOf(behavior.parent?.flags?.dnd5e?.item);
    if (setting("enabled") && behavior.type === "dnd5e.applyActiveEffect" && AREAS_TWICE.has(identifierOf(item)))
      return false;
  });
  listen("createRegion", region => noteOccupants([region]));
  listen("updateRegion", (region, changed) => {
    if (inCharge() && region.flags?.dnd5e?.activity && "shapes" in changed) inTurn(() => regionMoved(region));
  });
  for (const event of ["createRegion", "deleteRegion"])
    listen(event, region => {
      if (inCharge() && region.flags?.dnd5e?.activity) inTurn(() => areasChanged(region.parent));
    });
  listen("deleteActiveEffect", (effect, options) => {
    if (inCharge() && !options?.[ID]?.quiet) inTurn(() => ended(effect));
    if (inCharge() && isPlaneEffect(effect)) inTurn(() => comeBack(effect.parent));
  });
  listen("dnd5e.preRestCompleted", (actor, result, config) => {
    if (setting("enabled")) withoutRest(actor, result, config);
  });
  listen("dnd5e.restCompleted", (actor, result, config) => {
    if (!setting("enabled")) return;
    const when = result?.longRest || config?.type === "long" ? "rested" : "shortRested";
    rested(actor, when, config?.duration).catch(err => failed("after a rest", err));
  });
}
/** What comes with rolling Initiative. */
export const initiative = actor =>
  happen("combatStart", { actor, title: "Initiative" }, log =>
    log.step("moment", { when: "initiative", actor }, async () => {
      for (const c of await gather({ self: actor }, "initiative", log))
        await piece(log, c.name, () => perform(c, { target: actor, log }));
    })
  );
/** A creature gets its Reaction back at the start of its turn. */
export async function refreshReaction(actor) {
  const spent = Object.entries(actor?.flags?.[ID]?.spent ?? {}).filter(
    ([k, at]) => at && (k === "reaction" || SPARE.test(k))
  );
  if (spent.length) await actor.update(Object.fromEntries(spent.map(([k]) => [`flags.${ID}.spent.${k}`, null])));
}

/** dnd5e posts a prompt when a concentrating creature is hurt; answer it. */
export function registerConcentration() {
  listen("createChatMessage", message => {
    if (!inCharge() || message.type !== "prompt") return;
    const button = message.system.buttons?.find?.(b => b.type === "concentration");
    if (!button) return;
    const actor = message.getAssociatedActor?.();
    if (!actor) return;
    if (setting("playerSaves") === "ask" && actor.hasPlayerOwner) return;
    // Read now: by its turn in the line, someone else may have hurt it.
    const breaker = actorOf(lastHurt.get(actor.uuid));
    inTurn(() =>
      happen("concentration", { actor, title: "Concentration" }, log =>
        concentrate(actor, breaker, button, message, log)
      )
    );
  });
}
async function concentrate(actor, breaker, button, message, log) {
  // Lost already, for example because it dropped to 0 Hit Points.
  if (!actor.concentration?.effects?.size) return void (await message.delete());
  const read = (self, when, other) => applicable(candidates({ self, other }), when, log.used(self), log.dropped(self));
  const against = breaker ? read(breaker, "breaking", actor) : [];
  const rules = [...read(actor, "concentration"), ...against],
    having = key => rules.some(c => c.rule.do[key]);
  for (const c of rules) if (c.rule.do.consume && c.effect) await act("removeEffect", { uuid: c.effect.uuid });
  if (having("autoSucceed")) return void (await message.delete());
  const about = {
    kind: "concentration",
    target: actor,
    source: breaker,
    dc: button.dc,
    ability: button.ability,
    advantage: having("advantage"),
    disadvantage: having("disadvantage"),
    bonus: rules.filter(c => c.rule.do.bonus).map(c => formulaFor(c, c.rule.do.bonus))
  };
  const lowest = Math.max(0, ...rules.map(c => c.rule.do.minD20 ?? 0));
  const roll = await log.step("roll", about, async ({ dc, ability, advantage, disadvantage, bonus }) => {
    const config = {
      target: dc,
      ...(ability ? { ability } : {}),
      ...(advantage || disadvantage ? { advantage: !!advantage, disadvantage: !!disadvantage } : {}),
      rolls: [{ parts: bonus, data: {}, options: lowest ? { minimum: lowest } : {} }]
    };
    return (await actor.rollConcentration(config, { configure: false }, {}))?.[0];
  });
  if (!roll) return;
  await message.delete();
  if (roll.total >= about.dc) return;
  const over = log.did(await act("endConcentration", { actor: actor.uuid }));
  if (over)
    log.note(`${nameOf(actor)} loses Concentration (${roll.total} vs DC ${about.dc})`, "xmark", {
      mark: [actor, "Concentration lost", false, roll.total, "save"]
    });
}
