/**
 * The one door through which Foundry and dnd5e reach the module. Every file that wants to hear of something says so
 * here, so there is one place that knows what is listened to, and one that catches what goes wrong.
 */
const heard = new Map();
/** What to do with an error. main.mjs sets it. */
export const entrance = { report: (where, error) => console.error(where, error) };

/**
 * Hear of `hook`. An answer of false stops what is about to happen, as Foundry has it; an error stops nothing else.
 * @returns {Function}  stops listening
 */
export function listen(hook, work) {
  const oops = error => entrance.report(`when Foundry told of "${hook}"`, error);
  const guarded = (...args) => {
    try {
      const answer = work(...args);
      if (typeof answer?.catch !== "function") return answer;
      answer.catch(oops);
    } catch (error) {
      oops(error);
    }
  };
  heard.set(hook, (heard.get(hook) ?? 0) + 1);
  Hooks.on(hook, guarded);
  return () => {
    heard.set(hook, heard.get(hook) - 1);
    Hooks.off(hook, guarded);
  };
}
/** What is listened to, and how many times: { hook: number }. */
export const listening = () => Object.fromEntries([...heard].filter(([, n]) => n > 0).sort());
