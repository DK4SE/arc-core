/**
 * Gives every page of the documents the same head: the die with the eye, the way to the other pages, the title.
 * node tests/heads.mjs   after adding a page to one of these lists, or renaming one
 */
import { readFileSync, writeFileSync } from "node:fs";

const PAGES = {
  "docs/": [
    ["guide.md", "Player's guide"],
    ["playtest.md", "Playtest"],
    ["limitations.md", "Limitations"],
    ["coverage.md", "Coverage"],
    ["how-it-works.md", "How it works"],
    ["developers/README.md", "Developers"]
  ],
  "docs/developers/": [
    ["README.md", "Overview"],
    ["rules.md", "Rules"],
    ["api.md", "API"],
    ["testing.md", "Testing"],
    ["cases.md", "Cases"],
    ["decisions.md", "Decisions"],
    ["rule-sheet.md", "Rule sheet"]
  ]
};
export function head(folder, page) {
  const up = "../".repeat(folder.split("/").length - 1),
    ways = PAGES[folder].map(([file, name]) => (file === page ? `<b>${name}</b>` : `<a href="${file}">${name}</a>`)),
    back = folder === "docs/" ? "" : `<a href="../README.md">Documents</a> · `;
  return `<img src="${up}assets/strip.webp" alt="" width="100%">\n\n<p align="center"><a href="${up}README.md">Home</a> · ${back}${ways.join(" · ")}</p>\n\n`;
}
export const PLACES = Object.entries(PAGES).flatMap(([folder, pages]) =>
  [["README.md"], ...pages].filter(([file]) => !file.includes("/")).map(([file]) => [folder, file])
);
if (process.argv[1]?.endsWith("heads.mjs"))
  for (const [folder, page] of new Map(PLACES.map(place => [place.join(""), place])).values()) {
    const text = readFileSync(folder + page, "utf8");
    writeFileSync(folder + page, head(folder, page) + text.slice(text.search(/^# /m)));
  }
