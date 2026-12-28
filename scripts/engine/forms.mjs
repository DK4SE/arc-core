/** The shapes a creature can take, read from the text of its Shape-Shift and from the names of its other items. Pure. */

const SIZES = { tiny: "tiny", small: "sm", medium: "med", large: "lg", huge: "huge", gargantuan: "grg" };
const SIZE = Object.keys(SIZES).join("|");
const WAYS = ["walk", "burrow", "climb", "fly", "swim"];
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);

/** "Bite (Bear or Hybrid Form Only)" works in these shapes. Null: in any. */
export function formsOf(name) {
  const said = /\(([^()]*?) form only\b[^()]*\)/i.exec(name ?? "")?.[1];
  return said ? said.split(/\s*,\s*(?:or\s+)?|\s+or\s+/i).map(s => capital(s.trim().toLowerCase())) : null;
}
/** "(20 ft., Climb 20 ft.)": the speeds of a shape. A way that is not named is not there. */
function speedsOf(said) {
  if (!said) return null;
  const speeds = {};
  for (const [, way, feet] of said.matchAll(/(?:(burrow|climb|fly|swim)(?: speed)? )?(\d+) (?:ft\b|feet)/gi))
    speeds[way?.toLowerCase() ?? "walk"] ??= Number(feet);
  return Object.keys(speeds).length ? { ...speeds, ...(/\bhover\b/i.test(said) ? { hover: true } : {}) } : null;
}
/** "bear-humanoid hybrid" is the Hybrid of the other names, "cloud of mist" is Mist. */
function shortOf(said) {
  const plain = said.trim().replace(/\s+form$/i, "");
  if (/\bhybrid$/i.test(plain)) return "Hybrid";
  return capital(plain.replace(/^cloud of /i, ""));
}
/**
 * @param {string} text   the description, without tags
 * @param {string[]} names  the names of the creature's items
 * @returns {{forms: Array<{name, size?, speeds?, idle?, shrugs?}>, own: string|null}|null}
 *   `own`: how the text calls its true form. `idle`: no actions in it. `shrugs`: Resistance to all damage.
 */
export function readForms(text, names = []) {
  const said =
    /\bshape-shifts? (?:into|to resemble) (.*?)(?:,? or (?:it )?returns? to its\b| while (?:retaining|keeping)\b|\.\s+(?=[A-Z])|\.?$)/i.exec(
      text ?? ""
    )?.[1];
  if (!said) return null;
  const own = /\breturns? to its (?:true )?(?!true\b|form\b)([\w-]+) form\b/i.exec(text)?.[1] ?? null,
    forms = [];
  for (const part of said.split(/,?\s+or\s+(?=an?\s)|,\s*(?=an?\s)/i)) {
    const [, size, other, name, speeds] =
      new RegExp(`^an?\\s+(?:(${SIZE})\\s+(?:or (${SIZE}|smaller)\\s+)?)?([^([]+?)(?:\\s*\\((.*)\\))?$`, "i").exec(
        part.trim()
      ) ?? [];
    if (!name) continue;
    const form = { name: shortOf(name), ...(speeds ? { speeds: speedsOf(speeds) } : {}) },
      sizes = [size, /^smaller$/i.test(other) ? "small" : other].filter(Boolean).map(s => s.toLowerCase());
    if (sizes.length < 2) forms.push({ ...form, ...(size ? { size: SIZES[sizes[0]] } : {}) });
    else for (const s of sizes) forms.push({ ...form, name: `${capital(s)} ${form.name}`, size: SIZES[s] });
  }
  const isOwn = name => !!own && name.toLowerCase() === own.toLowerCase();
  for (const name of new Set(names.flatMap(n => formsOf(n) ?? [])))
    if (!isOwn(name) && !forms.some(f => f.name === name)) forms.push({ name });
  for (const form of forms) {
    // From "While in mist form, …" up to the next shape the text speaks of.
    const about = new RegExp(`\\bwhile in ${form.name} form,.*?(?=\\bwhile in\\b|$)`, "is").exec(text)?.[0] ?? "";
    if (/\bcan't take any actions\b/i.test(about)) form.idle = true;
    if (/\bresistance to all damage\b/i.test(about)) form.shrugs = true;
  }
  return forms.length ? { forms, own: own && capital(own.toLowerCase()) } : null;
}

const during = (when, act, more = {}) => ({ when, holder: "effect", ...more, do: act }),
  EVERYTHING = "acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder";
/** What being in a shape does: the rules and the changes of its effect. `also`: changes the item itself has for it. */
export function wearing(form, names, also = []) {
  const amiss = names.filter(n => formsOf(n) && !formsOf(n).includes(form.name)),
    only = new Set(amiss.map(n => /\([^()]*form only\b[^()]*\)/i.exec(n)[0]));
  const rules = [...only].map(itemName =>
    during("beforeUse", { forbid: `It is in ${form.name} form.` }, { if: { itemName } })
  );
  if (form.idle)
    rules.push(during("beforeUse", { forbid: `No actions in ${form.name} form.` }, { if: { cost: ["action"] } }));
  if (form.shrugs) rules.push(during("hurting", { resist: EVERYTHING.split(" ") }));
  const { hover, ...speeds } = form.speeds ?? {},
    set = (key, value) => ({ key: `system.${key}`, type: "override", value: String(value) });
  const moves =
    also.length || !form.speeds
      ? also
      : [
          ...WAYS.map(way => set(`attributes.movement.${way}`, speeds[way] ?? 0)),
          ...(hover ? [set("attributes.movement.hover", true)] : [])
        ];
  return { rules, changes: [...(form.size ? [set("traits.size", form.size)] : []), ...moves] };
}
