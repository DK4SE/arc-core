/**
 * What a turn pays for (2024). Pure: what was spent and what is about to be used in, the way to pay for it out.
 *
 * Everything spent is a mark that lasts for the turn:
 *   action            the turn's action           surge       one more action, still to be taken (Action Surge)
 *   attackaction1…    Attack actions taken        attack1…    attacks made with them
 *   part1…            the rest of a Multiattack   hasteaction the action of the spell Haste
 *   offhand           the extra Light attack      light-<id>  a Light weapon that has attacked
 *   by-<id>-1…        attacks of a Multiattack made with this item
 */
import { timesIn } from "./plans.mjs";

const counted = (spent, key) => spent.filter(k => new RegExp(`^${key}\\d+$`).test(k)).length;

/** Attacks in one Attack action, from the features on the sheet. */
export function attacksPerAction({ features = new Set(), classes = {} } = {}) {
  const extra = features.has("extra-attack"),
    fighter = extra ? (classes.fighter ?? 0) : 0;
  if (features.has("three-extra-attacks") || fighter >= 20) return 4;
  if (features.has("two-extra-attacks") || features.has("devouring-blade") || fighter >= 11) return 3;
  return extra || features.has("thirsting-blade") ? 2 : 1;
}

const WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"],
  NUMBER = `(?:${WORDS.join("|")}|\\d+)`,
  ATTACKS = new RegExp(`\\b(${NUMBER})\\b(?:(?!\\b${NUMBER}\\b)[^.])*?\\battacks?\\b`, "gi");
const valueOf = word => (WORDS.indexOf(word.toLowerCase()) + 1 || Number(word)) ?? 0;
/**
 * A monster's Multiattack, from its plain text. Names and links stay in the text, to look items up in.
 * @returns {{attacks: number, main: string, uses: string, swaps: string, times: number}|null}
 *   attacks  how many; Infinity when the text does not give a number
 *   uses     what else it does with the same action, `times` times; swaps: what can take the place of one attack
 */
export function readMultiattack(text) {
  // A number that is not how many attacks: "(level 3 version)", "10 feet".
  const plain = String(text ?? "")
    .replace(/\(level \d+[^)]*\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return null;
  const sentences = plain.split(/(?<=[a-z\]})])\.\s*(?=[A-Z])/),
    swaps = sentences.filter(s => /\breplace\b/i.test(s)).join(" "),
    main = sentences.filter(s => !/\breplace\b/i.test(s)).join(" ");
  // Links hold digits of their own.
  const count = part =>
    [...part.replace(/\[\[[^\]]*\]\]/g, "").matchAll(ATTACKS)].reduce((n, [, word]) => n + valueOf(word), 0);
  // "Three Earthen Maul attacks or two Earth Burst attacks": one of them, not five.
  const said = Math.max(...main.split(new RegExp(`,? or (?:(?:it )?makes? |(?=${NUMBER}\\b))`, "i")).map(count)),
    uses = [...main.matchAll(/\buses? (.*?)(?=,? and makes|, or it|$)/gi)].map(m => m[1]).join(" ");
  // "makes three Rend", with the word "attacks" left out.
  const bare = main.match(new RegExp(`\\bmakes (${NUMBER})\\b`, "i")),
    open = /\battacks\b/i.test(main),
    attacks = said || (open ? Infinity : bare ? valueOf(bare[1]) : 0);
  return { attacks, main, uses, swaps, times: timesIn(uses) };
}

/** The items that attacks were made with this turn, once for each attack. */
const madeWith = spent => spent.map(k => /^by-(.+)-\d+$/.exec(k)?.[1]).filter(Boolean);
/**
 * "One Bite attack and two Tentacle attacks": do these attacks fit into what the Multiattack says?
 * @param {Array<Array<{count: number|null, items: string[]}>>} ways  one or the other; no count: any number
 * @param {string[]} made  the ids of the items, once for each attack
 */
