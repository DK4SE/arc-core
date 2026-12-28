/** Keeps what engine/lessons.mjs learns, on this computer only, and tells the GM when there is something new. */
import { listen } from "../entrance.mjs";
import { ID } from "../shared.mjs";
import { Lessons } from "../engine/lessons.mjs";

/** How long nothing has to happen before it is saved. */
const QUIET = 5000;
let lessons = new Lessons(null),
  timer = null;
const told = new Set();
const keyOf = ({ about, text }) => `${about}|${text.replace(/\d+/g, "#")}`;

export const lessonsLearned = () => lessons.report();
export function forgetLessons() {
  lessons = new Lessons(lessons.version);
  return game.settings.set(ID, "lessons", lessons.toJSON());
}
/** Called with the trace of every action that is over. */
export function learnFrom(trace) {
  lessons.learn(trace);
  clearTimeout(timer);
  timer = setTimeout(save, QUIET);
  timer.unref?.();
}
async function save() {
  await game.settings.set(ID, "lessons", lessons.toJSON());
  const fresh = lessons.report().filter(lesson => !told.has(keyOf(lesson)));
  for (const lesson of fresh) told.add(keyOf(lesson));
  if (fresh.length && game.user.isGM)
    console.info(`${ID} | worth a look:\n${fresh.map(({ about, text }) => `${about}: ${text}`).join("\n")}`);
}
export function registerLearning() {
  lessons = new Lessons(game.modules.get(ID).version, game.settings.get(ID, "lessons"));
  for (const lesson of lessons.report()) told.add(keyOf(lesson));
  listen("updateChatMessage", (message, changes) => {
    if (message.isAuthor && changes.flags?.[ID]?.result?.undone) lessons.undone(message.flags[ID].result.title);
  });
}
