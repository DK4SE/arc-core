/** A small stand-in for Foundry and dnd5e: enough to run a use from start to finish. Dice always show their average, rounded up. */
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const docs = new Map();
export const SETTINGS = {
  promptSeconds: 20,
  reactions: "all",
  light: false,
  textReader: false,
  masteries: true,
  autoPush: true,
  markDead: true,
  critTable: "never",
  playerSaves: "auto"
};
let ids = 0;
const calc = f =>
  Function(
    "max",
    "min",
    "floor",
    "ceil",
    "sign",
    `return (${f || 0})`
  )(Math.max, Math.min, Math.floor, Math.ceil, Math.sign);
/** "(max(1, 3))d8" → "3d8": how many dice, when that is a sum itself. */
function counted(formula) {
  for (let at; (at = formula.search(/\)d\d/)) >= 0;) {
    let from = at,
      depth = 1;
    while (depth && from > 0) depth += { ")": 1, "(": -1 }[formula[--from]] ?? 0;
    formula = `${formula.slice(0, from)}${Math.max(0, calc(formula.slice(from, at + 1)))}${formula.slice(at + 1)}`;
  }
  return formula;
}
const half = faces => Math.ceil((faces + 1) / 2);

export class FakeRoll {
  constructor(formula, data, options = {}) {
    this.formula = String(formula);
    this.options = options;
  }
  evaluateNow() {
    this.dice = [];
    const plain = counted(this.formula).replace(/(\d*)\bd(\d+)|(\d+)d(\d+)/g, (m, one, die, many, sides) => {
      const n = many ?? (one || 1),
        faces = sides ?? die;
      const results = Array.from({ length: Number(n) }, () => ({
        result: FakeRoll.next.shift() ?? half(Number(faces)),
        active: true
      }));
      this.dice.push({
        faces: Number(faces),
        results,
        get total() {
          return results.reduce((a, r) => a + r.result, 0);
        }
      });
      return `{${this.dice.length - 1}}`;
    });
    this._evaluateTotal = () => calc(plain.replace(/\{(\d+)\}/g, (m, i) => this.dice[i].total));
    this._total = this._evaluateTotal();
    return this;
  }
  async evaluate() {
    return this.evaluateNow();
  }
  get total() {
    return this._total;
  }
  clone() {
    return new FakeRoll(this.formula, {}, this.options);
  }
  evaluateSync() {
    this._total = calc(this.formula.replace(/(\d+)d(\d+)/g, "($1*$2)"));
    return this;
  }
  static next = [];
  static replaceFormulaData = (f, data) =>
    f.replace(/@([\w-]+(?:\.[\w-]+)*)/g, (m, path) => path.split(".").reduce((x, k) => x?.[k], data) ?? "0");
  static safeEval = calc;
}

// Foundry brings this one itself.
Math.clamp ??= (n, min, max) => Math.min(Math.max(n, min), max);
const hooks = new Map();
Object.assign(globalThis, {
  Hooks: {
    on(name, fn) {
      hooks.set(fn, name);
      return fn;
    },
    once() {},
    off(name, fn) {
      hooks.delete(fn);
    },
    /** One that answers false stops it. */
    call(name, ...args) {
      for (const [fn, n] of hooks) if (n === name && fn(...args) === false) return false;
      return true;
    },
    callAll(name, ...args) {
      for (const [fn, n] of hooks) if (n === name) fn(...args);
    }
  },
  CONST: { ACTIVE_EFFECT_SHOW_ICON: { NEVER: 0, CONDITIONAL: 1, ALWAYS: 2 } },
  CONFIG: { DND5E: {}, statusEffects: [], Canvas: {}, Token: {} },
  Roll: FakeRoll,
  ui: { notifications: { warn() {}, info() {} } },
  dnd5e: { dice: { aggregateDamageRolls: rolls => rolls }, utils: { convertLength } },
  fromUuidSync: uuid => docs.get(uuid) ?? null,
  fromUuid: async uuid => docs.get(uuid) ?? null,
  ActiveEffect: { implementation: { forApplication: async changes => changes } },
  ChatMessage: {
    implementation: {
      getSpeaker: () => ({}),
      create: async data => (posted.push(data.flags?.["arc-core"]?.result), data)
    }
  },
  foundry: {
    utils: {
      randomID: () => `id${++ids}`,
      getProperty: (o, p) => p.split(".").reduce((x, k) => x?.[k], o),
      setProperty: (o, p, value) => {
        const path = p.split("."),
          last = path.pop();
        path.reduce((x, k) => (x[k] ??= {}), o)[last] = value;
        return true;
      },
      mergeObject: (a, b) => {
        for (const [k, v] of Object.entries(b ?? {}))
          a[k] =
            v && typeof v === "object" && !Array.isArray(v) && a[k] && typeof a[k] === "object"
              ? foundry.utils.mergeObject(a[k], v)
              : v;
        return a;
      }
    },
    applications: { api: { DialogV2: {}, ApplicationV2: class {} } }
  },
  canvas: {
    tokens: { controlled: [] },
    // METRIC=1: the same squares, written as 1.5 m. Everything must come out the same.
    scene: {
      grid: {
        isSquare: true,
        size: 100,
        ...(process.env.METRIC ? { units: "m", distance: 1.5 } : { units: "ft", distance: 5 })
      }
    },
    grid: {
      size: 100,
      measurePath: ([p, q]) => ({
        distance: (Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) / 100) * canvas.scene.grid.distance
      })
    }
  },
  game: {
    settings: { get: (id, key) => SETTINGS[key] },
    user: { isGM: true, targets: new Set() },
    users: [],
    i18n: { localize: s => s }
  }
});
export const posted = [];
export const newCombat = () =>
  (game.combat = { id: "c", round: 2, turn: 0, started: true, combatants: [], turns: [], previous: null });
