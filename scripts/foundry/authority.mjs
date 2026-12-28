/**
 * Everything that changes a document goes through here. If this client may not do it, the active GM does.
 * Each operation returns what is needed to undo it, and the GM checks what players ask for.
 */
import { ID, setting } from "../shared.mjs";
import { CANNOT_ACT } from "../engine/conditions.mjs";
import { Lanes } from "../engine/lanes.mjs";
import { docOf, actorOf, activeEffects, effectSource } from "./facts.mjs";
import { mayAsk } from "./permits.mjs";
import { canvasFeet, spot } from "./units.mjs";

export const hpOf = a => {
  const h = a.system.attributes?.hp ?? {};
  return { value: h.value ?? 0, temp: h.temp ?? 0 };
};
/** Asked for on the strength of something that has changed since. Whoever asked has to look again. */
const STALE = { op: "none", why: "STALE" };
/** Removing an effect this way is bookkeeping: nothing that happens "when it ends" follows. */
const QUIET = { [ID]: { quiet: true } };
/** An effect as it is now, and what dnd5e deletes along with it, so that Undo can put all of it back. */
function snapshot(effect) {
  const also = (effect.getDependents?.() ?? [])
    .filter(d => d.documentName && d.parent)
    .map(d => ({ parent: d.parent.uuid, type: d.documentName, data: d.toObject() }));
  return { op: "restore", parent: effect.parent.uuid, data: effect.toObject(), ...(also.length ? { also } : {}) };
}
/** What dnd5e adds by itself to a condition: whoever falls Unconscious is Prone as well. Undo takes both. */
async function withCompany(actor, job) {
  const before = new Set([...(actor.effects ?? [])].map(e => e.id)),
    made = await job(),
    came = [...(actor.effects ?? [])].filter(e => !before.has(e.id) && e.id !== made?.id).map(e => e.uuid);
  return { made, ...(came.length ? { came } : {}) };
}
/** Who damaged a creature last. dnd5e's request for a Concentration save does not say. Kept in memory only. */
export const lastHurt = new Map();
export const OPS = {
  async damage({ actor: uuid, parts, multiplier = 1, message, ignore = [], by = null, expect = null }) {
    const actor = actorOf(uuid);
    if (!actor?.system?.attributes?.hp) return null;
    const before = hpOf(actor);
    if (expect && (expect.value !== before.value || expect.temp !== before.temp)) return STALE;
    lastHurt.set(actor.uuid, by);
    const damages = parts.map(p => ({
      value: Number(p.value) || 0,
      type: p.type,
      properties: new Set(p.properties ?? [])
    }));
    const options = { multiplier, isDelta: true, originatingMessage: docOf(message) ?? undefined };
    // True: everything was counted already (wounds.mjs).
    if (ignore === true) options.ignore = true;
    else if (ignore.length) options.ignore = { resistance: new Set(ignore) };
    // What reaches it, also when there are no Hit Points left to lose.
    const full = Math.max(0, Math.floor(actor.calculateDamage?.(damages, options)?.amount ?? 0));
    await actor.applyDamage(damages, options);
    const after = hpOf(actor),
      value = after.value - before.value,
      temp = after.temp - before.temp;
    // dnd5e lets other modules refuse damage. What was already at 0 has nothing to lose.
    const refused = full > 0 && !value && !temp && before.value + before.temp > 0;
    return { op: "hp", actor: uuid, value, temp, now: after.value, full, ...(refused ? { why: "REFUSED" } : {}) };
  },
  /** `lose`: that many fewer than there are now. */
  async hp({ actor: uuid, value, temp, lose }) {
    const actor = actorOf(uuid);
    if (!actor) return null;
    const before = hpOf(actor),
      update = {};
    if (lose > 0) value = Math.max(0, before.value - lose);
    if (value !== undefined) {
      const { max = Infinity, tempmax = 0 } = actor.system.attributes.hp,
        most = Math.max(before.value, max + tempmax);
      update["system.attributes.hp.value"] = Math.min(value, most);
    }
    if (temp !== undefined && temp > before.temp) update["system.attributes.hp.temp"] = temp;
    if (Object.keys(update).length) await actor.update(update);
    const after = hpOf(actor);
    return {
      op: "hp",
      actor: uuid,
      value: after.value - before.value,
      temp: after.temp - before.temp,
      now: after.value
    };
  },
  /** Something that was not there before: the berries of Goodberry. */
  async conjure({ actor: uuid, data }) {
    const [made] = (await actorOf(uuid)?.createEmbeddedDocuments("Item", [data])) ?? [];
    return made ? { op: "conjure", uuid: made.uuid, name: made.name } : null;
  },
  /** A Hit Point maximum that a creature drained. dnd5e gives it back after a Long Rest. */
  async maximum({ actor: uuid, value }) {
    const actor = actorOf(uuid),
      hp = actor?.system.attributes?.hp;
    if (!hp) return null;
    const was = hp.tempmax ?? 0,
      left = Math.max(0, (hp.max ?? 0) + was + value);
    const lost = Math.max(0, hp.value - left);
    await actor.update({
      "system.attributes.hp.tempmax": was + value,
      "system.attributes.hp.value": hp.value - lost
    });
    return { op: "maximum", actor: uuid, value, lost };
  },
  async exhaustion({ actor: uuid, delta }) {
    const actor = actorOf(uuid);
    if (!actor) return null;
    if (delta > 0 && actor.system.traits?.ci?.value?.has?.("exhaustion")) return { op: "none", immune: true };
    // What is written on the sheet: dnd5e reads the level back from an effect, which it makes a moment later.
    const level = () => (actor._source ?? actor).system?.attributes?.exhaustion ?? 0,
      was = level(),
      now = Math.clamp(was + delta, 0, CONFIG.DND5E.conditionTypes?.exhaustion?.levels ?? 6);
    if (now === was) return null;
    await actor.update({ "system.attributes.exhaustion": now });
    if (level() === was) return { op: "none", why: "REFUSED" };
    return { op: "exhaustion", actor: uuid, delta: now - was, now };
  },
  async effect({ actor: uuid, data }) {
    const actor = actorOf(uuid);
    if (!actor) return null;
    const immune = actor.system.traits?.ci?.value;
    if (data.statuses?.length && immune?.size && data.statuses.every(s => immune.has(s)))
      return { op: "none", immune: true };
    // Immune to one of its conditions: the others still come.
    const kept = [...(data.statuses ?? [])].filter(s => !immune?.has(s));
    if (kept.length < (data.statuses?.length ?? 0)) data = { ...data, statuses: kept };
    const key = data.flags?.[ID]?.effect;
    const old = key
      ? actor.effects.filter(e => {
          const f = e.flags?.[ID]?.effect;
          return f && f.source === key.source && f.origin === key.origin && f.part === key.part;
        })
      : [];
    // "keep": the first one stays. "multi": each stands by itself. Otherwise the new one takes its place.
    if (key?.stack === "keep" && old.length) return { op: "none", why: "ALREADY" };
    if (key?.stack === "multi") old.length = 0;
    const replaced = old.map(snapshot);
    if (old.length)
      await actor.deleteEmbeddedDocuments(
        "ActiveEffect",
        old.map(e => e.id),
        QUIET
      );
    const { made, came } = await withCompany(
      actor,
      async () => (await actor.createEmbeddedDocuments("ActiveEffect", [data]))[0]
    );
    if (!made) return null;
    return {
      op: "effect",
      uuid: made.uuid,
      name: made.name,
      ...(replaced.length ? { replaced } : {}),
      ...(came ? { came } : {})
    };
  },
  /** dnd5e makes it. The same spell again ends the one before, unless it may be on several. */
  async enchant({ uuid, activity: from, profile, message: card }) {
    const item = docOf(uuid),
      activity = docOf(from),
      message = docOf(card);
    if (!item || !activity?.applyEnchantment) return null;
    const several = Number(activity.target?.affects?.count) > 1,
      old = several ? [] : [...(activity.appliedEnchantments ?? [])].filter(e => e.parent),
      replaced = old.map(snapshot);
    for (const e of old) await e.delete();
    const concentration = activity.actor?.effects.get(message?.system?.concentration),
      made = await activity.applyEnchantment(profile, item, { chatMessage: message, concentration, strict: false });
    if (made) return { op: "effect", uuid: made.uuid, name: made.name, ...(replaced.length ? { replaced } : {}) };
    for (const entry of replaced) await putBack(entry);
    return null;
  },
  async removeEffect({ uuid }) {
    const e = docOf(uuid);
    if (!e) return null;
    const entry = snapshot(e);
    await e.delete();
    return entry;
  },
  /** With everything the spells brought. */
  async endConcentration({ actor: uuid }) {
    const actor = actorOf(uuid),
      held = [...(actor?.concentration?.effects ?? [])].map(e => ({ id: e.id, entry: snapshot(e) }));
    if (!held.length) return null;
    const over = await actor.endConcentration(),
      entries = held.filter(h => over.some(e => e.id === h.id)).map(h => h.entry);
    return entries.length ? { op: "restoreAll", entries } : null;
  },
  /** Only areas that dnd5e placed for an activity can be removed this way. */
  async clearAreas({ areas }) {
    for (const uuid of areas) {
      const r = docOf(uuid);
      if (r?.documentName === "Region" && r.flags?.dnd5e?.activity) await r.delete();
    }
    return null;
  },
  /** Something counted on an effect: the images of Mirror Image, the dice of a ward. */
  /** `start`: how many there are when nothing was written yet. The last one takes the effect with it. */
  async charges({ uuid, key = "charges", delta = -1, start = 0 }) {
    const effect = docOf(uuid);
    if (!effect || !["images", "charges"].includes(key)) return null;
    const was = effect.flags?.[ID]?.[key] ?? null,
      left = (was ?? start) + delta;
    if (left <= 0) return OPS.removeEffect({ uuid });
    await effect.update({ [`flags.${ID}.${key}`]: left });
    return { op: "charges", uuid, key, delta, start };
  },
  /** Dice rolled in advance and kept on the item: Portent. */
  async dice({ uuid, dice, expect = null }) {
    const item = docOf(uuid);
    if (item?.documentName !== "Item") return null;
    const was = item.flags?.[ID]?.dice ?? [];
    if (expect && expect.join() !== was.join()) return STALE;
    await item.update({ [`flags.${ID}.dice`]: dice.map(Number).filter(n => n >= 1 && n <= 20) });
    return { op: "dice", uuid, was };
  },
  /** How often something happened since the last Long Rest. */
  async count({ actor: uuid, key, value }) {
    const actor = actorOf(uuid),
      was = actor?.flags?.[ID]?.counts?.[key] ?? 0;
    await actor?.update({ [`flags.${ID}.counts.${key}`]: value ?? was + 1 });
    return { op: "count", actor: uuid, key, was };
  },
  /** The GM's client compares with the hidden DC. */
  async door({ wall: uuid, way, total }) {
    const wall = docOf(uuid),
      lock = wall?.flags?.[ID]?.lock ?? {},
      dc = Number(way === "pick" ? lock.dc : lock.force) || 15,
      { OPEN, CLOSED } = CONST.WALL_DOOR_STATES;
    if (way === "find") {
      if (wall?.door !== CONST.WALL_DOOR_TYPES.SECRET || !(total >= (Number(lock.secret) || Infinity))) return false;
      await wall.update({ door: CONST.WALL_DOOR_TYPES.DOOR });
      return true;
    }
    if (["open", "close"].includes(way)) {
      const [from, to] = way === "open" ? [CLOSED, OPEN] : [OPEN, CLOSED];
      if (!wall?.door || wall.ds !== from) return false;
      await wall.update({ ds: to });
      return true;
    }
    if (wall?.ds !== CONST.WALL_DOOR_STATES.LOCKED || (way !== "key" && !(total >= dc))) return false;
    await wall.update({ ds: CONST.WALL_DOOR_STATES.OPEN });
    return true;
  },
  /**
   * A light in the hand of a token: { item, bright, dim, angle }, or null to put it out.
   * `burns`: it lasts that many seconds, and lighting it takes one from the inventory.
   */
  async light({ token: uuid, light }) {
    const token = docOf(uuid);
    if (token?.documentName !== "Token") return null;
    const { burns } = light ?? {},
      stock = burns ? token.actor?.items.get(String(light.item)) : null,
      had = stock?.system.quantity ?? 0;
    if (burns && had < 1) return null;
    const mine = token.flags?.[ID]?.light ?? null;
    if (!light && !mine) return null;
    const before = token.toObject().light,
      // One light takes the place of another: remember what the token had without any.
      plain = mine?.plain ?? before,
      size = v => Math.clamp(Number(v) || 0, 0, 200);
    const shines = light && {
      bright: size(light.bright),
      dim: size(light.dim),
      angle: Math.clamp(Number(light.angle) || 360, 1, 360),
      color: "#ffb35c",
      alpha: 0.25,
      animation: { type: "torch", speed: 2, intensity: 2 }
    };
    await token.update({
      light: shines || plain,
      [`flags.${ID}.light`]: light
        ? { item: String(light.item), plain, ...(burns ? { until: (game.time?.worldTime ?? 0) + Number(burns) } : {}) }
        : null
    });
    if (stock) await stock.update({ "system.quantity": had - 1 });
    await showLight(token);
    return { op: "light", token: uuid, was: before, flag: mine, ...(stock ? { spent: stock.uuid } : {}) };
  },
  /** An area on the ground that can burn. Only for areas that dnd5e placed. */
  async fuel({ uuid, fuel }) {
    const region = docOf(uuid);
    if (!region?.flags?.dnd5e?.activity || fuel !== "oil") return null;
    await region.update({ [`flags.${ID}.fuel`]: fuel, name: "Oil", color: "#6b5a3a" });
    return { op: "fuel", uuid };
  },
  async ignite({ uuid, cells, until }) {
    const region = docOf(uuid);
    if (region?.documentName !== "Region" || !Array.isArray(cells)) return null;
    const was = region.flags?.[ID]?.burning ?? null,
      color = was?.color ?? String(region.toObject().color ?? "#888888");
    const all = [...new Set([...(was?.cells ?? []), ...cells.map(String)])];
    await region.update({ [`flags.${ID}.burning`]: { cells: all, until: until ?? null, color }, color: "#ff6a00" });
    return { op: "ignite", uuid, was, color };
  },
  async status({ actor: uuid, status, active, overlay = false }) {
    const actor = actorOf(uuid);
    if (!actor) return null;
    if (!!actor.statuses?.has(status) === active) return { op: "none", why: "ALREADY" };
    if (active && actor.system.traits?.ci?.value?.has?.(status)) return { op: "none", immune: true };
    await actor.toggleStatusEffect(status, { active, overlay });
    // Another module may have said no.
    if (!!actor.statuses?.has(status) !== active) return { op: "none", why: "REFUSED" };
    if (status === "dead")
      for (const c of game.combat?.combatants ?? []) if (c.actor?.uuid === uuid) await c.update?.({ defeated: active });
    return { op: "status", actor: uuid, status, was: !active };
  },
  async item({ uuid, path, delta }) {
    // Only counters of spent uses can be changed this way.
    const item = docOf(uuid);
    if (!item || !/^system\.(uses|resources\.legres|activities\.\w+\.uses)\.spent$/.test(path)) return null;
    // The activities are a collection: a path does not go through it.
    const [, own] = /^system\.activities\.(\w+)\./.exec(path) ?? [],
      activity = own && [...(item.system.activities ?? [])].find(a => a.id === own);
    if (own && !activity) return null;
    const now = (own ? activity.uses?.spent : foundry.utils.getProperty(item, path)) ?? 0,
      then = Math.max(0, now + delta),
      most = Number(own ? activity.uses?.max : foundry.utils.getProperty(item, path.replace(/spent$/, "max")));
    // Somebody else has used the last one meanwhile.
    if (delta > 0 && most > 0 && then > most) return STALE;
    await item.update({ [path]: then });
    // What really changed: Undo must not spend uses that never came back.
    return { op: "item", uuid, path, delta: then - now };
  },
  async slot({ actor: uuid, key, delta = -1 }) {
    const actor = actorOf(uuid),
      now = actor?.system.spells?.[key]?.value ?? 0;
    if (delta < 0 && now < 1) return null;
    await actor.update({ [`system.spells.${key}.value`]: now + delta });
    return { op: "slot", actor: uuid, key, delta };
  },
  async inspiration({ actor: uuid, value = false }) {
    const actor = actorOf(uuid),
      was = !!actor?.system.attributes?.inspiration;
    if (!actor || was === value) return null;
    await actor.update({ "system.attributes.inspiration": value });
    return { op: "inspiration", actor: uuid, was };
  },
  async mark({ actor: uuid, key, stamp }) {
    const actor = actorOf(uuid);
    if (!actor) return null;
    key = cleanKey(key);
    const was = spentFlags(actor)[key] ?? null;
    await actor.update({ [`flags.${ID}.spent.${key}`]: stamp });
    return { op: "mark", actor: uuid, key, stamp, was };
  },
  /** Death saving throws that were lost or won. */
  async death({ actor: uuid, failure, success }) {
    const actor = actorOf(uuid),
      death = actor?.system.attributes?.death;
    if (!death) return null;
    const was = { failure: death.failure ?? 0, success: death.success ?? 0 };
    const now = { failure: failure ?? was.failure, success: success ?? was.success };
    await actor.update({
      "system.attributes.death.failure": now.failure,
      "system.attributes.death.success": now.success
    });
    return { op: "death", actor: uuid, was };
  },
  /** Straight up. dnd5e notices by itself when nothing holds it there. */
  async lift({ token: uuid, feet }) {
    const token = docOf(uuid);
    if (!token) return null;
    const { x, y, elevation = 0 } = spot(token),
      up = canvasFeet(feet);
    const all = await token.move([{ x, y, elevation: elevation + up, action: "displace" }], {
      [ID]: { forced: true }
    });
    const risen = all === false ? Math.round(((spot(token).elevation ?? 0) - elevation) / canvasFeet(1)) : feet;
    return risen ? { op: "move", token: uuid, x, y, elevation, feet: risen } : { op: "none", why: "REFUSED" };
  },
  /** To this very spot, walls or not: two creatures that swap places. */
  async place({ token: uuid, x, y, elevation }) {
    const token = docOf(uuid);
    if (!token) return null;
    const { x: wasX, y: wasY, elevation: height } = spot(token),
      was = { x: wasX, y: wasY, elevation: height ?? 0 };
    if ((await token.move([{ x, y, elevation, action: "displace" }], { [ID]: { forced: true } })) === false)
      return { op: "none", why: "REFUSED" };
    return { op: "move", token: uuid, ...was };
  },
  /** Alert: two combatants trade places. */
  async swapInitiative({ actor: uuid, other }) {
    const { combat } = game,
      [a, b] = [uuid, other].map(id => combat?.combatants.find(c => c.actor?.uuid === id));
    if (!a || !b || !Number.isFinite(a.initiative) || !Number.isFinite(b.initiative)) return null;
    // Before anyone has acted, the turn goes to whoever is first now.
    const fresh = combat.round <= 1 && !combat.turn;
    await combat.updateEmbeddedDocuments("Combatant", [
      { _id: a.id, initiative: b.initiative },
      { _id: b.id, initiative: a.initiative }
    ]);
    if (fresh && combat.turn) await combat.update({ turn: 0 });
    return { op: "swapInitiative", actor: uuid, other };
  },
  async initiative({ actor: uuid, delta }) {
    const { combat } = game,
      one = combat?.combatants.find(c => c.actor?.uuid === uuid);
    if (!one || !Number.isFinite(one.initiative)) return null;
    const fresh = combat.round <= 1 && !combat.turn;
    await one.update({ initiative: one.initiative + delta });
    if (fresh && combat.turn) await combat.update({ turn: 0 });
    return { op: "initiative", actor: uuid, delta };
  },
  async push({ token: uuid, from, feet }) {
    const token = docOf(uuid),
      source = docOf(from);
    if (!token || !source) return null;
    const grid = token.parent.grid,
      step = grid.size,
      // Squares are 5 feet on every map, also where they are written as 1.5 m.
      unit = (grid.distance || 5) / canvasFeet(1),
      n = Math.floor(Math.abs(feet) / unit + 0.01);
    const mid = t => ({ x: spot(t).x + (t.width * step) / 2, y: spot(t).y + (t.height * step) / 2 });
    const a = mid(source),
      b = mid(token),
      sign = feet < 0 ? -1 : 1;
    const big = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    // On the same spot, such as one above the other, there is no way that leads away.
    if (!big) return { op: "none", why: "NO_ROOM" };
    const start = { x: spot(token).x, y: spot(token).y },
      // Would it stand on whoever pulls it? A big creature takes more than one square.
      over = (from, long, to, wide) => from < to + (wide - 0.1) * step && to < from + (long - 0.1) * step,
      upon = to =>
        over(to.x, token.width, spot(source).x, source.width) &&
        over(to.y, token.height, spot(source).y, source.height);
    for (let k = n; k > 0; k--) {
      const to = {
        x: Math.round((start.x + ((b.x - a.x) / big) * step * k * sign) / step) * step,
        y: Math.round((start.y + ((b.y - a.y) / big) * step * k * sign) / step) * step
      };
      if (sign < 0 && upon(to)) continue;
      const centre = { x: to.x + (token.width * step) / 2, y: to.y + (token.height * step) / 2 },
        { sceneRect } = token.parent.dimensions ?? {};
      if (sceneRect && !sceneRect.contains(centre.x, centre.y)) continue;
      if (token.object?.checkCollision?.(centre, { type: "move", mode: "any" })) continue;
      // move() says false when a hook, or a Region, stopped it on the way.
      const all = await token.move([{ ...to, action: "displace" }], { [ID]: { forced: true } }),
        gone = Math.round(Math.max(Math.abs(spot(token).x - start.x), Math.abs(spot(token).y - start.y)) / step);
      if (all === false && !gone) return { op: "none", why: "REFUSED" };
      return { op: "move", token: uuid, ...start, feet: Math.round((all === false ? gone : k) * unit) };
    }
    return { op: "none", why: "NO_ROOM" };
  },
  /** Everything, the last thing first. `keepCost`: slots, uses, ammunition and the action stay spent. */
  async undo({ message: uuid, keepCost = false }) {
    const message = docOf(uuid),
      result = message?.flags?.[ID]?.result;
    if (!result || result.undone) return false;
    let missed = 0;
    // One part that cannot be taken back does not keep the others from it, but the card says so.
    const attempt = async job => {
      try {
        if ((await job()) === false) missed++;
      } catch (err) {
        missed++;
        console.warn(`${ID} | undo`, err);
      }
    };
    for (const e of [...(result.journal ?? [])].reverse())
      if (!(keepCost && e.cost)) await attempt(() => inLane(laneOfEntry(e), () => reverse(e)));
    if (!keepCost) {
      await attempt(() => giveBack(message, result.activity));
      // The item that stood for this action was paid for on a card of its own.
      const { card, activity } = result.price ?? {};
      if (card && docOf(card)) await attempt(() => giveBack(docOf(card), activity));
    }
    await message.update({
      [`flags.${ID}.result.undone`]: true,
      ...(missed ? { [`flags.${ID}.result.missed`]: missed } : {})
    });
    return true;
  }
};
/** What dnd5e took for a use: slots, uses, items used up, and the Concentration it began. */
export async function giveBack(message, uuid, { paid = true } = {}) {
  // When the card of the use was deleted, the new one keeps what dnd5e had written there.
  const own = message?.system?.deltas || message?.system?.concentration,
    { deltas, concentration } = (own ? message.system : message?.flags?.[ID]?.result?.owed) ?? {},
    actor = docOf(uuid?.split(".Item.")[0]);
  let activity = docOf(uuid);
  const took = paid && !!deltas && Object.values(deltas).some(v => !!v && Object.keys(v).length > 0);
  // The last potion is gone from the sheet, and its activity with it: the item comes back first.
  if (took && !activity?.refund && actor && deltas.deleted?.length) {
    await actor.createEmbeddedDocuments("Item", deltas.deleted, { keepId: true });
    activity = docOf(uuid);
  }
  if (took && !activity?.refund) return false;
  if (took) {
    await activity.refund(deltas);
    await message.update({ [own ? "system.deltas" : `flags.${ID}.result.owed.deltas`]: null });
  }
  if (concentration) await (activity?.item?.actor ?? actor)?.effects?.get(concentration)?.delete();
  return true;
}
/** What burns is an effect on its bearer too, with the picture of the item, for as long as it burns. */
async function showLight(token) {
  const { actor } = token,
    light = token.flags?.[ID]?.light ?? null,
    mine = e => e.flags?.[ID]?.light?.token === token.uuid,
    item = light && actor?.items.get(light.item);
  if (!actor?.effects) return;
  const old = actor.effects.filter(mine).map(e => e.id);
  if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old);
  if (!item) return;
  const { bright, dim } = token.light,
    units = token.parent?.grid?.units ?? "ft",
    left = light.until ? light.until - (game.time?.worldTime ?? 0) : null;
  await actor.createEmbeddedDocuments("ActiveEffect", [
    {
      name: item.name,
      img: item.img,
      origin: item.uuid,
      description: `<p>Bright Light in ${bright} ${units}, Dim Light as far as ${dim} ${units}. Ending this puts it out.</p>`,
      duration: left > 0 ? { value: left, units: "seconds" } : {},
      // Always on the token; a lamp has no time that ends.
      showIcon: 2,
      flags: {
        [ID]: { light: { token: token.uuid, item: item.id } },
        ...(left > 0 ? {} : { dnd5e: { isTemporary: true } })
      }
    }
  ]);
}
const RESTORE = {
  async light({ token: uuid, was, flag, spent }) {
    const token = docOf(uuid);
    if (!token) return false;
    await token.update({ light: was, [`flags.${ID}.light`]: flag });
    await showLight(token);
    if (spent) await RESTORE.quantity({ uuid: spent, delta: -1 });
  },
  async fuel({ uuid }) {
    await docOf(uuid)?.delete();
  },
  /** An area that is gone already needs nothing more. */
  async area({ uuid }) {
    await OPS.clearAreas({ areas: [uuid] });
  },
  /** Only what a use brought. One that is gone already needs nothing more. */
  async summon({ uuid }) {
    const token = docOf(uuid);
    if (token?.actor?.flags?.dnd5e?.summon) await token.delete();
  },
  async conjure({ uuid }) {
    const item = docOf(uuid);
    if (!item) return false;
    await item.delete();
  },
  async ignite({ uuid, was, color }) {
    const region = docOf(uuid);
    if (!region) return false;
    await region.update({ [`flags.${ID}.burning`]: was, ...(was ? {} : { color }) });
  },
  async maximum({ actor: uuid, value, lost = 0 }) {
    await OPS.maximum({ actor: uuid, value: -value });
    const actor = lost && actorOf(uuid);
    if (actor) await actor.update({ "system.attributes.hp.value": hpOf(actor).value + lost });
  },
  exhaustion: ({ actor, delta }) => OPS.exhaustion({ actor, delta: -delta }),
  charges: ({ uuid, key, delta, start }) => OPS.charges({ uuid, key, start, delta: -delta }),
  dice: ({ uuid, was }) => OPS.dice({ uuid, dice: was }),
  count: ({ actor, key, was }) => OPS.count({ actor, key, value: was }),
  death: ({ actor, was }) => OPS.death({ actor, ...was }),
  swapInitiative: e => OPS.swapInitiative(e),
  initiative: ({ actor, delta }) => OPS.initiative({ actor, delta: -delta }),
  /** Only if nothing has marked it again since. Very old cards do not say what was there. */
  async mark({ actor: uuid, key, stamp, was = null }) {
    const actor = actorOf(uuid);
    if (actor && (stamp === undefined || (spentFlags(actor)[key] ?? null) === stamp))
      await actor.update({ [`flags.${ID}.spent.${key}`]: was });
  },
  /** Ammunition that was shot. */
  async quantity({ uuid, delta }) {
    const item = docOf(uuid);
    if (!item) return false;
    await item.update({ "system.quantity": Math.max(0, (item.system.quantity ?? 0) - delta) });
  },
  async restoreAll({ entries }) {
    for (const entry of entries) if ((await putBack(entry)) === false) return false;
  },
  restore: entry => putBack(entry)
};
/** Create again what was deleted, unless it is there already. False when its place is gone. */
async function putBack({ parent, type = "ActiveEffect", data, also = [] }) {
  let whole = true;
  for (const one of [{ parent, type, data }, ...also]) {
    const place = docOf(one.parent);
    if (!place) whole = false;
    else if (!place.getEmbeddedCollection?.(one.type)?.has(one.data._id))
      await place.createEmbeddedDocuments(one.type, [one.data], { keepId: true });
  }
  return whole;
}
/**
 * An effect that a newer one replaced lives on only in that newer card, which would bring it back when undone.
 * When its own card is undone first, take it out of there and leave what it had replaced itself. True if it was there.
 */
