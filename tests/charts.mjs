/**
 * Draws the pictures with numbers in assets/ from the tables of the documents, so that both say the same.
 * node tests/charts.mjs, after a table or the roadmap has changed.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { both, box, picture, text as write } from "./drawing.mjs";

const at = path => new URL(`../${path}`, import.meta.url),
  read = path => readFileSync(at(path), "utf8").replaceAll("\r", "");
/** The colours of the page that is being drawn for. */
let c;
/** Four colours that stay apart for colour-blind readers on both pages, and grey for what is left. */
const SERIES = [
    "Own rule",
    "Read from its text",
    "From its data and effects",
    "Already on the sheet",
    "In part or by hand"
  ],
  shade = n => c.series[n] ?? c.rest;
const text = (x, y, words, more = {}) => write(x, y, words, { size: 15, fill: c.ink, ...more });
/** The rows below a heading of a table, as lists of cells. */
function table(path, first) {
  const lines = read(path).split("\n"),
    start = lines.findIndex(line => first.test(line));
  if (start < 0) throw new Error(`${path}: no table ${first}`);
  const end = lines.findIndex((line, n) => n > start && !line.startsWith("|"));
  return lines.slice(start + 2, end).map(line =>
    line
      .split("|")
      .slice(1, -1)
      .map(cell => cell.trim())
  );
}
const count = cell => Number(/\d+/.exec(cell)?.[0] ?? 0);

function coverage() {
  const rows = table("docs/coverage.md", /^\| Content.*Own rule/).map(([name, ...cells]) => {
    const [own, read, rolled, effects, passive, partly, manual] = cells.map(count);
    return { name, parts: [own, read, rolled + effects, passive, partly + manual] };
  });
  const left = 230,
    wide = 610,
    body = [
      text(28, 40, "Who does the work, for what a fight can ask for", { size: 20, weight: 600 }),
      text(28, 64, "Share of the entries of each kind. On the right: handled without anything by hand", { fill: c.dim })
    ];
  let x = 28;
  for (const [n, name] of SERIES.entries()) {
    body.push(
      `<rect x="${x}" y="84" width="12" height="12" rx="3" fill="${shade(n)}"/>`,
      text(x + 18, 95, name, { size: 14, fill: c.dim })
    );
    x += 42 + name.length * 7.1;
  }
  rows.forEach(({ name, parts }, row) => {
    const y = 124 + row * 40,
      all = parts.reduce((a, b) => a + b, 0);
    let from = left;
    body.push(text(left - 14, y + 16, name, { anchor: "end" }));
    parts.forEach((part, n) => {
      if (!part) return;
      const width = (part / all) * wide;
      body.push(
        `<rect x="${from.toFixed(1)}" y="${y}" width="${Math.max(1.5, width - 2).toFixed(1)}" height="22" rx="2" fill="${shade(n)}"/>`
      );
      from += width;
    });
    const share = Math.round(((all - parts[4]) / all) * 1000) / 10;
    body.push(text(left + wide + 14, y + 16, `${share}%`, { weight: 600 }));
  });
  return picture(940, 124 + rows.length * 40 + 12, "Who does the work for each kind of content", body);
}

