/**
 * Draws the pictures without numbers: the icon, the buttons and the blocks. The great die is painted in a browser: eye.mjs.
 * node tests/art.mjs            for ARC – CORE, in assets/
 * node tests/art.mjs ../arc-ui  for ARC – UI
 */
import { readFileSync, writeFileSync } from "node:fs";
import { BOOK, both, box, esc, line, mark, picture, SIZE, text } from "./drawing.mjs";

const root = (process.argv[2] ?? ".").replaceAll("\\", "/"),
  kind = JSON.parse(readFileSync(`${root}/module.json`, "utf8")).id === "arc-ui" ? "ui" : "core",
  assets = `${root}/assets`;

/** The sign: a d20 with an eye in it. The one of ARC – UI looks over three buttons. */
const DIE = `<g stroke-linejoin="round"><path d="M32 2 60 18V46L32 62 4 46V18Z" fill="#e0b95e"/><path d="M32 2 14 42H50ZM4 18 14 42 4 46M60 18 50 42 60 46M14 42 32 62 50 42" fill="none" stroke="#0d0a0c" stroke-width="2.6"/><path d="M15 34Q32 17 49 34 32 51 15 34Z" fill="#0d0a0c"/><path d="M19.5 34Q32 21.5 44.5 34 32 46.5 19.5 34Z" fill="#ff4fb8"/><path d="M32 25Q36.5 34 32 43 27.5 34 32 25Z" fill="#0d0a0c"/></g>`;
const placed =
  kind === "core"
    ? `<g transform="translate(76 76) scale(5.625)">${DIE}</g>`
    : `<g transform="translate(116 48) scale(4.375)">${DIE}</g>${[0, 1, 2].map(n => `<rect x="${118 + n * 98}" y="366" width="80" height="80" rx="12" fill="${n === 1 ? "#ff4fb8" : "#1d181b"}" stroke="${n === 1 ? "#ff4fb8" : "#6e5a3a"}" stroke-width="6"/>`).join("")}`;
writeFileSync(
  `${assets}/icon.svg`,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect x="6" y="6" width="500" height="500" rx="84" fill="#0d0a0c" stroke="#4a3c2a" stroke-width="12"/>${placed}</svg>\n`
);
/** These have to be read on both pages, so they bring their own background. */
const button = (words, main) => {
  const w = 40 + Math.round(words.length * 9.4),
    [fill, edge, ink] = main ? ["#ff4fb8", "#b3257a", "#0d0a0c"] : ["#1d181b", "#6e5a3a", "#efe4cf"];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="42" viewBox="0 0 ${w} 42" role="img" aria-label="${esc(words)}"><path d="M9 1H${w - 9}L${w - 1} 9V33L${w - 9} 41H9L1 33V9Z" fill="${fill}" stroke="${edge}" stroke-width="2"/><text x="${w / 2}" y="27" text-anchor="middle" font-size="17" font-weight="700" font-family="${BOOK}" fill="${ink}">${esc(words)}</text></svg>\n`;
};
writeFileSync(`${assets}/button-download.svg`, button("Download the playtest", true));
writeFileSync(
  `${assets}/button-${kind === "core" ? "ui" : "core"}.svg`,
  button(`Get ARC – ${kind === "core" ? "UI" : "CORE"}`)
);
writeFileSync(`${assets}/button-bug.svg`, button("Report a bug"));
if (kind === "core") writeFileSync(`${assets}/button-docs.svg`, button("Documentation"));
/** Between two parts of a front page */
both(assets, "divider", c =>
  picture(940, 32, "", [
    line("M40 16H430M510 16H900", c.line),
    `<path d="M448 16Q470 -4 492 16 470 36 448 16Z" fill="${c.signal}"/><path d="M470 7Q475 16 470 25 465 16 470 7Z" fill="${c.page}"/>`,
    [436, 504].map(x => `<path d="M${x} 12l4 4l-4 4l-4 -4z" fill="${c.rest}"/>`)
  ])
);
/** The colours of both modules, by name. */
if (kind === "core")
  both(assets, "palette", c =>
    picture(940, 132, "Night, Stone, Bronze, Ash, Bone, Gold, Magenta and Ruby", [
      [
        ["Night", "#0d0a0c"],
        ["Stone", "#1d181b"],
        ["Bronze", "#4a3c2a"],
        ["Ash", "#aba09b"],
        ["Bone", "#efe4cf"],
        ["Gold", "#e0b95e"],
        ["Magenta", "#ff4fb8"],
        ["Ruby", "#a3125f"]
      ].map(([name, colour], n) => {
        const x = 58 + n * 117.7;
        return [
          `<path d="M${x} 4l38 21v42l-38 21l-38 -21v-42z" fill="${colour}" stroke="${c.rest}" stroke-width="1.5"/>`,
          text(x, 110, name, { size: 17, fill: c.ink, anchor: "middle", weight: 700, book: true }),
          text(x, 128, colour, { size: 14, fill: c.dim, anchor: "middle" })
        ];
      })
    ])
  );