async function forget({ uuid, replaced = [] }) {
  const id = uuid.split(".").pop();
  for (const message of game.messages ?? []) {
    const { journal, undone } = message.flags?.[ID]?.result ?? {};
    const has = entry => entry.op === "effect" && entry.replaced?.some(old => old.data?._id === id);
    if (undone || !journal?.some(has)) continue;
    const without = entry =>
      has(entry)
        ? { ...entry, replaced: entry.replaced.flatMap(old => (old.data?._id === id ? replaced : [old])) }
        : entry;
    await message.update({ [`flags.${ID}.result.journal`]: journal.map(without) });
    return true;
  }
  return false;
}
/** False when there is nothing left to take it back from. */
async function reverse(e) {
  for (const uuid of e.came ?? []) await docOf(uuid)?.delete(QUIET);
  if (["hp", "status"].includes(e.op) && !actorOf(e.actor)) return false;
  if (e.op === "move" && !docOf(e.token)) return false;
  if (e.op === "hp") {
    const a = actorOf(e.actor),
      now = a && hpOf(a);
    if (a)
      await a.update(
        {
          "system.attributes.hp.value": Math.clamp(
            now.value - e.value,
            0,
            a.system.attributes.hp.effectiveMax ?? a.system.attributes.hp.max ?? Infinity
          ),
          "system.attributes.hp.temp": Math.max(0, now.temp - e.temp)
        },
        { dnd5e: { concentrationCheck: false } }
      );
  } else if (e.op === "effect") {
    const effect = docOf(e.uuid);
    if (!effect && (await forget(e))) return;
    await effect?.delete(QUIET);
    // The one it took the place of.
    for (const old of e.replaced ?? []) if ((await putBack(old)) === false) return false;
  } else if (Object.hasOwn(RESTORE, e.op)) return RESTORE[e.op](e);
  else if (e.op === "status") await OPS.status({ actor: e.actor, status: e.status, active: e.was });
  else if (e.op === "item") await OPS.item({ ...e, delta: -e.delta });
  else if (e.op === "slot") await OPS.slot({ ...e, delta: -e.delta });
  else if (e.op === "inspiration") await OPS.inspiration({ actor: e.actor, value: e.was ?? true });
  else if (e.op === "move")
    await docOf(e.token)?.move(
      [{ x: e.x, y: e.y, ...("elevation" in e ? { elevation: e.elevation } : {}), action: "displace" }],
      {
        [ID]: { forced: true, undone: true }
      }
    );
}