/** Boxes in rows of three, each { name, big, small, share }: a large number, a bar when there is a share, a line below. */
function tiles(title, hint, all) {
  const wide = 284,
    high = 128,
    body = [text(28, 42, title, { size: 22, weight: 600 }), text(28, 68, hint, { fill: c.dim })];
  all.forEach(({ name, big, small, share }, n) => {
    const x = 28 + (n % 3) * (wide + 16),
      y = 90 + Math.floor(n / 3) * (high + 16),
      inner = wide - 36;
    body.push(
      box(x, y, wide, high, { fill: c.box, stroke: c.line }),
      text(x + 18, y + 28, name, { size: 15 }),
      text(x + 18, y + 72, big, { size: 36, weight: 600 }),
      text(x + 18, y + 114, small, { size: 13.5, fill: c.dim })
    );
    if (share !== undefined)
      body.push(
        `<rect x="${x + 18}" y="${y + 84}" width="${inner}" height="8" rx="4" fill="${c.line}"/>`,
        `<rect x="${x + 18}" y="${y + 84}" width="${(inner * share).toFixed(1)}" height="8" rx="4" fill="${c.series[0]}"/>`
      );
  });
  return picture(940, 90 + Math.ceil(all.length / 3) * (high + 16) + 12, title, body);
}
function handled() {
  const rows = table("docs/coverage.md", /^\| Content.*Handled/).map(([name, , , done, partly, manual]) => {
    const [, part, all] = /(\d+) of (\d+)/.exec(done);
    return { name, part: Number(part), all: Number(all), partly: count(partly), manual: count(manual) };
  });
  const sum = key => rows.reduce((total, row) => total + row[key], 0),
    percent = (part, all) => `${Math.round((part / all) * 1000) / 10}%`;
  return tiles(
    `${percent(sum("part"), sum("all"))} of what a fight asks for is automatic`,
    `${sum("part").toLocaleString("en")} of ${sum("all").toLocaleString("en")} entries of the 2024 content in dnd5e. The rest is left to you`,
    rows.map(({ name, part, all, partly, manual }) => {
      const left = [partly && `${partly} in part`, manual && `${manual} by hand`].filter(Boolean).join(", ");
      return {
        name,
        big: percent(part, all),
        small: `${part.toLocaleString("en")} of ${all.toLocaleString("en")}${left ? ` · ${left}` : ""}`,
        share: part / all
      };
    })
  );
}
/** What was tried in a simulated Foundry, with the first number of each row of the table in docs/coverage.md. */
function tried() {
  const rows = new Map(
      table("docs/coverage.md", /^\| Check .*Result/).map(([name, words]) => [
        bare(name),
        /\d+(,\d{3})*/.exec(words)?.[0]
      ])
    ),
    row = start => [...rows].find(([name]) => name.startsWith(start))[1];
  return tiles(
    "Tried without an error, in a simulated Foundry",
    "Not the same as a real table: that is what the playtest is for",
    [
      { name: "Automated tests", big: row("Automated tests"), small: "all passing" },
      { name: "Uses of items and monsters", big: row("Every item"), small: "every one in dnd5e, several ways" },
      { name: "Random fights", big: row("Random fights"), small: "drawn at random" }
    ]
  );
}

/** Every sentence with a rule in it, before and now: a bar for each version, from the table in docs/how-it-works.md. */
function account() {
  const rows = table("docs/how-it-works.md", /^\| Over 503 monsters/).map(([name, before, now]) => [
      name,
      count(before),
      count(now)
    ]),
    left = 90,
    wide = 720,
    fills = [c.series[0], c.series[1], c.rest],
    body = [
      text(28, 40, "What becomes of every sentence with a rule in it", { size: 20, weight: 600 }),
      text(28, 64, "503 monsters of the 2024 Monster Manual", { fill: c.dim })
    ];
  let x = 28;
  rows.forEach(([name], n) => {
    body.push(
      `<rect x="${x}" y="84" width="12" height="12" rx="3" fill="${fills[n]}"/>`,
      text(x + 18, 95, name, { size: 14, fill: c.dim })
    );
    x += 46 + name.length * 7.1;
  });
  for (const [line, column] of [
    ["Before", 1],
    ["Now", 2]
  ]) {
    const y = 122 + (column - 1) * 48,
      all = rows.reduce((sum, row) => sum + row[column], 0);
    let from = left;
    body.push(text(left - 14, y + 20, line, { anchor: "end" }));
    rows.forEach((row, n) => {
      if (!row[column]) return;
      const width = (row[column] / all) * wide;
      body.push(
        `<rect x="${from.toFixed(1)}" y="${y}" width="${Math.max(2, width - 2).toFixed(1)}" height="28" rx="3" fill="${fills[n]}"/>`
      );
      from += width;
    });
    const last = rows.at(-1)[column];
    body.push(text(left + wide + 12, y + 20, last ? `${last} lost` : "none lost", { weight: 600 }));
  }
  return picture(940, 232, "Sentences with a rule in 503 monsters, before and now", body);
}
/** One bar for each { name, value }. */
function bars(title, hint, rows) {
  const left = 230,
    wide = 600,
    most = Math.max(...rows.map(row => row.value)),
    body = [text(28, 40, title, { size: 20, weight: 600 }), text(28, 64, hint, { fill: c.dim })];
  body.push(`<path d="M${left} 82V${88 + rows.length * 32}" stroke="${c.line}"/>`);
  rows.forEach(({ name, value }, row) => {
    const y = 88 + row * 32,
      width = Math.max(4, (value / most) * wide);
    body.push(
      text(left - 14, y + 14, name, { anchor: "end" }),
      `<path d="M${left} ${y}h${(width - 4).toFixed(1)}a4 4 0 0 1 4 4v10a4 4 0 0 1 -4 4h-${(width - 4).toFixed(1)}z" fill="${c.series[0]}"/>`,
      text(left + width + 10, y + 14, String(value), { weight: 600 })
    );
  });
  return picture(940, 88 + rows.length * 32 + 14, title, body);
}
const bare = name => name.replaceAll("*", "");
const book = table("docs/coverage.md", /^\| Area .*Entries/).map(([name, words]) => ({
  name: bare(name),
  words,
  value: count(words)
}));
const classes = [...book.find(row => /^Classes/.test(row.name)).words.matchAll(/([A-Z][a-z]+) (\d+)/g)].map(
  ([, name, value]) => ({
    name,
    value: Number(value)
  })
);

