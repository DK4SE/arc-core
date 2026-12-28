/** Who can see whom (2024). Pure: light, senses and hiding in, a verdict out. */
/** Areas of magical darkness, and areas that light up what is in them. */
export const DARKENING = ["darkness", "maddening-darkness", "darkness-aura"];
export const LIGHTING = ["daylight"];
export const OBSCURING = [
  "fog-cloud",
  "stinking-cloud",
  "hunger-of-hadar",
  "sleet-storm",
  "incendiary-cloud",
  "eversmoking-bottle",
  "cloudkill"
];
/** Every foot takes four. */
export const OVERGROWN = ["plant-growth"];
/** Lightly Obscured: harder to notice what is inside, but not to see it. */
export const VEILING = ["web", "insect-plague"];
/**
 * @param {object} o  distance, light ("bright" | "dim" | "dark" | "magical"), senses { darkvision, blindsight, tremorsense, truesight, devilsSight, invisible },
 *                    blinded, invisible, hiddenDC, passive, obscured, wall, planes (true when on different planes),
 *                    umbral (Darkvision does not find it in Darkness)
 * @returns {{sees: boolean, why: string|null}}
 */
export function perceive({
  distance = 0,
  light = "bright",
  senses = {},
  blinded = false,
  invisible = false,
  hiddenDC = null,
  passive = 10,
  obscured = false,
  wall = false,
  planes = false,
  umbral = false
}) {
  const within = r => (r ?? 0) > 0 && distance <= r,
    no = why => ({ sees: false, why }),
    yes = { sees: true, why: null };
  // Truesight and See Invisibility reach into the Ethereal Plane.
  if (planes && !within(senses.truesight) && !senses.invisible) return no("on another plane");
  if (within(senses.tremorsense) && !wall) return yes;
  if (wall) return no("behind a wall");
  if (within(senses.blindsight)) return yes;
  if (blinded) return no("blinded");
  if (obscured) return no("heavily obscured");
  const truly = within(senses.truesight);
  if (light === "magical" && !truly && !within(senses.devilsSight)) return no("in magical darkness");
  const darkvision = !umbral && within(senses.darkvision);
  if (light === "dark" && !truly && !darkvision && !within(senses.devilsSight)) return no("in darkness");
  if (hiddenDC !== null) return truly || passive >= hiddenDC ? yes : no("hidden");
  if (invisible && !truly && !senses.invisible) return no("invisible");
  return yes;
}
/** Is a place Lightly Obscured for this creature? Dim Light, or darkness seen with Darkvision; or leaves and webs. */
export const isFaint = ({ light, darkvision = false, veiled = false }) =>
  veiled || (light === "dim" && !darkvision) || (light === "dark" && darkvision);
/** Sight-based Perception has Disadvantage there: −5 to the passive score. */
export const passiveIn = (passive, light, darkvision, veiled = false) =>
  isFaint({ light, darkvision, veiled }) ? passive - 5 : passive;

/**
 * Can it hide from this one enemy? Out of its sight, or with enough in between.
 * @param {object} o  sees: the enemy has it in plain sight; cover: from that enemy; screened: a bigger creature hides
 *                    it, which is enough for the naturally stealthy
 */
export const canHideFrom = ({ sees, cover = "none", screened = false }) =>
  !sees || ["threeQuarters", "total"].includes(cover) || screened;
