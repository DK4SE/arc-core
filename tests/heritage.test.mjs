import test from "node:test";
import assert from "node:assert/strict";

const { inherit, inheritHere } = await import("../scripts/world/heritage.mjs");

test("a person's own settings and keys come along, and what is new already stays", () => {
  const kept = {
    "swift-combat.sound": "true",
    "swift-combat.drawn": '"old"',
    "arc-core.drawn": '"new"',
    "swift-combat-bar.scale": "1.2",
    "core.keybindings": JSON.stringify({ "swift-combat-bar.slot1": [{ key: "KeyQ" }], "core.pause": [] })
  };
  const storage = Object.create(
    {
      getItem: key => kept[key] ?? null,
      setItem: (key, value) => {
        kept[key] = value;
        storage[key] = value;
      }
    },
    {}
  );
  Object.assign(storage, kept);
  inheritHere(storage);
  assert.equal(kept["arc-core.sound"], "true");
  assert.equal(kept["arc-core.drawn"], '"new"');
  assert.equal(kept["arc-ui.scale"], "1.2");
  assert.equal(kept["swift-combat.sound"], "true");
  assert.deepEqual(JSON.parse(kept["core.keybindings"])["arc-ui.slot1"], [{ key: "KeyQ" }]);
});

test("a world's settings and the flags on its sheets come along once", async () => {
  const was = { game: globalThis.game, CONFIG: globalThis.CONFIG, ui: globalThis.ui };
  const written = [],
    values = { "arc-core.inherited": [] };
  const old = { "swift-combat": { spent: { dash: "x" } } };
  const actor = {
    _source: {
      _id: "a",
      flags: old,
      items: [
        { _id: "i", flags: { "swift-combat-bar": { n: 1 } }, effects: [{ _id: "e", flags: old }] },
        { _id: "j", flags: { ...old, "arc-core": { rules: [] } }, effects: [] }
      ],
      effects: []
    },
    getEmbeddedDocument: (type, id) => ({ id, getEmbeddedDocument: () => null })
  };
  const synthetic = {
    update: async data => written.push(["delta", "d", Object.keys(data.flags)]),
    getEmbeddedDocument: (type, id) => ({ id })
  };
  const scene = {
    _source: {
      _id: "s",
      flags: {},
      regions: [],
      tokens: [
        { _id: "t", actorLink: false, delta: { flags: old, items: [{ _id: "k", flags: old }] } },
        { _id: "u", actorLink: true, flags: old, delta: { flags: old } }
      ]
    },
    tokens: new Map([["t", { actor: synthetic }]]),
    getEmbeddedDocument: () => null
  };
  const collection = doc => Object.assign([doc], { get: () => doc });
  const kind = type => ({
    documentClass: {
      updateDocuments: async updates => updates.forEach(u => written.push([type, u._id, Object.keys(u.flags)]))
    }
  });
  try {
    globalThis.CONFIG = Object.fromEntries(
      ["Actor", "Item", "ActiveEffect", "Scene", "Token", "Region", "Combat", "ChatMessage", "User"].map(t => [
        t,
        kind(t)
      ])
    );
    globalThis.ui = { notifications: { info() {} } };
    globalThis.game = {
      users: { activeGM: { isSelf: true } },
      modules: new Map([
        ["arc-core", { active: true }],
        ["arc-ui", { active: true }]
      ]),
      collections: new Map([
        ["Actor", collection(actor)],
        ["Scene", collection(scene)]
      ]),
      settings: {
        settings: new Map([
          ["arc-core.level", {}],
          ["arc-core.enabled", {}]
        ]),
        storage: new Map([
          [
            "world",
            [
              ["swift-combat.enabled", "false"],
              ["swift-combat.level", '"full"'],
              ["swift-combat.gone", "1"],
              ["core.x", "1"]
            ].map(([key, value]) => ({ _source: { key, value, user: null } }))
          ]
        ]),
        get: (id, key) => values[`${id}.${key}`],
        set: async (id, key, value) => void (values[`${id}.${key}`] = value)
      }
    };
    assert.equal(await inherit(), 8);
    assert.equal(values["arc-core.level"], "full");
    assert.equal(values["arc-core.enabled"], false);
    assert.ok(!("arc-core.gone" in values));
    assert.deepEqual(values["arc-core.inherited"], ["arc-core", "arc-ui"]);
    assert.deepEqual(written, [
      ["Actor", "a", ["arc-core"]],
      ["Item", "i", ["arc-ui"]],
      ["ActiveEffect", "e", ["arc-core"]],
      ["Token", "u", ["arc-core"]],
      ["delta", "d", ["arc-core"]],
      ["Item", "k", ["arc-core"]]
    ]);
    assert.equal(await inherit(), 0);
  } finally {
    Object.assign(globalThis, was);
  }
});