/** What the acting client must own to do it itself. */
const owned = {
  damage: "actor",
  hp: "actor",
  effect: "actor",
  enchant: "uuid",
  conjure: "actor",
  maximum: "actor",
  exhaustion: "actor",
  status: "actor",
  slot: "actor",
  mark: "actor",
  inspiration: "actor",
  item: "uuid",
  removeEffect: "uuid",
  charges: "uuid",
  dice: "uuid",
  count: "actor",
  door: "wall",
  light: "token",
  fuel: "uuid",
  ignite: "uuid",
  push: "token",
  lift: "token",
  place: "token",
  death: "actor",
  endConcentration: "actor",
  swapInitiative: "actor",
  initiative: "actor",
  undo: "message"
};
/** Two changes to one creature never read the same old value: the second waits for the first. */
const lanes = new Lanes();
/** An item or an effect belongs to the lane of whoever has it. */
function laneOf(doc) {
  while (["Item", "ActiveEffect"].includes(doc?.documentName) && doc.parent) doc = doc.parent;
  return doc?.uuid;
}
const laneOfEntry = e => laneOf(actorOf(e.actor ?? e.token ?? e.uuid ?? e.parent)) ?? "undo";
/** The lanes in which something is being written now. */
const writing = new Set();
/** Is what changes about this creature right now a change of ours? Hit Points are only written on the active GM's screen. */
export const weWrite = actor => writing.has(laneOf(actor));
const inLane = (lane, job) =>
  lanes.run(lane, async () => {
    writing.add(lane);
    try {
      return await job();
    } finally {
      writing.delete(lane);
    }
  });