export function fits(ways, made) {
  const place = (steps, [id, ...rest]) =>
    id === undefined ||
    steps.some(
      (s, i) => s.count > 0 && s.items.includes(id) && place(steps.with(i, { ...s, count: s.count - 1 }), rest)
    );
  return ways.some(steps =>
    place(
      steps.map(s => ({ ...s, count: s.count ?? Infinity })),
      made
    )
  );
}

/**
 * How a use that costs an action is paid for.
 * @param {object} use
 *   attack   it is an attack of the Attack action; swap: it can take the place of one
 *   part     it belongs to the same Multiattack, this many times
 *   spell    the Magic action, which Action Surge does not give
 *   with     the item of this attack of a Multiattack, as { id, name, ways }: see `fits`
 *   light    the id of a Light weapon; nick: its extra attack belongs to the Attack action
 *   haste    Dash, Disengage, Hide or Utilize; bonus: a feature lets it be a Bonus Action
 * @param {object} who { spent, attacks, ownTurn, hasted, slowed, readied, reaction }
 * @returns {{how: string|null, marks: string[], clear: string[], noModifier?: boolean, refusal?: string}}
 */
export function payment(use, who) {
  const { spent = [], attacks: each = 1, ownTurn = true, hasted, slowed, readied, reaction = true } = who,
    has = key => spent.includes(key),
    pays = (how, marks, more = {}) => ({ how, marks, clear: [], ...more }),
    refuse = refusal => ({ how: null, marks: [], clear: [], refusal });
  if (!ownTurn) {
    if (readied && reaction) return pays("readied", ["reaction"]);
    return refuse(readied ? "Its Reaction is already spent." : "It is not its turn.");
  }
  if (slowed && has("bonus")) return refuse("Slowed: an action or a Bonus Action, not both.");
  const per = slowed ? 1 : each,
    attacking = !!(use.attack || use.swap),
    actions = counted(spent, "attackaction"),
    made = counted(spent, "attack"),
    parts = counted(spent, "part"),
    // A Light weapon is remembered, whatever pays for its attack.
    light = use.light ? [`light-${use.light}`] : [],
    by = [...light];
  if (use.with) {
    const { id, name, ways } = use.with,
      before = madeWith(spent);
    if (actions === 1 && made < per && !fits(ways, [...before, id]))
      return refuse(`Its Multiattack has no attack with ${name} left.`);
    by.push(`by-${id}-${before.filter(x => x === id).length + 1}`);
  }

  if (attacking && actions && made < actions * per) return pays("attack", [`attack${made + 1}`, ...by]);
  if (use.part && actions && parts < actions * use.part) return pays("part", [`part${parts + 1}`]);
  const another = spent.some(k => k.startsWith("light-") && k !== light[0]);
  if (use.attack && light.length && another && !has("offhand") && (use.nick || !(has("bonus") || slowed)))
    return pays(use.nick ? "nick" : "offhand", ["offhand", ...(use.nick ? [] : ["bonus"]), ...light], {
      noModifier: true
    });
  if (use.bonus && !has("bonus") && !(slowed && has("action"))) return pays("bonus", ["bonus"]);

  const first = attacking
    ? [`attackaction${actions + 1}`, `attack${made + 1}`, ...by]
    : use.part
      ? [`attackaction${actions + 1}`, `part${parts + 1}`]
      : [];
  if (!has("action")) return pays("action", ["action", ...first]);
  if (has("surge") && !use.spell) return pays("surge", first, { clear: ["surge"] });
  if (hasted && !has("hasteaction") && (use.attack || use.haste)) return pays("haste", ["hasteaction", ...light]);
  if (attacking && actions)
    return refuse(per > 1 ? `It has made the ${per} attacks of its action.` : "It has made the attack of its action.");
  return refuse("Its action is already spent.");
}

/** What is left of the action, for whoever draws it: { action, attacks, of }. */
export function remaining({ spent = [], attacks: each = 1, slowed = false }) {
  const per = slowed ? 1 : each,
    actions = counted(spent, "attackaction"),
    left = actions ? Math.max(0, actions * per - counted(spent, "attack")) : 0;
  return { action: !spent.includes("action") || spent.includes("surge"), attacks: left, of: per };
}