newCombat();

/** A player who answers after `delay` ms with the options whose label matches `wants`. */
export function player(name, { delay = 0, wants = null } = {}) {
  const user = { name, active: true, isGM: false, isSelf: false, asked: [], dismissed: [] };
  user.query = async (query, payload) => {
    if (query.endsWith(".dismiss")) return void user.dismissed.push(payload.id);
    user.asked.push({ at: performance.now(), ...payload });
    if (delay) await sleep(delay);
    return payload.sections
      .flatMap(s => s.options)
      .filter(o => wants?.test(o.label))
      .map(o => o.id);
  };
  return user;
}
export const labels = user => user.asked.flatMap(a => a.sections.flatMap(s => s.options.map(o => o.label)));
export const usersAre = (...users) => (game.users = Object.assign(users, { activeGM: null }));
/** As dnd5e does it: 5 feet are 1.5 metres, and units it does not know stay as they are. */
function convertLength(value, from, { to }) {
  const feet = { ft: 1, m: 10 / 3 };
  return feet[from] && feet[to] ? { value: (value * feet[from]) / feet[to], unit: to } : { value, unit: from };
}
export const newScene = () => ({ tokens: [], regions: [], grid: canvas.scene.grid });
export const spent = (actor, key = "reaction") => !!actor.flags["arc-core"]?.spent?.[key];
/**
 * Foundry keeps items, effects, activities and tokens in collections: maps with a few methods of arrays. A list here
 * refuses to the module what a collection does not have; the tests themselves may use it as a list.
 */