const inTurn = (op, payload) => inLane(laneOf(actorOf(payload[owned[op]])) ?? op, () => OPS[op](payload));
const AT_THE_GM = ["undo", "push", "lift", "door", "light", "fuel", "ignite", "swapInitiative", "initiative"],
  /**
   * Numbers that are read and then written. The same lane has to see every change, or two screens that hurt one creature
   * at once would both start from the same Hit Points, and one of the two wounds would be lost.
   */
  COUNTED = ["damage", "hp", "maximum", "exhaustion", "item", "slot", "death", "charges", "dice"];
/** Does it run on this screen? Without a GM, whoever owns the creature does what it can. */
function runsHere(op, doc) {
  const { user, users } = game,
    gm = users.activeGM,
    counted = COUNTED.includes(op);
  if (gm && (counted || AT_THE_GM.includes(op))) return gm === user || !!gm.isSelf;
  return user.isGM || (!!doc?.isOwner && !AT_THE_GM.includes(op));
}
export async function act(op, payload) {
  const doc =
    op === "clearAreas" ? { isOwner: payload.areas.every(u => docOf(u)?.isOwner) } : actorOf(payload[owned[op]]);
  if (runsHere(op, doc)) return inTurn(op, payload);
  const gm = game.users.activeGM;
  if (!gm) {
    ui.notifications.warn("ARC: a GM must be connected to apply this.");
    return null;
  }
  // Asked twice when no answer comes. It is the same request, so a slow GM does it once and answers both.
  const request = { id: foundry.utils.randomID(), op, payload };
  for (let tries = 1; ; tries++) {
    try {
      return await gm.query(`${ID}.act`, request, { timeout: PATIENCE });
    } catch (err) {
      console.warn(`${ID} | ${op}`, err);
      if (tries < 2 && gm.active) continue;
      ui.notifications.warn("ARC: the GM's screen did not answer. Check whether the last change was applied.");
      return null;
    }
  }
}
const PATIENCE = 15000,
  REMEMBERED = 120000;
