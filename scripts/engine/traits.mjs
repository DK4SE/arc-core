/**
 * What the traits of a monster do by themselves: Regeneration, a fiery aura, thorns, a burst at death.
 * Pure: the text of one trait and its activities in, rules out. What it does not understand it leaves out.
 */
import { DAMAGE, damageOf } from "./clauses.mjs";
import { CANNOT_ACT } from "./conditions.mjs";
import { besides, fightingTraits } from "./fighting-traits.mjs";
import { travel } from "./plans.mjs";
import { versions } from "./versions.mjs";

const TYPE = new RegExp(`\\b(?:${DAMAGE})\\b`, "gi");
const typesIn = text => [...new Set((text.match(TYPE) ?? []).map(t => t.toLowerCase()))];
const feetIn = text => Number((/(\d+)[- ](?:foot|feet|ft)/i.exec(text) ?? [])[1]) || null;
/** "Unless the azer has the Incapacitated condition." */
const whileAble = text =>
  /\bunless [^.]*\bincapacitated\b/i.test(text) ? { if: { not: { selfStatus: CANNOT_ACT } } } : {};
/** Activities someone chooses to use are no trait. */
const CHOSEN = ["action", "bonus", "reaction", "legendary", "mythic", "lair"];
const STOPPED = "regeneration-stopped";

/**
 * @param {string} text  Without tags, its lookups filled in
 * @param {Array<{id, type, cost}>} activities
 * @param {string} identifier  of the trait, to remember who is immune to it
 */
export function readTraits(text, activities = [], identifier = "") {
  const rules = [],
    add = (when, act, more = {}) => rules.push({ when, holder: "item", do: act, ...more });
  const free = activities.filter(a => ["save", "damage"].includes(a.type) && !CHOSEN.includes(a.cost)),
    [hurts] = free;
  regeneration(text, add);
  const mind = behaviour(text);
  if (mind) add("saveFailed", { behaves: mind }, { holder: "use" });

  // Whoever comes near.
  const near =
    /(?:any|each|every|an?) [^.]{0,80}?\b(starts|ends) its turn (?:there\b|[^.]{0,40}?(?:within (\d+) f|(?:in|inside) (?:an?|the) (\d+)-foot))/i.exec(
      text
    );
  if (near && hurts && !/^trigger/i.test(text)) {
    const radius = Number(near[2] ?? near[3]) || feetIn(text);
    if (radius)
      add(
        near[1].toLowerCase() === "starts" ? "turnStart" : "turnEnd",
        { use: { id: hurts.id, target: "other" } },
        {
          holder: "aura",
          foes: true,
          radius: String(radius),
          // A stench needs nobody's will, unless its text says so.
          ...(/\bunless [^.]*\bincapacitated\b/i.test(text) ? {} : { steady: true }),
          if: { not: { sparedByHolder: `immune-${identifier}` } }
        }
      );
  }
  // On its own turns, whoever is around it or in its grip.
  const own =
    /at the (start|end) of each of (?:its|his|her|their|(?:the )?[\w' -]+?'s) turns,?([^.]*?\b(?:each|any|every)\b[^.]*)/i.exec(
      text
    );
  const burns = hurts ?? (/^at the/i.test(text) ? activities.find(a => ["save", "damage"].includes(a.type)) : null);
  if (own && burns && !near && !/\bgrappling it\b/i.test(own[2])) {
    const held = /grappl/i.test(own[2]),
      around = feetIn(own[2]),
      who = held ? "held" : /\bchoice\b|\benem/i.test(own[2]) ? "foes" : "all";
    if (held || around)
      add(
        own[1].toLowerCase() === "start" ? "turnStart" : "turnEnd",
        { use: { id: burns.id, who, around } },
        whileAble(text)
      );
  }
  grip(text, activities, add);
  if (hurts && /\bexplodes\b|\bwhen (?:it|the [\w ]+?) dies\b/i.test(text))
    add("died", { use: { id: hurts.id, who: "all", around: feetIn(text) ?? 5 } });

  // Whoever strikes it.
  const thorns = /creature that [^.]*?\bhits [^.]*?\bwith a melee attack[^.]*?\btakes ([^.]*?damage)/i.exec(text),
    pain = thorns && damageOf(thorns[1]);
  if (pain) {
    const within = /within (\d+) f/i.exec(thorns[0]);
    add(
      "hitBy",
      { damageOther: { formula: pain.formula, type: pain.type } },
      {
        if: { melee: true, ...(within ? { otherWithin: Number(within[1]) } : {}) }
      }
    );
  }
  // Where the use is nothing but going somewhere, basic-actions.mjs carries it out.
  const run = runs(text),
    goes = activities.length && activities.every(a => a.type === "utility") && travel(text)?.kind === "move";
  if (run && !goes)
    add("used", { stride: run }, { holder: "use", limit: "turn", if: { not: { activityName: "escape" } } });
  moreTraits(text, activities, add);
  fightingTraits(text, add);
  const drinks = /subjected to ([^.]*?) damage,[^.]*?\bregains (?:a number of )?hit points equal/i.exec(text);
  if (drinks) {
    const types = typesIn(drinks[1]);
    if (types.length) add("hurting", { drink: types }, { if: { takenType: types } });
  }
  if (/^(?:the )?[\w ]*swarm\b[^.]*\bcan't regain hit points|\bthe swarm can't regain hit points/i.test(text))
    add("healing", { noHealing: true });

  // Its attacks, and attacks against it.
  if (/^attack rolls against [^.]*? (?:are made with|have) disadvantage/i.test(text)) {
    add("attacked", { disadvantage: true }, whileAble(text));
  }
  const rage = /^while bloodied, [^.]*? has advantage on ([^.]*)/i.exec(text)?.[1] ?? "";
  if (/attack rolls/i.test(rage)) add("attack", { advantage: true }, { if: { selfBloodied: true } });
  if (/saving throws/i.test(rage)) add("save", { advantage: true }, { if: { selfBloodied: true } });
  const blood = /advantage on (melee )?attack rolls against any creature that doesn't have all its hit points/i.exec(
    text
  );
  if (blood) add("attack", { advantage: true }, { if: { otherWounded: true, ...(blood[1] ? { melee: true } : {}) } });
  return rules;
}

