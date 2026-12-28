/** The one door: what is listened to, and that an error in one does not reach the others. */
import test from "node:test";
import assert from "node:assert/strict";
import "./fake-foundry.mjs";
const { entrance, listen, listening } = await import("../scripts/entrance.mjs");

test("an error in one listener is reported, and the others hear it all the same", async () => {
  const seen = [],
    errors = [];
  entrance.report = (where, error) => errors.push(`${where}: ${error.message}`);
  listen("tested", () => {
    throw new Error("at once");
  });
  listen("tested", async () => {
    throw new Error("later");
  });
  listen("tested", x => void seen.push(x));
  assert.equal(Hooks.call("tested", 7), true);
  await new Promise(done => setTimeout(done));
  assert.deepEqual(seen, [7]);
  assert.deepEqual(errors, ['when Foundry told of "tested": at once', 'when Foundry told of "tested": later']);
});
test("false stops what is about to happen, and whoever stops listening is gone from the list", () => {
  const off = listen("pre", () => false);
  assert.equal(Hooks.call("pre"), false);
  assert.equal(listening().pre, 1);
  off();
  assert.equal(Hooks.call("pre"), true);
  assert.equal("pre" in listening(), false);
});