/** Requests of players that this GM has answered or is working on. */
const answered = new Map();
/** Run at the GM for a player. `user` comes from Foundry, not from the player's message. */
export async function handleAct({ id, op, payload } = {}, { user = null } = {}) {
  if (!game.user.isGM || !Object.hasOwn(OPS, op)) return null;
  const key = `${user?.id}:${id}`;
  if (id && answered.has(key)) return answered.get(key);
  if (!mayAsk(user, op, payload, owned[op])) {
    console.warn(`${ID} | refused "${op}", asked by ${user?.name}`, payload);
    return null;
  }
  const answer = inTurn(op, payload);
  if (id) {
    answered.set(key, answer);
    setTimeout(() => answered.delete(key), REMEMBERED)?.unref?.();
  }
  return answer;
}

/* What a creature has spent. Kept on the actor as "combat:round:turn", so it runs out by itself. */
const turnStamp = () => (game.combat?.started ? `${game.combat.id}:${game.combat.round}:${game.combat.turn}` : null);
const cleanKey = key => key.replace(/[^\w-]/g, "_");
const spentFlags = actor => actor?.flags?.[ID]?.spent ?? {};

export function wasUsed(actor, key) {
  const now = turnStamp(),
    at = key && spentFlags(actor)[cleanKey(key)];
  if (!now || typeof at !== "string") return false;
  // limitKey() puts these in front of what lasts longer than a turn.
  const { id, round } = game.combat;
  if (key.startsWith("combat_")) return at.startsWith(`${id}:`);
  if (key.startsWith("round_")) return at.startsWith(`${id}:${round}:`);
  return at === now;
}
/** Remember for this turn. Outside combat there is nothing to remember. */
export async function markUsed(actor, key) {
  const stamp = turnStamp();
  return key && stamp ? act("mark", { actor: actor.uuid, key: cleanKey(key), stamp }) : null;
}
/** An action or Bonus Action that can be taken again: Action Surge, Quickened Spell. */
export const refresh = (actor, key) =>
  wasUsed(actor, key) ? act("mark", { actor: actor.uuid, key: cleanKey(key), stamp: null }) : null;
