/** A Multiattack carried out: every attack its text speaks of, one after the other. Also "makes one Claw attack". */
import { trace } from "../shared.mjs";
import { planOf, isMultiattack } from "../foundry/plans.mjs";
import { drawRay, raysOf } from "../foundry/drawn-rays.mjs";
import { docOf, tokenOf } from "../foundry/facts.mjs";
import { setOff, tripOf } from "../foundry/basic-actions.mjs";
import { ask } from "../foundry/prompts.mjs";
import { client } from "./session.mjs";
import { aimAndUse } from "./aiming.mjs";

const running = new Set();
const isUp = actor => (actor.system.attributes?.hp?.value ?? 1) > 0;
const activityOf = item => {
  const all = [...(item.system.activities ?? [])];
  return all.find(a => a.type === "attack") ?? (all.length === 1 ? all[0] : null);
};

/** One of several, or null when nobody answers. */
async function oneOf(actor, title, text, options) {
  if (options.length < 2) return options[0]?.value ?? null;
  const [id] = await ask(actor, { title, text, options: options.map((o, i) => ({ ...o, id: String(i) })) });
  return options[id]?.value ?? null;
}
/** A Breath Weapon that has not recharged, or a use that is spent for the day. */
const isSpent = item => {
  const { max, value } = item.system.uses ?? {};
  return Number(max) > 0 && !(value > 0);
};
const labelOf = steps => steps.map(s => `${s.count ?? "?"} × ${s.items.map(i => i.name).join(" or ")}`).join(", then ");

/** How many, when neither the text nor the sheet can say. */
const howMany = (actor, title) =>
  oneOf(
    actor,
    title,
    "How many attacks? For a summoned spirit: half the level of the spell. For a hydra: one for each head it has.",
    Array.from({ length: 6 }, (_, i) => ({ label: String(i + 1), value: i + 1 }))
  );

/** A monster's spell belongs to its Spellcasting, which counts how often it can cast it. */
function castFrom({ actor, flags }) {
  const from = flags?.dnd5e?.cachedFor;
  return from ? (fromUuidSync(from, { relative: actor, strict: false }) ?? null) : null;
}
/** Eye Rays: the die says which ray it is, and then its target is chosen. */
async function shoot(item, usage, memory) {
  const found = await drawRay(item, raysOf(item), (memory.drawn ??= new Set()));
  if (!found) return false;
  const { n, ray, key } = found;
  return make(ray, { ...usage, arc: { ...usage.arc, drawn: { text: `${item.name}: ${n}`, key } } }, { keep: false });
}
/** Use one item, on the last target if it still can. False stops the rest. */
async function make(item, usage, memory) {
  if (raysOf(item)) return shoot(item, usage, memory);
  const spell = item.type === "spell" ? castFrom(item) : null,
    activity = spell ? null : activityOf(item),
    results = activity ? await aimAndUse(activity, usage, undefined, memory) : await (spell ?? item).use(usage);
  if (!results) return false;
  await results.arc;
  return true;
}

/** @returns {Promise<void>|null}  null when the text of the item asks for nothing */
export function carryOut({ item, actor }) {
  if (running.has(actor.uuid) || !tokenOf(actor)?.object) return null;
  const own = docOf(item.uuid) ?? item;
  if (raysOf(own)) {
    running.add(actor.uuid);
    return shoot(own, { arc: { granted: true } }, {}).finally(() => running.delete(actor.uuid));
  }
  if (client("multiattack") === "never") return null;
  const plan = planOf(own);
  if (!plan) return null;
  running.add(actor.uuid);
  return follow(own, plan).finally(() => running.delete(actor.uuid));
}
async function follow(item, { ways, swap }) {
  const { actor } = item,
    // Its own attacks are paid for by the action. What another feature brings is paid for already.
    usage = () => (isMultiattack(item) ? {} : { arc: { granted: true } }),
    memory = { keep: client("multiattack") === "same", foe: null };
  // "It moves up to half its Speed, and it makes one Claw attack."
  const trip = isMultiattack(item) ? null : tripOf({ actor, item });
  if (trip) await setOff(tokenOf(actor), item, trip);
  const steps = await oneOf(
    actor,
    item.name,
    "One or the other.",
    ways.map(value => ({ label: labelOf(value), value, img: value[0].items[0]?.img }))
  );
  let swaps = swap?.count ?? 0;
  for (const step of steps ?? []) {
    const count = step.count ?? (await howMany(actor, item.name)) ?? 0;
    trace("carries out", { item: item.name, count, of: step.items.map(i => i.name) });
    for (let n = 1; n <= count; n++) {
      if (!isUp(actor)) return;
      const others = step.attack && swaps ? swap.items.filter(i => !step.items.includes(i)) : [],
        ready = [...step.items, ...others].filter(i => !isSpent(i)),
        options = ready.map(value => ({ label: value.name, img: value.img, value })),
        text = `${step.attack ? "Attack" : "Use"} ${n} of ${count}. No answer ends it.`;
      const chosen = await oneOf(actor, `${actor.name}: ${item.name}`, text, options);
      // "It uses its Breath if available, and makes two attacks": without the Breath the attacks remain.
      const made = chosen && (await make(chosen, usage(), memory));
      if (!made && (step.attack || (chosen && raysOf(chosen)))) return;
      if (others.includes(chosen)) swaps--;
    }
  }
}
