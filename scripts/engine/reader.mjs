/**
 * The text reader: a small fixed set of patterns, used only for items that have no written rule (homebrew, imports).
 * It returns rules only for the clauses it fully understands. Nothing is guessed, and no AI is involved.
 */
/** "Poisoned apply=false", "condition=Poisoned": what matters is the name. */
const nameIn = inner =>
  inner
    .replace(/\s*\b(?:apply|tooltip|activity)=\S+/g, "")
    .replace(/^\s*\w+=/, "")
    .replace(/"/g, "")
    .trim();
export function strip(html = "") {
  return (
    html
      // "@variantrule[Emanation [Area of Effect]|XPHB|Emanation]": brackets inside brackets.
      .replace(/ \[[A-Z][\w ]*\](?=\|)/g, "")
      .replace(/\[\[\/?(\w+)([^\]]*)\]\](\{([^}]*)\})?/g, (m, a, b, c, d) => d ?? `${a}${b}`)
      .replace(/&(?:amp;)?Reference\[([^\]}]*)[\]}](\{([^}]*)\})?/gi, (m, a, b, c) => c ?? nameIn(a))
      // "@variantrule[Speed|XPHB]", as Plutonium writes it, says Speed. An id says nothing.
      .replace(/@\w+\[([^\]]*)\](\{([^}]*)\})?/g, (m, inner, b, label) => {
        const [name, , shown] = inner.split("|");
        return label ?? shown ?? (/^[A-Z][\w' -]*$/.test(name) && !/\w{16}/.test(name) ? name : "");
      })
      .replace(/<[^>]+>/g, " ")
      .replace(/[’‘]/g, "'")
      .replace(/\s+/g, " ")
      // Two things at two moments of the turn: the bite of a Pit Fiend hurts at the start, and is saved at the end.
      .replace(/, and (?:it|the target|the creature) (repeats? the sav)/gi, ". It $1")
      .trim()
  );
}
const SAVE = "(?:repeats?|makes?|can (?:repeat|make)|must make|attempts?|saves? again)[^.]*(?:save|saving throw)";
/** Several saves in one text, as in the three roars of a sphinx: only what the one that repeats has brought. */
function onlyFor(text, at) {
  const starts = [...text.matchAll(/\b(?:First|Second|Third) \w+\. ?\w+ Saving Throw\b/g)].map(m => m.index);
  if (starts.length < 2) {
    // The tentacles of a grell hold their target by the hit. The save that repeats is that of the poison.
    const [before, ...after] = text.split(/\bSaving Throw\s*:/),
      held = /\bGrappled condition\b/i;
    return after.length && held.test(before) && !held.test(after.join(" "))
      ? { if: { not: { effectName: "grappled" } } }
      : {};
  }
  const from = starts.filter(i => i < at).at(-1) ?? 0,
    names = [...text.slice(from, at + 1).matchAll(/\bhas the (\w+)/g)].map(m => ({ effectName: m[1].toLowerCase() }));
  return names.length ? { if: { any: names } } : {};
}
export function readRules(html) {
  const text = strip(html),
    rules = [];
  const end = new RegExp(
    `at the (end|start) of (?:each of )?(?:its|their|the target's|the creature's) (?:next )?turns?,[^.]*${SAVE}|${SAVE}[^.]*at the (end|start) of each of (?:its|their) turns`,
    "i"
  ).exec(text);
  // "Repeats it": the pipes of haunting. And a harpy never says that a success ends it, though it does.
  const again = /\brepeats? (?:it|the sav(?:e|ing throw)) at the (end|start) of each of (?:its|their) turns/i.exec(
    text
  );
  if (
    again ||
    (end && /ending (?:the (?:spell|effect|condition)|it)|(?:spell|effect|condition) ends|on a success/i.test(text))
  ) {
    rules.push({
      when: (again?.[1] ?? end[1] ?? end[2]).toLowerCase() === "start" ? "turnStart" : "turnEnd",
      holder: "effect",
      ...onlyFor(text, again?.index ?? end.index),
      do: { repeatSave: {} }
    });
  }
  const woken =
    /(?:until|ends (?:early )?(?:(?:for|on) (?:a|the) (?:target|creature) )?(?:if|when)) (?:it|the target|the creature|that creature) takes (?:any )?damage/i.exec(
      text
    );
  if (woken) {
    // "While Poisoned, it has the Unconscious condition, which ends early if it takes any damage": the poison stays.
    // And the breath of a brass dragon: waking up is for who sleeps, not for the first failure.
    const before = text.slice(0, woken.index),
      only = (/\bwhile \w+, [^.]*\bhas the (\w+) condition, which $/i.exec(before) ??
        /\bsecond failure:[^:]*?\bhas the (\w+) condition/i.exec(before))?.[1];
    rules.push({
      when: "damagedBy",
      holder: "effect",
      ...(only ? { if: { effectName: only.toLowerCase() } } : {}),
      do: { endEffect: true }
    });
  }
  // The hold of an aboleth, and the song of a harpy, which does not count its own claws.
  const jolted =
    /\brepeats? the sav(?:e|ing throw) whenever it takes damage\b/i.exec(text) ??
    /\bwhenever it takes damage( from a source other than)?\b[^.]*, (?:it|the target) repeats the sav/i.exec(text);
  if (jolted)
    rules.push({
      when: "damagedBy",
      holder: "effect",
      ...(jolted[1] ? { if: { not: { otherIsOrigin: true } } } : {}),
      do: { repeatSave: {} }
    });
  const push = /(?:pushed|push(?:es)? (?:the target|it|that creature)) (?:up to )?(\d+) feet (?:straight )?away/i.exec(
    text
  );
  if (push && /fail/i.test(text)) {
    // Two breaths in one text: only the one of its paragraph pushes.
    const breaths = [...text.matchAll(/\b([A-Z]\w+ Breath)\. /g)],
      mine = breaths.length > 1 && breaths.filter(m => m.index < push.index).at(-1)?.[1];
    rules.push({
      when: "saveFailed",
      holder: "use",
      ...(mine ? { if: { activityName: mine.toLowerCase() } } : {}),
      do: { push: Number(push[1]) }
    });
  }
  return rules;
}