/** A creature's own turn, while it goes on. Or the last one there was: its end may be caught up on. */
export const turnOf = actor => (game.combat?.combatant?.actor === actor ? game.combat : game.combat?.previous) ?? null;
/** What it spent in the turn that ends. */
export function spentLastTurn(actor) {
  const turn = turnOf(actor);
  if (!turn) return [];
  const stamp = `${game.combat.id}:${turn.round}:${turn.turn}`;
  return Object.entries(spentFlags(actor))
    .filter(([, at]) => at === stamp)
    .map(([key]) => key);
}
/** A Reaction lasts until the creature's next turn, not only this one. */
const reactionSpent = actor => {
  const { reaction } = spentFlags(actor);
  if (!game.combat?.started || !reaction?.startsWith?.(game.combat.id)) return false;
  return reaction === turnStamp() || !says(actor, /\bcan take one reaction on every turn\b/i);
};
/** A trait of a monster, by its words: the marilith's Reactive. */
const says = (actor, words) =>
  actor?.type === "npc" &&
  setting("textReader") &&
  [...(actor.items ?? [])].some(i => i.type === "feat" && words.test(i.system.description?.value ?? ""));
/** What takes the Reaction away. Shocking Grasp only takes Opportunity Attacks. */
const STUNNED = ["no-reactions", "slow", "confusion"],
  shut = e => (({ source, concentration }) => !concentration && STUNNED.includes(source))(effectSource(e));
