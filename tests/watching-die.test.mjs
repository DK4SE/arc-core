/** The die that watches: its eye never shows beside its lids, it ends each round as it began, and every page has its head. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PLACES, head } from "./heads.mjs";
import { RESTING, WAKING, lichEye, poseAt } from "../scripts/ui/lich-eye.mjs";

/** A pencil that only remembers what it was told, in order. */
function pencil() {
  const told = [];
  const ctx = new Proxy(
    {},
    {
      get: (kept, name) =>
        name in kept
          ? kept[name]
          : (...given) => {
              told.push([name, ...given]);
              return { addColorStop() {} };
            },
      set: (kept, name, value) => ((kept[name] = value), true)
    }
  );
  return { ctx, told };
}

test("the eyeball and the iris are cut to what the lids leave open", () => {
  globalThis.Path2D = class {};
  const made = [];
  globalThis.document = {
    createElement() {
      const canvas = { getContext: () => pencil().ctx };
      made.push(canvas);
      return canvas;
    }
  };
  const draw = lichEye();
  for (const pose of [{}, { look: -62 }, { look: 66 }, { open: 0.3, look: 66 }]) {
    const { ctx, told } = pencil();
    draw(ctx, pose);
    let cuts = [0];
    const uncut = told.filter(([name, what]) => {
      if (name === "save") cuts.push(cuts.at(-1));
      if (name === "restore") cuts.pop();
      if (name === "clip") cuts[cuts.length - 1]++;
      return name === "drawImage" && what !== made[0] && !cuts.at(-1);
    });
    assert.deepEqual(uncut, [], JSON.stringify(pose));
    assert.equal(told.filter(([name]) => name === "drawImage").length, 4);
  }
});

test("it wakes from closed to open, and rests from one round into the next without a jump", () => {
  assert.equal(poseAt(WAKING, 0).open, 0);
  const still = ({ turn, ...pose }) => pose;
  assert.deepEqual(poseAt(WAKING, WAKING.seconds), poseAt(RESTING, 0));
  assert.deepEqual(still(poseAt(RESTING, RESTING.seconds)), still(poseAt(RESTING, 0)));
  // The ring has the same four signs three times over: it may stop at any third of a turn.
  assert.equal((RESTING.turns * 3) % 1, 0);
  for (let second = 0; second <= RESTING.seconds; second += 0.05) {
    const { open, look } = poseAt(RESTING, second);
    assert.ok(open >= 0 && open <= 1 && Math.abs(look) <= 66, `${second}`);
  }
});

test("every page of the documents begins alike", () => {
  for (const [folder, page] of PLACES)
    assert.ok(readFileSync(folder + page, "utf8").startsWith(head(folder, page)), folder + page);
});
