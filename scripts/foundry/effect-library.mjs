/** Every effect a GM could give by hand: conditions, and what the items of the compendiums and of the world bring. */
import { ID } from "../shared.mjs";
import { act } from "./authority.mjs";
import { conditionsOf } from "./by-hand.mjs";
import { happen } from "./happen.mjs";
import { nameOf } from "./log.mjs";

export const GROUPS = {
  conditions: "Conditions",
  spells: "Spells",
  features: "Features",
  equipment: "Equipment",
  world: "World",
  other: "Other"
};
const GEAR = ["weapon", "equipment", "consumable", "tool", "loot", "container"];
const groupOf = type => (type === "spell" ? "spells" : GEAR.includes(type) ? "equipment" : type ? "features" : "other");
const ONE = ["name", "img", "type", "transfer", "duration"];

/** "1 minute", from the data of an effect. Empty when it says nothing. */
export function timeIn({ value, units, seconds, rounds } = {}) {
  const [n, unit] =
    Number(value) > 0 ? [Number(value), units] : seconds > 0 ? [seconds, "seconds"] : [rounds, "rounds"];
  if (!(n > 0) || !unit) return "";
  if (unit !== "seconds" || n < 60) return `${n} ${n === 1 ? unit.replace(/s$/, "") : unit}`;
  const [size, word] = [
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"]
  ].find(([size]) => n >= size && n % size === 0) ?? [60, "minute"];
  const many = Math.round(n / size);
  return `${many} ${word}${many === 1 ? "" : "s"}`;
}
/** Enchantments change an item, not a creature. */
const usable = e => e?.name && e.type !== "enchantment";
const listed = (e, more) => ({
  key: `${more.uuid}|${e.name}`,
  name: e.name,
  img: e.img || "icons/svg/aura.svg",
  passive: e.transfer === true,
  time: timeIn(e.duration),
  ...more
});
const each = list => (Array.isArray(list) ? list : Object.values(list ?? {}));
const fromItem = (item, { uuid, source, group }) =>
  each(item.effects?.contents ?? item.effects)
    .filter(usable)
    .map(e =>
      listed(e, {
        uuid,
        group: group ?? groupOf(item.type),
        from: item.name === e.name ? source : `${item.name}, ${source}`
      })
    );

async function ofPack(pack) {
  const kind = pack.documentName,
    source = pack.title ?? pack.metadata?.label ?? pack.collection,
    prefix = { Item: "effects.", ActiveEffect: "", Actor: "items.effects." }[kind],
    fields = [...ONE.map(f => `${prefix}${f}`), ...(kind === "Actor" ? ["items.name", "items.type"] : [])];
  const index = await pack.getIndex({ fields }),
    uuidOf = e => e.uuid ?? pack.getUuid?.(e._id) ?? `Compendium.${pack.collection}.${kind}.${e._id}`;
  return [...index].flatMap(entry => {
    const uuid = uuidOf(entry);
    if (kind === "ActiveEffect") return usable(entry) ? [listed(entry, { uuid, group: "other", from: source })] : [];
    if (kind === "Item") return fromItem(entry, { uuid, source });
    return each(entry.items).flatMap(item =>
      fromItem(item, { uuid, source: `${entry.name}, ${source}`, group: "other" })
    );
  });
}

let kept = null;
/** @param {{ bestiaries: boolean, again: boolean }} options  the items of monsters too; read everything once more */
export async function library({ bestiaries = false, again = false } = {}) {
  if (again) kept = null;
  kept ??= { packs: null, beasts: null };
  const kinds = ["Item", "ActiveEffect"],
    read = wanted =>
      Promise.all(
        [...game.packs]
          .filter(p => wanted.includes(p.documentName) && p.visible !== false)
          .map(p =>
            ofPack(p).catch(err => {
              console.warn(`${ID} | effects of ${p.collection}`, err);
              return [];
            })
          )
      ).then(lists => lists.flat());
  kept.packs ??= read(kinds);
  if (bestiaries) kept.beasts ??= read(["Actor"]);
  const states = conditionsOf({ statuses: new Set() }).map(s => ({
      key: `status|${s.id}`,
      status: s.id,
      name: s.name,
      img: s.img,
      group: "conditions",
      from: "",
      time: "",
      passive: false
    })),
    here = [...(game.items ?? [])].flatMap(i => fromItem(i, { uuid: i.uuid, source: "this world", group: "world" }));
  return [...states, ...here, ...(await kept.packs), ...(bestiaries ? await kept.beasts : [])].sort((a, b) =>
    a.name.localeCompare(b.name)
  );
}

/** The effect itself, as it is given: its own, not one that an item keeps giving. */
async function dataOf({ uuid, name }) {
  const doc = await fromUuid(uuid),
    items = doc?.documentName === "Actor" ? [...doc.items] : [doc],
    owner = items.find(i => i?.effects && [...i.effects].some(e => e.name === name)),
    effect = doc?.documentName === "ActiveEffect" ? doc : owner && [...owner.effects].find(e => e.name === name);
  if (!effect) return null;
  const { _id, folder, sort, ownership, _stats, ...data } = effect.toObject();
  return { ...data, transfer: false, disabled: false, origin: owner?.uuid ?? null };
}
/** Give one of them to these tokens. One card for all of them, with Undo. */
export async function giveByHand(entry, tokens) {
  const data = entry.status ? null : await dataOf(entry);
  if (!entry.status && !data) return void ui.notifications.warn(`${entry.name} is not there any more.`);
  await happen("action", { actor: tokens[0].actor, token: tokens[0], title: entry.name }, async log => {
    for (const { actor } of tokens) {
      const done = entry.status
        ? await act("status", { actor: actor.uuid, status: entry.status, active: true })
        : await act("effect", { actor: actor.uuid, data });
      if (done?.immune) log.note(`${nameOf(actor)} is immune to ${entry.name}`, "shield");
      else if (done?.why) log.note(`${nameOf(actor)} has ${entry.name} already`, "circle-info");
      else if (log.did(done)) log.note(`The GM gives ${nameOf(actor)} ${entry.name}`, "wand-magic-sparkles");
    }
  });
}
