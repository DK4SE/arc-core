/**
 * Actions anyone can take without an item. The right-click menu is built from this list.
 *   on      "self", "enemy" (offered in the menu; the token walks up first) or "fallen" (an ally at 0 Hit Points)
 *   offer   on oneself: it belongs in the menu on the ground, whenever its `if` is met. On another: only then
 *   rule    what it does, in the usual blocks
 *   refuse  what to say when the rule's `if` is not met
 *   hand    it takes a free hand
 *   cost    "action", or "attack" for what takes the place of one attack of the Attack action. Without it, it is free
 */
const contest = (outcome, label, icon, more = {}) => ({
  ...more,
  label,
  icon,
  on: "enemy",
  cost: "attack",
  refuse: "It is too large.",
  rule: {
    when: "used",
    if: { otherSizeAbove: 1 },
    do: { save: { ability: ["str", "dex"], dc: "8 + @abilities.str.mod + @prof", ...outcome } }
  }
});

export const BASIC_ACTIONS = {
  grapple: contest(
    {
      status: ["grappled"],
      source: "grapple",
      name: "Grappled",
      note: "Escape DC {dc}. The creature can use its action to break free."
    },
    "Grapple",
    "hand-back-fist",
    { hand: true }
  ),
  "shove-prone": contest({ status: ["prone"] }, "Shove: Prone", "person-falling"),
  "shove-push": contest({ push: 5 }, "Shove: Push", "arrow-right-from-bracket"),
  improvised: {
    label: "Improvised Weapon",
    icon: "chair",
    on: "enemy",
    cost: "attack",
    rule: {
      when: "used",
      do: {
        strike: {
          with: "unarmed",
          replace: { formula: "1d4 + @abilities.str.mod", type: "bludgeoning" },
          toHit: "-@prof",
          unless: "tavern-brawler"
        }
      }
    }
  },
  stabilize: {
    label: "Stabilize (Medicine)",
    icon: "kit-medical",
    on: "fallen",
    cost: "action",
    refuse: "It does not need this.",
    rule: {
      when: "used",
      if: { otherMaxHp: 0, not: { otherStatus: ["stable", "dead"] } },
      do: { check: { skill: "med", dc: 10, do: { status: ["stable"] } } }
    }
  },
  help: {
    label: "Help",
    icon: "handshake-angle",
    on: "enemy",
    cost: "action",
    rule: { when: "used", do: { effect: { source: "help-attack", name: "Distracted (Help)", until: "sourceStart" } } }
  },
  /** An attack is offered by itself when an enemy comes near. Anything else: use it on someone's turn, as a Reaction. */
  ready: {
    label: "Ready",
    icon: "hourglass-half",
    on: "self",
    cost: "action",
    rule: {
      when: "used",
      if: { inCombat: true },
      do: {
        effect: {
          to: "self",
          source: "ready",
          name: "Readied Action",
          until: "sourceStart",
          note: "What it uses before its next turn takes its Reaction."
        }
      }
    }
  },
  "stand-up": {
    label: "Stand up",
    icon: "person",
    on: "self",
    offer: true,
    refuse: "It is not prone.",
    rule: { when: "used", if: { selfStatus: ["prone"] }, do: { endStatus: ["prone"], mark: "stood" } }
  },
  "break-free": {
    label: "Break free (action)",
    icon: "link-slash",
    on: "self",
    cost: "action",
    offer: true,
    refuse: "Nothing holds it.",
    rule: { when: "used", if: { selfStatus: ["grappled", "restrained"] }, do: { escape: ["grappled", "restrained"] } }
  },
  detach: {
    label: "Pull off what clings to it",
    icon: "hand",
    on: "self",
    cost: "action",
    offer: true,
    refuse: "Nothing clings to it.",
    rule: { when: "used", if: { clungTo: true }, do: { detach: true } }
  },
  /** dnd5e's ring has no button of its own. */
  "ring-vanish": {
    label: "Ring of Invisibility: vanish (Magic action)",
    icon: "ring",
    on: "self",
    cost: "action",
    offer: true,
    refuse: "It wears no Ring of Invisibility, or cannot be seen already.",
    rule: {
      when: "used",
      if: { selfWears: ["ring-of-invisibility"], not: { selfEffect: ["ring-of-invisibility"] } },
      do: {
        effect: { to: "self", source: "ring-of-invisibility", name: "Ring of Invisibility", status: ["invisible"] }
      }
    }
  },
  "ring-appear": {
    label: "Ring of Invisibility: become visible (Bonus Action)",
    icon: "ring",
    on: "self",
    cost: "bonus",
    offer: true,
    refuse: "The ring does not hide it now.",
    rule: {
      when: "used",
      if: { selfEffect: ["ring-of-invisibility"] },
      do: { endStatus: ["invisible"] }
    }
  },
  /** No action, and no harm. Ending them with harm is the feature itself. */
  "still-the-vibrations": {
    label: "Quivering Palm: end it without harm",
    icon: "hand-peace",
    on: "enemy",
    offer: true,
    refuse: "There are no vibrations of yours in it.",
    rule: { when: "used", if: { otherEffectMine: "quivering-palm" }, do: { endMine: "quivering-palm" } }
  },
  "put-out-fire": {
    label: "Put out the fire (action)",
    icon: "fire-extinguisher",
    on: "self",
    cost: "action",
    offer: true,
    refuse: "It is not burning.",
    rule: { when: "used", if: { selfStatus: ["burning"] }, do: { endStatus: ["burning"], status: ["prone"] } }
  },
  dodge: {
    label: "Dodge",
    icon: "shield",
    on: "self",
    cost: "action",
    rule: { when: "used", do: { effect: { name: "Dodging", status: ["dodging"], until: "sourceStart" } } }
  },
  disengage: {
    label: "Disengage",
    icon: "person-walking-arrow-right",
    on: "self",
    cost: "action",
    rule: {
      when: "used",
      if: { inCombat: true },
      do: { mark: "disengage", note: "no Opportunity Attacks against it this turn." }
    }
  }
};
