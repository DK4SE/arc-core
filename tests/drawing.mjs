/**
 * The pencils of the pictures in assets/: the colours, the letters and the grid that all of them share. What they stand
 * for is in docs/developers/testing.md. Each picture is drawn twice, for a light and for a dark page, without a background of its
 * own: it sits on the page like the text around it.
 */
import { mkdirSync, writeFileSync } from "node:fs";

export const THEMES = {
  light: {
    ink: "#1d181b",
    dim: "#615653",
    line: "#ddd2bd",
    box: "#f6f0e3",
    page: "#ffffff",
    signal: "#a3125f",
    rest: "#90826f",
    series: ["#b0186a", "#a8741a", "#2a78d6", "#1f8a55"]
  },
  dark: {
    ink: "#efe4cf",
    dim: "#aba09b",
    line: "#4a3c2a",
    box: "#1a1518",
    page: "#0d1117",
    signal: "#e0b95e",
    rest: "#7c7068",
    series: ["#e0559f", "#b98a2e", "#3987e5", "#2f9e66"]
  }
};
/** Headings have the letters of a book, the rest those of the reader's own system. */
export const BOOK =
  "Palatino Linotype,Palatino,Book Antiqua,Georgia,serif"; /** Every size is a step of the same scale, and every distance a multiple of eight. */
export const SIZE = { small: 14, text: 16, head: 20, title: 25, number: 39 };
export const FONT = `font-family="-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif"`;

export const esc = text => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
export const text = (x, y, words, { size = SIZE.text, fill, anchor = "start", weight = 400, book = false } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}"${book ? ` font-family="${BOOK}"` : ""}>${esc(words)}</text>`;
/** A number on the face of a die. */
export const mark = (x, y, n, { signal, page }) => [
  `<path d="M${x} ${y - 17}l15 8.5v17l-15 8.5l-15 -8.5v-17z" fill="${signal}"/>`,
  text(x, y + 6, n, { fill: page, anchor: "middle", weight: 700 })
];
export const box = (x, y, w, h, { fill, stroke, dash } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${fill}"${stroke ? ` stroke="${stroke}"` : ""}${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
export const line = (d, stroke, more = "") =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${more}/>`;
export const picture = (width, height, label, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}" ${FONT}>
${body.flat(9).filter(Boolean).join("\n")}
</svg>
`;
/** `draw(colours)` → the picture. Written as <name>-light.svg and <name>-dark.svg. */
export function both(folder, name, draw) {
  mkdirSync(folder, { recursive: true });
  for (const [theme, colours] of Object.entries(THEMES)) writeFileSync(`${folder}/${name}-${theme}.svg`, draw(colours));
}