function roadmap() {
  const steps = table("ROADMAP.md", /^\| Step /).map(cells => cells.map(bare)),
    gap = 880 / steps.length,
    middle = 118,
    body = [text(28, 40, "The way to version 1.0.0", { size: 20, weight: 600 })];
  const x = n => 30 + gap / 2 + n * gap;
  body.push(`<path d="M${x(0)} ${middle}H${x(steps.length - 1)}" stroke="${c.line}" stroke-width="3"/>`);
  steps.forEach(([step, state], n) => {
    const [, number, name] = /^(\d+)\. (.*)$/.exec(step),
      done = state.includes("Done"),
      now = state.includes("In progress") || state.includes("We are here"),
      here = state.includes("We are here");
    if (here)
      body.push(
        `<path d="M${x(n) - 7} 74h14l-7 9z" fill="${c.ink}"/>`,
        text(x(n), 66, "We are here", { size: 14, anchor: "middle", weight: 600 })
      );
    body.push(
      `<circle cx="${x(n)}" cy="${middle}" r="19" fill="${done ? c.series[0] : c.page}" stroke="${done || now ? c.series[0] : c.rest}" stroke-width="3"${done || now ? "" : ' stroke-dasharray="5 4"'}/>`,
      now ? `<path d="M${x(n)} ${middle - 14}a14 14 0 0 1 0 28z" fill="${c.series[0]}" fill-opacity=".45"/>` : "",
      text(x(n), middle + 6, number, { anchor: "middle", weight: 600, size: 16, fill: done ? c.page : c.ink })
    );
    const words = name.replace(/\s*\(.*\)/, "").split(" ");
    words.forEach((word, line) =>
      body.push(text(x(n), middle + 44 + line * 17, word, { size: 13.5, anchor: "middle" }))
    );
    const word = done ? (state.includes("not proven") ? "done, not proven" : "done") : now ? "in progress" : "planned";
    body.push(text(x(n), middle + 48 + words.length * 17, word, { size: 12, anchor: "middle", fill: c.dim }));
  });
  return picture(940, 226, "Roadmap: where each of the nine steps is", body.filter(Boolean));
}

const pictures = {
  handled: handled,
  tried: tried,
  account: account,
  coverage: coverage,
  "rule-book": () =>
    bars(
      `The rule book: ${book.reduce((sum, row) => sum + row.value, 0)} entries`,
      "Spells, features and items that have a rule of their own",
      book.toSorted((a, b) => b.value - a.value)
    ),
  classes: () =>
    bars(
      "Classes and subclasses in the rule book",
      "Entries for each class",
      classes.toSorted((a, b) => b.value - a.value)
    ),
  roadmap: roadmap
};
const folder = fileURLToPath(at("assets"));
for (const [name, draw] of Object.entries(pictures))
  both(folder, name, colours => {
    c = colours;
    return draw();
  });
console.log(Object.keys(pictures).join(", "));