/** Traits about light, magic and allies. */
function moreTraits(text, activities, add) {
  const does = (rolls, act, more) => {
    if (/attack rolls|d20 tests/i.test(rolls)) add("attack", act, more);
    if (/saving throws|d20 tests/i.test(rolls)) add("save", act, more);
  };
  // "While in a 10-foot Emanation originating from it, it and its allies have Advantage on attack rolls and saving throws"
  const rally =
    /while in an? (\d+)-foot emanation[^,]*, [^,.]*\ballies have (advantage|disadvantage) on ([^,.]*)/i.exec(text);
  if (rally) does(rally[3], { [rally[2].toLowerCase()]: true }, { holder: "aura", radius: rally[1] });

  // Light it cannot stand.
  const glare = /while in (sunlight|bright light), [^,.]*?\bhas disadvantage on ([^.]*)/i.exec(text),
    lights = /sunlight/i.test(glare?.[1] ?? text) ? ["sun"] : ["bright", "sun"];
  if (glare) does(glare[2], { disadvantage: true }, { if: { selfLight: lights } });
  const scorch =
    /takes ([^.]*?damage) (?:if|when) (?:it|he|she) starts (?:its|his|her) turn in sunlight/i.exec(text)?.[1] ??
    /starts (?:its|his|her) turn in sunlight,? (?:it |he |she )?takes ([^.]*?damage)/i.exec(text)?.[1];
  const flat = /(\d+) (\w+) damage/i.exec(scorch ?? ""),
    burn = scorch && (damageOf(scorch) ?? (flat && { formula: flat[1], type: typesIn(flat[2])[0] }));
  if (burn?.type)
    add("turnStart", { damageSelf: { formula: burn.formula, type: burn.type } }, { if: { selfLight: ["sun"] } });

  // "If it takes Fire damage, it has Disadvantage on attack rolls until the end of its next turn"
  const fear =
      /^if [^,.]*? takes ([^,.]*?) damage, [^,.]*? has disadvantage on ([^.]*?) until the end of its next turn/i.exec(
        text
      ),
    dread = fear ? typesIn(fear[1]) : [];
  if (dread.length && /attack rolls/i.test(fear[2])) {
    const rules = [{ when: "attack", holder: "effect", do: { disadvantage: true } }],
      effect = { to: "self", source: "aversion", name: "Shaken by damage", until: "targetEnd", rules };
    add("damagedBy", { effect }, { if: { takenType: dread } });
  }

  // Spells that do not reach it.
  if (/automatically succeeds on saving throws against spells/i.test(text))
    add("save", { autoSucceed: true }, { if: { againstSpell: true } });
  if (/attack rolls of spells automatically miss/i.test(text))
    add("hitBy", { turnToMiss: true }, { if: { spell: true } });
  if (/targeted by [^.]*?magic missile[^.]*?ranged attack roll, roll/i.test(text)) {
    const label = "Reflective Carapace: roll a d6, on a 6 the caster is the target",
      any = [{ itemName: "magic missile" }, { spell: true, attack: true, ranged: true }];
    add("reached", { turnToMiss: true }, { label, if: { any } });
  }

  // "Response: it adds 2 to its AC against the attack, and …". What follows is for the table.
  const guard = /adds (\d+) to its ac against (?:the|that|this) attack(.*)/i.exec(text);
  if (guard && activities.some(a => a.cost === "reaction")) {
    const more = /, and (.*)/i.exec(guard[2].replace(/^, possibly[^,.]*/i, ""))?.[1],
      melee = /\bby a melee attack/i.test(text) ? { melee: true } : {};
    add(
      "hitBy",
      { ac: guard[1], ...(more ? { note: `also ${more}` } : {}) },
      { ask: true, cost: "reaction", if: { hitByAtMost: Number(guard[1]) - 1, ...melee } }
    );
  }
}