const ONLY_LISTS = new Set(
  "length at concat flatMap flat slice indexOf includes findIndex findLast join entries push splice sort reverse".split(
    " "
  )
);
/** The check reads the call stack, which costs far more than the module itself: `benchmark.mjs` goes without it. */
export const STRICT = { on: true };
export function collection(list = []) {
  return new Proxy(list, {
    get(target, key) {
      if (key === "get") return id => target.find(e => e.id === id);
      if (key === "has") return id => target.some(e => e.id === id);
      if (key === "size") return target.length;
      if (key === "contents") return target;
      if (key === Symbol.iterator) return () => target[Symbol.iterator]();
      if (STRICT.on && typeof key === "string" && (ONLY_LISTS.has(key) || /^\d+$/.test(key))) {
        const [, , by = ""] = new Error().stack.split("\n");
        if (/[\\/]arc-core[\\/]scripts[\\/]/.test(by)) throw new Error(`a collection has no "${key}"`);
      }
      const value = target[key];
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
}
const setPath = (o, path, value) => {
  const keys = path.split("."),
    last = keys.pop();
  // Activities are a collection: an update finds one by its id, a plain path does not.
  keys.reduce((x, k) => (Array.isArray(x) ? x.find(e => e.id === k) : (x[k] ??= {})), o)[last] = value;
};

export function giveItem(actor, id, { type = "feat", uses = null, system = {}, effects = [], flags = {} } = {}) {
  effects = collection(effects);
  const item = {
    id,
    uuid: `Item.${actor.name}.${id}.${++ids}`,
    name: id,
    identifier: id,
    type,
    actor,
    effects,
    flags,
    isOwner: true,
    documentName: "Item"
  };
  item.system = {
    ...(uses
      ? {
          uses: {
            max: uses,
            spent: 0,
            get value() {
              return this.max - this.spent;
            }
          }
        }
      : {}),
    activities: collection(),
    ...system
  };
  item.update = async data => Object.entries(data).forEach(([p, v]) => setPath(item, p, v));
  actor.items.push(item);
  docs.set(item.uuid, item);
  return item;
}
export function creature(
  name,
  { x = 0, owner, features = [], side = 1, ac = 10, hp = 20, classes = {}, abilities = {}, type = "character", scene }
) {
  const effects = collection();
  const actor = {
    uuid: `Actor.${name}.${++ids}`,
    name,
    type,
    documentName: "Actor",
    flags: {},
    effects,
    isOwner: true,
    items: collection(),
    classes: Object.fromEntries(Object.entries(classes).map(([k, levels]) => [k, { system: { levels } }])),
    statusSet: new Set(),
    get statuses() {
      return new Set([...this.statusSet, ...effects.flatMap(e => [...e.statuses])]);
    },
    system: {
      attributes: { ac: { value: ac }, hp: { value: hp, max: hp, temp: 0 }, prof: 3, movement: { walk: 30 } },
      abilities: Object.fromEntries(
        ["str", "dex", "con", "int", "wis", "cha"].map(a => [
          a,
          { value: 14, mod: 2, save: { value: 0 }, ...abilities[a] }
        ])
      ),
      traits: { dr: { value: new Set() }, ci: { value: new Set() } }
    },
    getRollData() {
      return {
        abilities: this.system.abilities,
        attributes: this.system.attributes,
        prof: 3,
        classes: Object.fromEntries(Object.entries(classes).map(([k, levels]) => [k, { levels }]))
      };
    },
    testUserPermission: u => u === owner,
    async update(data) {
      for (const [p, v] of Object.entries(data)) setPath(this, p, v);
    },
    /** As dnd5e: Immunity, modifications, the multiplier, Resistance, Vulnerability. */
    calculateDamage(parts, { multiplier = 1, ignore = {} } = {}) {
      const { dr, di, dv, dm } = this.system.traits,
        set = trait => trait?.value ?? new Set(),
        skips = (what, type) => ignore === true || ignore[what] === true || !!ignore[what]?.has?.(type);
      const out = parts.map(p => {
        const part = { ...p, active: { type: {} } },
          has = (what, trait) => {
            const yes = set(trait).has(p.type) && !skips(what, p.type);
            if (yes) part.active.type[what] = true;
            return yes;
          };
        if (["healing", "temphp"].includes(p.type)) return { ...part, value: -p.value * multiplier };
        if (has("immunity", di)) return { ...part, value: 0 };
        if (dm?.amount?.[p.type] && ignore !== true) part.value = Math.max(0, part.value + dm.amount[p.type]);
        part.value *= multiplier;
        if (has("resistance", dr)) part.value = Math.trunc(part.value / 2);
        if (has("vulnerability", dv)) part.value *= 2;
        return part;
      });
      out.amount = Math.trunc(out.reduce((n, p) => n + p.value, 0));
      return out;
    },
    async applyDamage(parts, { multiplier = 1, ignore } = {}) {
      const h = this.system.attributes.hp;
      this.ignored = ignore;
      // As dnd5e: temporary Hit Points do not add up, and are the first to go.
      for (const p of parts.filter(p => p.type === "temphp")) h.temp = Math.max(h.temp ?? 0, p.value * multiplier);
      for (const p of parts.filter(p => p.type !== "temphp"))
        h.value = Math.min(
          h.max,
          Math.max(0, h.value + (p.type === "healing" ? 1 : -1) * Math.floor(p.value * multiplier))
        );
    },
    async toggleStatusEffect(s, { active }) {
      this.statusSet[active ? "add" : "delete"](s);
    },
    async createEmbeddedDocuments(kind, list, { keepId = false } = {}) {
      return list.map(data => {
        const id = (keepId && data._id) || `e${++ids}`;
        const effect = {
          ...data,
          id,
          _id: id,
          uuid: `Effect.${id}`,
          active: true,
          parent: actor,
          documentName: "ActiveEffect",
          statuses: new Set(data.statuses ?? [])
        };
        effect.delete = async () => {
          effects.splice(effects.indexOf(effect), 1);
          docs.delete(effect.uuid);
        };
        effect.toObject = () => ({ ...data, _id: id });
        effect.update = async changes => {
          for (const [path, value] of Object.entries(changes)) {
            const keys = path.split("."),
              last = keys.pop();
            keys.reduce((o, k) => (o[k] ??= {}), effect)[last] = path === "statuses" ? new Set(value) : value;
          }
          return effect;
        };
        effect.setFlag = (scope, key, value) => effect.update({ [`flags.${scope}.${key}`]: value });
        effects.push(effect);
        docs.set(effect.uuid, effect);
        return effect;
      });
    },
    async deleteEmbeddedDocuments(kind, list) {
      for (const id of list) await effects.find(e => e.id === id)?.delete();
    },
    async rollSavingThrow({ rolls: [{ options }] }) {
      actor.saves.push(options);
      return [{ total: actor.nextSaves.shift() ?? 10, d20: { total: 10 } }];
    },
    saves: [],
    nextSaves: []
  };
  for (const id of features) giveItem(actor, id);
  actor.token = {
    id: `t${++ids}`,
    uuid: `Token.${name}.${ids}`,
    name,
    x,
    y: 0,
    width: 1,
    height: 1,
    elevation: 0,
    disposition: side,
    parent: scene,
    actor,
    async move([to]) {
      Object.assign(this, { x: to.x ?? this.x, y: to.y ?? this.y });
    }
  };
  scene.tokens.push(actor.token);
  docs.set(actor.uuid, actor);
  docs.set(actor.token.uuid, actor.token);
  return actor;
}
/** Give an effect the way ARC itself does. */
export const affect = (target, source, origin, more = {}) =>
  target.createEmbeddedDocuments("ActiveEffect", [
    {
      name: source,
      flags: { "arc-core": { effect: { source, origin: origin.uuid, item: more.item ?? null } } },
      ...more
    }
  ]);

/** An activity that rolls: `d20` is the total of its attack, `damage` its formula. */
export function activity(
  item,
  {
    type = "attack",
    name = "",
    kind = "melee",
    classification = "weapon",
    ability = "str",
    d20 = 15,
    damage = "1d8",
    damageType = "slashing",
    dc = 13,
    save = ["dex"],
    cost = "action",
    Flow
  }
) {
  const { actor } = item;
  const a = {
    id: `a${++ids}`,
    uuid: `Activity.${++ids}`,
    type,
    name,
    item,
    actor,
    ability,
    isSpell: item.type === "spell",
    activation: { type: cost },
    attack: { type: { value: kind, classification } },
    damage: { parts: damage ? [{ types: new Set([damageType]) }] : [], onSave: "half" },
    save: { ability: new Set(save), dc: { value: dc } },
    target: {},
    range: {},
    rolled: [],
    used: 0,
    async rollAttack(config) {
      const roll = { parts: [], options: {} },
        setup = { ...config, subject: a, rolls: [roll], ability };
      prepareAttack(setup);
      Hooks.callAll("dnd5e.postAttackRollConfiguration", [], setup);
      a.rolled.push(roll.options);
      return [
        {
          formula: "1d20",
          total: d20,
          options: {
            advantageMode: (roll.options.advantage ? 1 : 0) - (roll.options.disadvantage ? 1 : 0),
            ability,
            mastery: item.mastery
          },
          isCritical: !!a.crit,
          isFumble: false
        }
      ];
    },
    async rollDamage({ rolls = [], attackMode }) {
      a.damageMode = attackMode;
      const config = {
        subject: a,
        rolls: [{ parts: [damage], options: { type: type === "heal" ? "healing" : damageType } }, ...rolls]
      };
      Hooks.callAll("dnd5e.preRollDamage", config);
      return config.rolls.map(r => new FakeRoll(r.parts.join("+"), {}, r.options).evaluateNow());
    },
    async use(usage) {
      a.used++;
      return { arc: new Flow(a, { usage }).run() };
    }
  };
  item.system.activities.push(a);
  docs.set(a.uuid, a);
  return a;
}
let prepareAttack;
export const usePrepare = fn => (prepareAttack = fn);
