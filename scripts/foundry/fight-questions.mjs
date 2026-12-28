/** What the Director asks between turns, in words. Who is asked: the owner of a creature, or the GM. */
import { nameOf } from "./log.mjs";
import { askTogether } from "./prompts.mjs";

const TROUBLE = {
  "cut-short": part => `The page was reloaded during "${part}". Look at the last card: is it done?`,
  error: (part, message) => `An error stopped "${part}": ${message}`,
  circle: part => `"${part}" does not come to an end.`
};
const WORDS = {
  surprised: () => ({
    title: "Who is surprised?",
    text: "They roll Initiative with Disadvantage. Nobody is: choose nobody."
  }),
  initiative: (about, name) => ({ title: "Roll Initiative", text: name, labels: { roll: "Roll Initiative" } }),
  tie: ({ total }) => ({ title: "Who goes first?", text: `The same Initiative: ${Math.floor(total)}.` }),
  legendary: ({ left }, name) => ({
    title: `${name}: Legendary Action`,
    text: `${left} left. Choose one and its targets.`
  }),
  trouble: ({ why, part, message }) => ({
    title: "The turn was interrupted",
    text: TROUBLE[why](part, message),
    labels: { again: "Do this part again", skip: "Leave it and go on" }
  })
};

/** @returns {{ choices: Promise<Array>, close: Function }}  an answer for each question: an id, or a list with `many` */
export function askPeople(combat, questions) {
  const requests = questions.map(({ key, kind = key, who, about = {}, options, many }) => {
    const actor = combat.combatants.get(who)?.actor ?? null,
      { title, text, labels = {} } = WORDS[kind](about, actor && nameOf(actor));
    return {
      actor: actor ?? combat.combatant?.actor ?? combat.turns[0]?.actor,
      user: actor ? null : game.users.activeGM,
      title,
      text,
      // Skipping is an answer too, so nothing is chosen beforehand but where one of them has to be.
      one: !many,
      options: options.map(o => ({ ...o, label: o.label ?? labels[o.id] }))
    };
  });
  const { answers, close } = askTogether(requests);
  const choices = Promise.all(answers).then(all =>
    all.map((picked, i) => (questions[i].many ? picked : (picked[0] ?? questions[i].otherwise)))
  );
  return { choices, close };
}
