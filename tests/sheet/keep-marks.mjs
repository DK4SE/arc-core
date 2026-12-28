/** Compares the marks of the official text on this computer with those kept here. `--write` keeps the ones of today. */
import fs from "node:fs";
import { CASES, markOf, pieces, readable } from "./texts.mjs";
if (!readable) throw new Error("there are no texts on this computer");
const marks = Object.fromEntries(CASES.map(id => [id, pieces(id).map(markOf)]));
const head =
  "/** Marks of the official text of each case, piece by piece (tests/sheet/keep-marks.mjs). Not the text. */\n";
if (process.argv.includes("--write"))
  fs.writeFileSync(
    new URL("./marks.mjs", import.meta.url),
    `${head}export const MARKS = ${JSON.stringify(marks, null, 2)};\n`
  );
else
  console.log(
    Object.entries(marks)
      .map(([id, m]) => `${id}: ${m.length}`)
      .join("\n")
  );
