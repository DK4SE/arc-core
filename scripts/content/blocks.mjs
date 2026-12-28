/** Small pieces that several tables are built with. */

/** While an effect is on a creature. */
export const lasting = (when, act, cond) => ({ when, holder: "effect", ...(cond ? { if: cond } : {}), do: act });

/** "It lasts … or until you have the Incapacitated condition": for an effect on oneself. */
export const untilUnable = lasting("unable", { endEffect: true });
/** The same for an effect that others have from it. */
export const untilGiverUnable = source => ({ when: "unable", do: { endMine: source } });
