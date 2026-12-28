/** The arrows and bolts of a weapon: which are there, and which the next shot takes. Reads only. */
const flagOf = ({ item, id }) => item.flags?.dnd5e?.last?.[id]?.ammunition;

/**
 * @returns {{list: {item, quantity: number}[], chosen: string|null, none: boolean, out: boolean}|null}  `none`: the
 *   user wants to shoot without any. `out`: there were some, and they are all spent. Null: nothing to load, or
 *   nothing on the sheet that fits, and then nobody counts.
 */
export function ammunitionOf(activity) {
  if (activity?.type !== "attack") return null;
  const list = (activity.item?.system.ammunitionOptions ?? [])
    .filter(o => o.item)
    .map(({ item }) => ({ item, quantity: item.system.quantity ?? 0 }));
  if (!list.length) return null;
  const kept = flagOf(activity),
    none = kept === "",
    left = list.filter(o => o.quantity > 0),
    // An empty quiver gives way to the next one.
    next = left.find(o => o.item.id === kept) ?? left[0];
  return { list, chosen: none ? null : (next?.item.id ?? null), none, out: !none && !left.length };
}
