/** What other modules may call: rules, words, traces. The older calls of the api object stay as they are (main.mjs). */
import { ID, book, executor } from "./shared.mjs";
import { API_VERSION, translateAll, vocabulary } from "./engine/contract.mjs";
import { STAGES } from "./engine/executor.mjs";
import { REASONS, STATUSES, metrics } from "./engine/trace.mjs";
import { addWord, removeWords } from "./engine/words.mjs";
import { TABLES } from "./content/index.mjs";
import { parts } from "./foundry/formulas.mjs";
import { dealDamage } from "./foundry/perform.mjs";
import { giveEffect, setStatus } from "./foundry/effects.mjs";

const OURS = new Set([ID, "module", ...Object.keys(TABLES).map(name => name.toLowerCase())]);
function owner(source) {
  if (typeof source !== "string" || !source.trim())
    throw new Error("Say which module brings this: its id comes first.");
  if (OURS.has(source)) throw new Error(`"${source}" is a name ARC uses itself. Use the id of your module.`);
  return source;
}
/** Sources that came in through here: only these can be taken out again. */
const brought = new Set();

export const content = {
  /** register("my-module", { "my-feature": { trigger: "attack.hit", actions: [{ type: "movement.push", feet: 10 }] } }) */
  register(source, table) {
    owner(source);
    const { rules, wrong } = translateAll(table);
    brought.add(source);
    wrong.push(...book.register(rules, source));
    for (const text of wrong) console.warn(`${ID} | ${source} | ${text}`);
    return { ok: !wrong.length, registered: Object.keys(rules), wrong };
  },
  /** The same check, without registering anything. */
  validate(table) {
    const { rules, wrong } = translateAll(table);
    return { ok: !wrong.length, understood: Object.keys(rules), wrong };
  },
  unregister(source) {
    if (!brought.delete(source)) return false;
    book.unregister(source);
    removeWords(source);
    executor.off(source);
    return true;
  },
  /**
   * An action type of your own: addAction("my-module", "sparkle", { type: "number", run }).
   * run(value, { actor, target, item, name }, tools) uses `tools` for whatever changes something, so that Undo, the card
   * and the trace know of it. An error in it stops only this action.
   */
  addAction(source, name, { type = "object", executor: kind, run } = {}) {
    owner(source);
    if (typeof run !== "function") throw new Error("An action needs a function to run.");
    const word = `${source}.${name}`;
    addWord(word, {
      type,
      executor: kind,
      run: (value, c, scene) =>
        run(value, { actor: c.actor, target: scene.target, item: c.item, name: c.name }, toolsFor(c, scene))
    });
    brought.add(source);
    return word;
  }
};
const toolsFor = (c, { log }) => ({
  note: text => log.note(String(text)),
  /** It did not work: a code of `api.reasons`, and what the table has to do by hand. */
  missed: (code, text) => log.missed(Object.hasOwn(REASONS, code) ? code : "NO_CHANGE", text),
  damage: (target, formula, type) => dealDamage(target, String(formula), type, log, { from: c.actor, label: c.name }),
  condition: async (target, condition) => {
    for (const status of parts(condition)) await setStatus(target, status, log);
  },
  effect: (target, effect) => giveEffect(target, effect, c, log)
});

const plain = trace => structuredClone(trace.toJSON());
export const observe = {
  /** The last actions of this screen, the newest first. */
  traces: () => executor.traces.map(plain),
  /** One of them, by its id. A card has it in flags["arc-core"].result.trace. */
  trace: id => executor.traces.filter(t => t.id === id).map(plain)[0] ?? null,
  metrics: () => metrics(executor.traces),
  reasons: REASONS
};
export const capabilities = () => ({
  api: API_VERSION,
  ...vocabulary(),
  stages: Object.keys(STAGES),
  statuses: [...STATUSES],
  reasons: Object.keys(REASONS)
});
export { API_VERSION };
