import { BASICS } from "./basics.mjs";
import { MASTERIES } from "./masteries.mjs";
import { DAMAGE } from "./damage.mjs";
import { DEFENCE } from "./defence.mjs";
import { EFFECTS } from "./effects.mjs";
import { PHB } from "./phb2024.mjs";
import { CLASSES } from "./phb2024-classes.mjs";
import { FEATS } from "./phb2024-feats.mjs";
import { SPELLS } from "./phb2024-spells.mjs";
import { MORE } from "./phb2024-more.mjs";
import { MAGIC_ITEMS } from "./magic-items.mjs";
import { MONSTERS } from "./monsters.mjs";
import { BASIC_ACTIONS } from "./actions.mjs";
import { PAGES } from "./pages.mjs";

export const TABLES = {
  BASICS,
  MASTERIES,
  DAMAGE,
  DEFENCE,
  EFFECTS,
  PHB,
  CLASSES,
  FEATS,
  SPELLS,
  MORE,
  MAGIC: MAGIC_ITEMS,
  MONSTERS
};

export function registerAll(book) {
  for (const [name, table] of Object.entries(TABLES)) book.register(table, name.toLowerCase());
  book.registerActions(BASIC_ACTIONS);
  book.registerPages(PAGES);
}
