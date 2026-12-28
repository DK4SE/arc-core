/** Where tokens are, and feet and metres. The rules count in feet; a map in metres writes the same squares as 1.5 m. */
const METRES = ["m", "mt", "mts", "meter", "meters", "metros"];
export const isMetric = () => METRES.includes(canvas.scene?.grid?.units ?? "ft");
/** Feet in the unit of the scene: 30 ft are 9 m. */
export const canvasFeet = feet => (isMetric() ? feet * 0.3 : feet);
/** And back: a length on the map, in feet. */
export const inFeet = length => (isMetric() ? length / 0.3 : length);
/** A length of the scene as people read it: whole feet, but 1.5 m and not 2. */
export const readable = length => (isMetric() ? Math.round(length * 10) / 10 : Math.round(length));
/**
 * Where a token really is: { x, y, elevation }. The token itself only says where the screen shows it, which is somewhere
 * on its way while it walks, and its old place for as long as the page is in the background. Rules never ask the screen.
 */
export const spot = token => token._source ?? token;