/** "The target takes 5 (2d4) Necrotic damage at the start of each of the stirge's turns." */
function grip(text, activities, add) {
  // "At the end of the frog's next turn, the swallowed target takes 5 (2d4) Acid damage", and then it is spat out.
  const once = /\bat the end of [\w' -]+'s next turn, the swallowed target takes [^.]*?damage/i.test(text),
    bite = activities.find(a => a.type === "damage");
  if (once && bite) {
    const spits = /\bdisgorges it\b/i.test(text) ? { spits: true } : {};
    return void add("turnEnd", { use: { id: bite.id, who: "held", belly: true, later: true, ...spits } });
  }
  const said = /\btakes [^.]*?damage at the (start|end) of each of (?!its|their)[^.]*?'s turns/i.exec(text),
    squeeze = activities.find(a => a.type === "damage");
  if (!said || !squeeze || !/grappl|swallow|engulf|attach/i.test(text)) return;
  // It lets go by moving away.
  const near = /\battaches\b/i.test(text) ? { around: 5 } : /\bswallow/i.test(text) ? { belly: true } : {};
  add(said[1].toLowerCase() === "start" ? "turnStart" : "turnEnd", { use: { id: squeeze.id, who: "held", ...near } });
}
/** What a weapon goes on doing after the hit. Everything else in its text is about the hit itself. */
export function readWeapon(text, activities = []) {
  const rules = [];
  grip(text, activities, (when, act) => rules.push({ when, holder: "item", do: act }));
  if (/\bcan attack only the target but has advantage on its attack rolls\b/i.test(text))
    rules.push({ when: "attack", holder: "item", if: { clingsToOther: true }, do: { advantage: true } });
  return [...rules, ...besides(text), ...versions(text)];
}

/** "Rolls 1d8 to determine what it does: 1–4. The target does nothing. 5–6. …" */
export function behaviour(text) {
  const die = Number(/\brolls \(?(?:r )?1d(\d+)\)? to determine (?:what it does|its behavior)/i.exec(text)?.[1]);
  if (!die) return null;
  const rows = [...text.matchAll(/(\d+)(?:\s*[-–—]\s*(\d+))?\.?:? (?:The target|It) ([^.]*)\./g)].map(
    ([, from, to, said]) => {
      const [first, instead] = said.split(/ or (?=does nothing)/),
        text = first.replace(
          / against a randomly determined creature within its reach/,
          " against somebody in reach, at random"
        );
      return {
        upTo: Number(to ?? from),
        text,
        ...(/\bdoes nothing\b|doesn't move/.test(first) ? { still: true } : {}),
        ...(/\bdoes nothing\b|\btakes? no action|or take actions/.test(first) ? { idle: true } : {}),
        ...(/\bmelee attack against\b/.test(first) && (instead || /random/.test(first)) ? { attacks: true } : {})
      };
    }
  );
  return rows.at(-1)?.upTo === die ? { die, rows } : null;
}

function regeneration(text, add) {
  const found =
    /regains (\d+|\(?\d*d\d+(?: ?\+ ?\d+)?\)?) hit points at the start of (?:each of )?(?:its|his|her|their|(?:the )?[\w' -]+?'s) turns?/i.exec(
      text
    );
  if (!found) return;
  const stop =
      /\bif (?:it|he|she|(?:the )?[\w' -]+?) takes ([^.]*?) damage,[^.]*?(?:doesn't|does not) (?:function|work)/i.exec(
        text
      ),
    types = stop ? typesIn(stop[1]) : [],
    lingers = /dies only if it starts its turn (?:with|at) 0/i.test(text);
  const not = [{ selfStatus: ["dead"] }, { selfEffect: STOPPED }, ...(lingers ? [] : [{ selfDown: true }])];
  add("turnStart", { heal: found[1] }, { if: { selfWounded: true, not } });
  if (types.length) {
    const effect = { to: "self", source: STOPPED, name: "Regeneration stopped", until: "targetEnd" };
    add("damagedBy", { effect }, { if: { takenType: types } });
  }
  if (!lingers) return;
  add("dropped", { linger: true });
  add("turnStart", { status: ["dead"] }, { if: { selfDown: true, selfEffect: STOPPED } });
}

/** "The dragon moves up to half its Speed, and it makes one Rend attack": movement that an action brings along, or null. */
export function runs(text) {
  const [, half, way, rest] =
    /\b(?:the (?!target|creature|horse)[\w' -]+?|it)(?: then)? (?:moves|flies|swims) up to (half )?its (?:(fly|swim|climb|burrow) )?speed\b([^.]*)/i.exec(
      text
    ) ?? [];
  if (rest === undefined) return null;
  return {
    ...(half ? { half: true } : {}),
    ...(/without provoking opportunity ?attacks/i.test(rest) ? { safe: true } : {}),
    ...(way ? { by: way.toLowerCase() } : {})
  };
}

/** "It doesn't provoke Opportunity Attacks": always, or only when it flies. Null: it does. */
export function slips(text) {
  const said = /doesn't provoke (?:an )?opportunity attacks?([^.]*)/i.exec(text);
  if (!said) return null;
  return /\bfl(?:y|ies)\b/i.test(said[1]) ? "fly" : "always";
}