const canAct = actor => !CANNOT_ACT.some(s => actor.statuses?.has(s)) && !activeEffects(actor).some(shut);
export const reactionReady = actor => !reactionSpent(actor) && canAct(actor);

/** Reactions that are only for Opportunity Attacks: one for each head of a hydra beyond the first. */
const HEADS = /\bfor each head [^.]*\bbeyond one\b[^.]*\bextra reaction\b/i,
  NUMBERS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
export const SPARE = /^spare\d+$/;
const spareLeft = actor => {
  if (!canAct(actor) || !says(actor, HEADS)) return null;
  const text = [...actor.items].map(i => i.system.description?.value ?? "").join(" "),
    heads = NUMBERS.indexOf(/\bhas (\w+) heads\b/i.exec(text)?.[1]?.toLowerCase()) + 1,
    spent = Object.entries(spentFlags(actor)).filter(([k, at]) => SPARE.test(k) && at?.startsWith?.(game.combat?.id));
  return spent.length < heads - 1 ? spent.length + 1 : null;
};
export const canStrikeBack = actor => reactionReady(actor) || spareLeft(actor) !== null;
/** Pays for an Opportunity Attack: the Reactions that serve for nothing else go first. */
export function payStrikeBack(actor) {
  const spare = spareLeft(actor);
  return markUsed(actor, spare === null ? "reaction" : `spare${spare}`);
}
export const bonusReady = actor => !wasUsed(actor, "bonus");
/** What it has spent and what its rules marked this turn. */
export const spentThisTurn = actor => [
  ...Object.keys(spentFlags(actor)).filter(k => k !== "reaction" && wasUsed(actor, k)),
  ...(reactionSpent(actor) ? ["reaction"] : [])
];
