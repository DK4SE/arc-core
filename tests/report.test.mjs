import test from "node:test";
import assert from "node:assert/strict";
import "./fake-foundry.mjs";

const { issueUrl } = await import("../scripts/diagnostics.mjs");
const bodyOf = url => new URL(url).searchParams.get("body");

test("a bug report fills in the page on GitHub", () => {
  const url = issueUrl({ title: "Shield & Magic Missile", what: "It hit.", report: "Versions: 1\n```\nlast step" });
  assert.equal(new URL(url).origin, "https://github.com");
  assert.equal(new URL(url).searchParams.get("title"), "Shield & Magic Missile");
  assert.match(bodyOf(url), /It hit\.[^]*Versions: 1\n'''\nlast step\n```$/);
});
test("a long report keeps its beginning and its end, and fits", () => {
  const url = issueUrl({ title: "Long", what: "", report: `FIRST ${"ação 🎲 ".repeat(4000)} LAST` });
  assert.ok(url.length <= 7500);
  assert.match(bodyOf(url), /FIRST[^]*shortened[^]*LAST/);
});
