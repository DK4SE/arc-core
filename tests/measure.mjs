/**
 * How much of dnd5e's own 2024 content the module handles, judged by the code that plays it.
 *   node tests/measure.mjs <Foundry's resources/app> <a COPY of dnd5e's packs folder> [--names] [--left]
 * Give it a copy: opening a compendium writes in its folder.
 */
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as fake from "./fake-foundry.mjs";
const [app, packs] = process.argv.slice(2);
if (!app || !packs) throw new Error("node tests/measure.mjs <Foundry's resources/app> <a copy of dnd5e's packs>");
const { ClassicLevel } = createRequire(pathToFileURL(join(app, "package.json")))("classic-level");

const { book } = await import("../scripts/shared.mjs");
const { registerAll } = await import("../scripts/content/index.mjs");
const { leftFor, levelOf, monsterLevel, trades, asideOf } = await import("../scripts/foundry/judged.mjs");
const { groupOf } = await import("../scripts/content/groups.mjs");
registerAll(book);
fake.SETTINGS.textReader = true;
console.warn = () => {};

async function read(pack) {
  const db = new ClassicLevel(join(packs, pack), { valueEncoding: "json" }),
    rows = [];
  for await (const [key, value] of db.iterator()) {
    const [, table, ids] = key.split("!");
    rows.push({ table, ids: ids.split("."), value });
  }
  await db.close();
  return rows;
}
/** Close enough to dnd5e's own items for the code that reads them. */
function itemFrom(data, effects, actor = null) {
  const activities = Object.values(data.system.activities ?? {}).map(a => ({ ...a, id: a._id }));
  const item = { ...data, id: data._id, uuid: data._id, actor, effects, flags: data.flags ?? {} };
  item.system = { ...data.system, activities };
  Object.defineProperty(activities, "get", { value: id => activities.find(a => a.id === id) });
  Object.defineProperty(activities, "contents", { get: () => activities });
  for (const a of activities) {
    Object.assign(a, { item, actor });
    for (const part of [...(a.damage?.parts ?? []), ...(a.healing ? [a.healing] : [])])
      part.formula ??= part.number ? `${part.number}d${part.denomination}` : part.custom?.formula || "1";
  }
  return item;
}
const report = {},
  count = (area, level, name) => ((report[area] ??= {})[level] ??= []).push(name);
async function items(pack, areaOf) {
  const rows = await read(pack),
    of = id => rows.filter(r => r.table === "items.effects" && r.ids[0] === id).map(r => r.value);
  for (const { table, ids, value } of rows) {
    const area = table === "items" && areaOf(value);
    if (!area) continue;
    const item = itemFrom(value, of(ids[0])),
      level = levelOf(item);
    count(area, level !== "manual" ? level : trades(item) ? "data" : (asideOf(value.name) ?? level), value.name);
  }
}
await items("spells24", i => i.type === "spell" && "Spells");
await items("classes24", i => i.type === "feat" && "Class and subclass features");
await items("feats24", i => i.type === "feat" && "Feats");
await items("origins24", i => i.type === "feat" && "Species traits");
await items("equipment24", i => i.system.rarity && "Magic items");

const rows = await read("actors24"),
  actors = new Map(),
  blocks = { whole: 0, total: 0 };
for (const r of rows)
  if (r.table === "actors" && r.value.type === "npc") actors.set(r.ids[0], { ...r.value, id: r.ids[0], items: [] });
for (const r of rows.filter(r => r.table === "actors.items" && actors.has(r.ids[0])))
  actors.get(r.ids[0]).items.push(
    itemFrom(
      r.value,
      rows
        .filter(e => e.table === "actors.items.effects" && e.ids[0] === r.ids[0] && e.ids[1] === r.ids[1])
        .map(e => e.value),
      actors.get(r.ids[0])
    )
  );
/** What nobody carries out: sentence → where. */
const left = new Map();
for (const actor of actors.values()) {
  const mine = actor.items.filter(i => i.type === "feat" || (i.type === "weapon" && i.system.activities.length));
  if (!mine.length) continue;
  const levels = mine.map(i => [i, monsterLevel(i)]);
  for (const i of mine)
    for (const text of leftFor(i)) left.set(text, [...(left.get(text) ?? []), `${actor.name}: ${i.name}`]);
  blocks.total++;
  if (levels.every(([, l]) => !["manual", "partly"].includes(l))) blocks.whole++;
  for (const [i, l] of levels) count("Monster actions and traits", l, `${actor.name}: ${i.name}`);
}

const groups = {};
for (const entry of book.entries) groups[groupOf(entry)] = (groups[groupOf(entry)] ?? 0) + 1;
console.log(
  "Rules in the book",
  groups,
  Object.values(groups).reduce((a, b) => a + b, 0)
);
for (const [area, levels] of Object.entries(report)) {
  const n = Object.fromEntries(Object.entries(levels).map(([k, v]) => [k, v.length])),
    all = Object.values(n).reduce((a, b) => a + b, 0),
    total = all - (n.story ?? 0) - (n.sheet ?? 0),
    byHand = n.manual ?? 0;
  console.log(
    area,
    all,
    n,
    `${(((total - byHand - (n.partly ?? 0)) / total) * 100).toFixed(1)}% of ${total} without anything by hand`
  );
  if (process.argv.includes("--names"))
    for (const k of ["partly", "manual"]) if (levels[k]) console.log(`  ${k}:`, levels[k].join(", "));
}
console.log("Stat blocks", blocks);
if (process.argv.includes("--left"))
  for (const [text, where] of left) console.log(`${where.length} | ${where[0]} | ${text}`);
