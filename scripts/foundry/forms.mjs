/** Shape-Shift: the user picks a shape, and the effect of that shape says what it can do in it. */
import { ID } from "../shared.mjs";
import { readForms, wearing } from "../engine/forms.mjs";
import { strip } from "../engine/reader.mjs";
import { filled } from "./traits.mjs";
import { ask } from "./prompts.mjs";
import { activeEffects } from "./facts.mjs";
import { nameOf } from "./log.mjs";

const PART = "form",
  TRUE = "true-form";
const wornBy = actor => activeEffects(actor).filter(e => e.flags?.[ID]?.effect?.part === PART);

/**
 * @param {object} c  the rule at hand, with its actor and item
 * @returns {Promise<{ends: object[], spec: object|null}|null>}  the effects of other shapes, which end, and the one to give
 */
export async function pickForm(c, log) {
  const { actor, item } = c,
    names = [...(actor?.items ?? [])].map(i => i.name),
    read = item && readForms(strip(filled(item)), names);
  if (!read) return (log.note(`${c.name}: its shape is yours to change on the sheet.`, "hand-pointer"), null);
  const ends = wornBy(actor),
    label = read.own ? `True form (${read.own})` : "True form",
    options = [
      ...read.forms.map(({ name }) => ({ id: name, label: name, img: item.img })),
      { id: TRUE, label, img: actor.img }
    ],
    [picked] = await ask(actor, { title: item.name, text: `Which shape does ${nameOf(actor)} take?`, options });
  if (!picked) return null;
  if (picked === TRUE) return { ends, spec: null };
  const form = read.forms.find(f => f.name === picked),
    // "Speed: Bear Form", "Raven Form": dnd5e's own numbers for it.
    kept = [...(item.effects ?? [])].find(e => new RegExp(`\\b${form.name} form\\b`, "i").test(e.name ?? "")),
    also = [...(kept?.system?.changes ?? kept?.changes ?? [])].map(({ key, type, value }) => ({
      key,
      type,
      value: String(value)
    }));
  return { ends, spec: { to: "self", part: PART, name: `${form.name} form`, ...wearing(form, names, also) } };
}
