/**
 * Traits about how a creature fights: rage, aim, thorns, auras that harm, the body it hides in. Pure, as traits.mjs, which
 * calls this. Each block is one sentence of the 2024 books, and holds for every stat block that says it.
 */
import { DAMAGE, damageOf } from "./clauses.mjs";

const typesIn = text => DAMAGE.split("|").filter(t => new RegExp(`\\b${t}\\b`, "i").test(text));

/** "It gives itself Advantage on the next attack roll it makes during the current turn." What that hit adds, too. */
function aim(text, add) {
  if (!/\badvantage on the next attack roll it makes during the current turn\b/i.test(text)) return;
  const said = /\bif that attack hits, the target takes an extra ([^.]*?damage)/i.exec(text),
    extra = said && damageOf(said[1]),
    during = (when, act) => ({ when, holder: "effect", do: act });
  const rules = extra
    ? [
        during("attack", { advantage: true }),
        during("hit", { addDamage: { formula: extra.formula, type: extra.type }, consume: true }),
        during("miss", { consume: true })
      ]
    : [during("attack", { advantage: true, consume: true })];
  const effect = { to: "self", source: "taking-aim", name: "Taking aim", until: "turnEnd", rules };
  add("used", { effect }, { holder: "use" });
}
/** What hurts whoever holds it, or is held by it. */
function barbs(text, add) {
  const said =
      /^at the start of each of its turns, [^.]*? deals ([^.]*?damage) to any creature it is grappling or any creature grappling it/i.exec(
        text
      ),
    pain = said && damageOf(said[1]);
  if (pain)
    add("turnStart", {
      pick: { who: "any", all: true, held: true },
      damageOther: { formula: pain.formula, type: pain.type }
    });
}
/** @param {Function} add  (when, act, more) puts a rule on the list of traits.mjs */
export function fightingTraits(text, add) {
  aim(text, add);
  barbs(text, add);

  const rage = /\bhas advantage on (melee )?attack rolls while it is bloodied\b/i.exec(text);
  if (rage) add("attack", { advantage: true }, { if: { selfBloodied: true, ...(rage[1] ? { melee: true } : {}) } });

  // Evasion, for every ability.
  if (/\bit instead takes no damage if it succeeds on the save and half damage if it fails\b/i.test(text))
    add("save", { avoids: true });

  const shade = /\bwhile in dim light or darkness, [^.]*?\bhas resistance to damage that isn't ([^.]*)/i.exec(text);
  if (shade) {
    const spared = typesIn(shade[1]);
    add(
      "hurting",
      { resist: DAMAGE.split("|").filter(t => !spared.includes(t)) },
      { if: { selfLight: ["dim", "dark", "magical"] } }
    );
  }
  // Friend and enemy alike, but not itself.
  const blight = /^creatures within (\d+) feet of [^.]*? can't regain hit points/i.exec(text);
  if (blight)
    for (const more of [{ foes: true }, { if: { not: { selfIsHolder: true } } }])
      add("healing", { noHealing: true }, { holder: "aura", radius: blight[1], steady: true, ...more });
}
/** "…, and a creature within 5 feet of the target takes 6 (1d12) Slashing damage": its choice of whom. */
export function besides(text) {
  const [, feet, said] =
      /\band a creature within (\d+) feet of the target(?: \([^)]*\))? takes ([^.]*?damage)/i.exec(text) ?? [],
    pain = said && damageOf(said);
  if (!pain) return [];
  const pick = { who: "any", around: "target", within: Number(feet) };
  return [{ when: "hit", holder: "use", do: { pick, damageOther: { formula: pain.formula, type: pain.type } } }];
}