/** Blocks in rows of three, joined by the way one goes to the next. The last line of each is the same example. */
function steps(all, label, c) {
  const w = 296,
    h = 168,
    gap = 26,
    at = n => [(n % 3) * (w + gap), 8 + Math.floor(n / 3) * (h + 40)];
  return picture(940, 8 + Math.ceil(all.length / 3) * (h + 40) - 32, label, [
    all.map(([name, one, two, example], n) => {
      const [x, y] = at(n);
      return [
        box(x + 1, y, w - 2, h, { fill: c.box, stroke: c.line }),
        mark(x + 34, y + 34, n + 1, c),
        text(x + 60, y + 41, name, { size: SIZE.head, fill: c.ink, weight: 700, book: true }),
        text(x + 20, y + 76, one, { size: 15, fill: c.dim }),
        text(x + 20, y + 98, two, { size: 15, fill: c.dim }),
        line(`M${x + 20} ${y + 120}h${w - 40}`, c.line),
        text(x + 20, y + 146, example, { size: 15, fill: c.ink, weight: 600 }),
        n % 3 < 2 && n < all.length - 1 && line(`M${x + w + 6} ${y + h / 2}h14m-6 -6l6 6l-6 6`, c.signal),
        n % 3 === 2 && n < all.length - 1 && line(`M${x + w / 2} ${y + h + 6}v14H${w / 2}v14m-6 -6l6 6l6 -6`, c.signal)
      ];
    })
  ]);
}
if (kind === "core") {
  both(assets, "how", c =>
    steps(
      [
        ["Declaration", "A weapon or a spell on your", "sheet, and a target on the map", "Longsword, at the orc"],
        ["Validation", "Range, sight, cover, your action", "and the spell slot", "In reach, action free"],
        ["Resolution", "Attacks and saves, with all that", "helps or hinders counted in", "17 against AC 13: a hit"],
        ["Reactions", "Shield, Parry and the like are", "offered to whoever has them", "The orc has nothing"],
        ["Application", "Damage, conditions and the end", "of Concentration, all at once", "The orc loses 9 HP"],
        ["Explanation", "One card with every reason,", "and a button that undoes it", "Why?  ·  Undo"]
      ],
      "Six steps: declaration, validation, resolution, reactions, application, explanation",
      c
    )
  );
  both(assets, "parts", c => {
    const row = (y, h, name, about, { dash, fill = c.box } = {}) => [
      box(1, y, 938, h, { fill, stroke: c.line, dash }),
      text(24, y + 32, name, { size: SIZE.head, fill: c.ink, weight: 700, book: true }),
      text(24, y + 56, about, { size: 15, fill: c.dim })
    ];
    const inner = [
      ["Card and mouse", "What you click, and", "what you read"],
      ["Rule book", "What each spell and", "feature does"],
      ["Engine", "The order of things,", "and the arithmetic"],
      ["Table", "Dice, turns, tokens,", "and Undo"]
    ];
    const w = 210,
      down = y => line(`M470 ${y}v18m-6 -6l6 6l6 -6`, c.signal);
    return picture(940, 424, "ARC – UI is optional and stands on ARC – CORE, which stands on dnd5e and Foundry", [
      row(
        4,
        76,
        "ARC – UI",
        "Optional. The action bar, portraits, turn order and words on the map. It knows no rules",
        {
          dash: "6 6",
          fill: "none"
        }
      ),
      down(86),
      row(112, 204, "ARC – CORE", "Works alone. Everything that is decided is decided here"),
      inner.map(([name, one, two], n) => {
        const x = 24 + n * (w + 17);
        return [
          box(x, 192, w, 104, { fill: c.page, stroke: c.line }),
          `<rect x="${x}" y="204" width="4" height="24" fill="${c.signal}"/>`,
          text(x + 18, 222, name, { size: 18, fill: c.ink, weight: 700, book: true }),
          text(x + 18, 250, one, { size: 15, fill: c.dim }),
          text(x + 18, 272, two, { size: 15, fill: c.dim })
        ];
      }),
      down(322),
      row(
        346,
        76,
        "dnd5e and Foundry VTT",
        "The sheets, the dice, the map and the world. ARC adds to them and replaces nothing"
      )
    ]);
  });
} else
  both(assets, "screen", c => {
    const tag = (x, y, n) => mark(x, y, n, c),
      at = (x, y, w, h) => box(x, y, w, h, { fill: c.page, stroke: c.rest }),
      list = [
        ["Turn order", "Who is next, and whom the", "table waits for"],
        ["Party", "Health, conditions and", "Concentration of everyone"],
        ["On the map", "Words beside a creature:", "hits, saves, what it spent"],
        ["Portrait", "Hit points, Heroic", "Inspiration, the settings"],
        ["Weapon sets", "Click one to change, or a", "weapon to attack with it"],
        ["Action bar", "All it can do, and a tab", "that you arrange"],
        ["Actions and End Turn", "What is left of the turn,", "and the movement"]
      ];
    return picture(
      940,
      560,
      "The parts of the screen, numbered: turn order, party, words, portrait, weapon sets, action bar, end of turn",
      [
        box(1, 8, 938, 300, { fill: c.box, stroke: c.line }),
        [0, 1, 2, 3, 4].map(n => at(352 + n * 48, 24, 40, 48)),
        tag(328, 48, 1),
        [0, 1, 2].map(n => at(24, 72 + n * 48, 40, 40)),
        tag(88, 92, 2),
        `<circle cx="470" cy="150" r="22" fill="${c.rest}"/>`,
        text(470, 196, "17  Hit", { fill: c.ink, anchor: "middle", weight: 600 }),
        tag(420, 190, 3),
        `<circle cx="196" cy="252" r="36" fill="${c.page}" stroke="${c.rest}"/><path d="M171 277A36 36 0 1 1 232 252" fill="none" stroke="${c.signal}" stroke-width="5"/>`,
        tag(140, 252, 4),
        at(248, 228, 40, 56),
        at(292, 228, 40, 56),
        tag(290, 210, 5),
        Array.from({ length: 16 }, (_, n) => at(348 + (n % 8) * 38, 228 + Math.floor(n / 8) * 30, 32, 26)),
        tag(632, 210, 6),
        `<circle cx="712" cy="252" r="30" fill="${c.page}" stroke="${c.rest}"/>`,
        line("M702 252h20m-7 -7l7 7l-7 7", c.rest),
        tag(766, 252, 7),
        list.map(([name, one, two], n) => {
          const x = (n % 4) * 236,
            y = 344 + Math.floor(n / 4) * 112;
          return [
            tag(x + 14, y, n + 1),
            text(x + 38, y + 6, name, { size: 18, fill: c.ink, weight: 700, book: true }),
            text(x + 38, y + 30, one, { size: 15, fill: c.dim }),
            text(x + 38, y + 51, two, { size: 15, fill: c.dim })
          ];
        })
      ]
    );
  });
console.log(`${kind}: drawn in ${assets}`);
