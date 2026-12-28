/**
 * The shape of the project, checked like any other behaviour: which layer may use which, who may change a document,
 * and that styles, files and links still point at something. Lists of exceptions may shrink, not grow.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = file => fs.readFileSync(path.join(ROOT, file), "utf8");
const walk = (dir, end) =>
  fs
    .readdirSync(path.join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter(f => f.isFile() && f.name.endsWith(end))
    .map(f => path.relative(ROOT, path.join(f.parentPath, f.name)).replaceAll("\\", "/"));
const withoutComments = text => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

const FILES = walk("scripts", ".mjs"),
  CODE = Object.fromEntries(FILES.map(f => [f, withoutComments(read(f))]));
const importsOf = file =>
  [...CODE[file].matchAll(/(?:\bfrom|\bimport)\s*\(?\s*"(\.[^"]+)"/g)].map(m =>
    path.posix.join(path.posix.dirname(file), m[1])
  );
const layerOf = file => (file.split("/").length === 2 ? "entry" : file.split("/")[1]);

/** Each layer and what it may use. "entry" is what lies directly in scripts/. */
const MAY_USE = {
  engine: [],
  content: ["engine"],
  foundry: ["engine", "content", "entry"],
  world: ["engine", "foundry", "entry"],
  ui: ["engine", "content", "foundry", "world", "entry"],
  entry: ["engine", "content", "foundry", "world", "ui"]
};
test("a layer uses only the layers below it", () => {
  const wrong = [];
  for (const file of FILES)
    for (const used of importsOf(file)) {
      assert.ok(CODE[used], `${file} imports ${used}, which is not there`);
      const from = layerOf(file),
        to = layerOf(used);
      if (from !== to && !MAY_USE[from].includes(to)) wrong.push(`${file} -> ${used}`);
    }
  assert.deepEqual(wrong, []);
});
test("the engine and the content know nothing of Foundry", () => {
  const wrong = FILES.filter(f => ["engine", "content"].includes(layerOf(f))).flatMap(f =>
    [...CODE[f].matchAll(/(?<![\w."'`-])(game|canvas|foundry|CONFIG|ui|Hooks|document|window)\./g)].map(
      m => `${f}: ${m[1]}`
    )
  );
  assert.deepEqual(wrong, []);
});

/** Files that need each other in a circle. A rule can make an attack, and an attack sets off rules. */
const CIRCLES = ["aim attack demands hazards opportunity perform saves strikes walk", "aiming moves preview"];
/** Tarjan's strongly connected components. */
function circles() {
  const index = new Map(),
    low = new Map(),
    stack = [],
    found = [];
  const visit = file => {
    index.set(file, index.size);
    low.set(file, index.get(file));
    stack.push(file);
    for (const used of importsOf(file)) {
      if (!index.has(used)) visit(used);
      if (stack.includes(used)) low.set(file, Math.min(low.get(file), low.get(used)));
    }
    if (low.get(file) !== index.get(file)) return;
    const circle = stack.splice(stack.indexOf(file));
    if (circle.length > 1) found.push(circle.map(f => path.basename(f, ".mjs")).sort());
  };
  for (const file of FILES) if (!index.has(file)) visit(file);
  return found;
}
test("no new circles between files", () => {
  const known = CIRCLES.map(c => c.split(" "));
  const fresh = circles().filter(circle => !known.some(k => circle.every(f => k.includes(f))));
  assert.deepEqual(fresh, []);
});

test("Foundry reaches the module through one door", () => {
  // init and ready come before there is anything to hear.
  const around = FILES.filter(f => f !== "scripts/entrance.mjs" && /Hooks\.(on|off)\(/.test(CODE[f]));
  assert.deepEqual(around, []);
});
/** Changes to documents go through authority.mjs, where they can be undone and are checked. These few do not. */
const WRITERS = {
  "foundry/authority": "all that Undo takes back",
  "foundry/director": "the change of turn it lets pass, and where the fight stands",
  "foundry/environment": "fires that burn out",
  "foundry/fight-table": "who goes first in a tie",
  "foundry/by-hand": "conditions and Inspiration that a person gives from the menu",
  "foundry/follow": "whom a token follows",
  "foundry/log": "the card",
  "foundry/progress": "the card",
  "foundry/perform": "how often an effect was saved against",
  "foundry/planes": "nothing: it only draws the scene again",
  "foundry/turns": "the turn of the active GM",
  "foundry/veil": "the card",
  "foundry/walk": "the way a token moves",
  "ui/editor": "the rules that the user writes",
  "world/heritage": "a copy of what was kept under the module's old name",
  "world/repair": "repairs that the GM asked for, with their own way back"
};
test("only the known files change documents", () => {
  // Maps and Sets are deleted from with a key; documents with nothing, or with options.
  const writes =
    /\.(delete\((?=\)|\{)|setFlag\(|unsetFlag\(|(?:create|update|delete)EmbeddedDocuments\(|toggleStatusEffect\()|(?<!perception)\.update\(/;
  const found = FILES.filter(f => writes.test(CODE[f])).map(f => f.replace(/^scripts\/|\.mjs$/g, ""));
  assert.deepEqual(
    found.filter(f => !WRITERS[f]),
    []
  );
});
test("every style is for a class that the code writes", () => {
  const css = withoutComments(read("styles/arc-core.css")),
    all = Object.values(CODE).join("\n");
  const names = new Set([...css.matchAll(/[.#](arc-[\w-]+)/g)].map(m => m[1]));
  assert.deepEqual(
    [...names].filter(name => !all.includes(name)),
    []
  );
});
test("every --arc colour that is used is defined", () => {
  const css = read("styles/arc-core.css"),
    used = [css, ...Object.values(CODE)].join("\n");
  const defined = new Set([...css.matchAll(/(--arc-[\w-]+):/g)].map(m => m[1]));
  assert.deepEqual(
    [...new Set([...used.matchAll(/var\((--arc-[\w-]+)/g)].map(m => m[1]))].filter(v => !defined.has(v)),
    []
  );
});
test("the manifest and the pages point at files that exist", () => {
  const manifest = JSON.parse(read("module.json")),
    gone = [];
  const check = (from, file) => fs.existsSync(path.join(ROOT, file)) || gone.push(`${from}: ${file}`);
  for (const file of [...(manifest.esmodules ?? []), ...(manifest.scripts ?? [])]) check("module.json", file);
  for (const style of manifest.styles ?? []) check("module.json", style.src ?? style);
  for (const language of manifest.languages ?? []) check("module.json", language.path);
  const pages = ["README.md", "CHANGELOG.md", "ROADMAP.md", ...walk("docs", ".md"), ...walk(".github", ".md")];
  // The way GitHub names a heading.
  const anchors = file =>
    [...read(file).matchAll(/^#+ (.+)$/gm)].map(([, h]) =>
      h
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, "")
        .replace(/\s/g, "-")
    );
  for (const page of pages) {
    const text = read(page).replace(/```[\s\S]*?```/g, "");
    for (const [, link] of text.matchAll(/(?:\]\(|(?:src|srcset|href)=")(?!https?:|mailto:)([^)"\s]+)/g)) {
      const [file, hash] = link.split("#"),
        goal = file ? path.posix.join(path.posix.dirname(page), file) : page;
      check(page, goal);
      if (hash && goal.endsWith(".md") && fs.existsSync(path.join(ROOT, goal)) && !anchors(goal).includes(hash))
        gone.push(`${page}: ${link}`);
    }
  }
  assert.deepEqual(gone, []);
  assert.ok(
    read("CHANGELOG.md").includes(`## ${manifest.version}`),
    `CHANGELOG.md says nothing of ${manifest.version}`
  );
});
/** As text, each colour is mixed with the ink around it. Worked out here the way a browser does, in Oklab. */
test("coloured text can be read on parchment and on a dark card", () => {
  const css = read("styles/arc-core.css"),
    share = Number(css.match(/--arc-tint: (\d+)%/)[1]) / 100;
  const linear = c => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4),
    rgb = hex => [1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16))),
    times = (m, v) => m.map(row => row.reduce((sum, x, i) => sum + x * v[i], 0));
  const TO_LMS = [
      [0.4122214708, 0.5363325363, 0.0514459929],
      [0.2119034982, 0.6806995451, 0.1073969566],
      [0.0883024619, 0.2817188376, 0.6299787005]
    ],
    TO_RGB = [
      [4.0767416621, -3.3077115913, 0.2309699292],
      [-1.2684380046, 2.6097574011, -0.3413193965],
      [-0.0041960863, -0.7034186147, 1.707614701]
    ];
  // Oklab is linear in the cube roots, so mixing those is the same as mixing in Oklab.
  const mix = (a, b) => {
    const [x, y] = [a, b].map(hex => times(TO_LMS, rgb(hex)).map(Math.cbrt));
    return times(
      TO_RGB,
      x.map((v, i) => (v * share + y[i] * (1 - share)) ** 3)
    ).map(c => Math.min(1, Math.max(0, c)));
  };
  const light = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
  const contrast = (a, b) => Math.max(light(a) / light(b), light(b) / light(a));
  for (const [ink, paper] of [
    ["#191813", "#f1ebe8"],
    ["#efe6d8", "#1d1b22"]
  ]) {
    // The highlight on a card is the ink with some of this grey: with all of it, it still has to be read.
    const grey = css.match(/--arc-gold: color-mix\(in oklab, currentcolor \d+%, (#\w{6})\)/)[1];
    assert.ok(contrast(mix(grey, ink), rgb(paper)) >= 4.5, `the highlight on ${paper}`);
    for (const [, name, colour] of css.matchAll(/--arc-(hit|miss|hurt|heal|guard|warn): (#\w{6})/g)) {
      const found = contrast(mix(colour, ink), rgb(paper));
      assert.ok(found >= 4.5, `${name} on ${paper}: ${found.toFixed(2)}`);
    }
  }
});
