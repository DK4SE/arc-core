/**
 * A small table on paper: it plays a rule sheet step by step, with dice and answers written down beforehand. It shows
 * whether a sheet says enough to reach the result of the book. It is not ARC's engine and shares no code with it.
 *
 * Everything that is going on lives in `this.s`, plain data: what is being resolved is a stack of frames, and each frame
 * knows the list of steps it is at. A reaction is a frame on top of the one it interrupts. So the table can stop after
 * any step, be written to a file, and go on: `freeze` does that after every single step.
 */
export const at = (sheets, path) => path.split(".").reduce((o, k) => o?.[k], sheets);
const SIZES = ["tiny", "small", "medium", "large", "huge", "gargantuan"];
const INCAPACITATES = ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"];
const STILL = ["grappled", "restrained", "paralyzed", "petrified", "unconscious"];
const EASY = ["restrained", "paralyzed", "petrified", "stunned", "unconscious"];
const list = v => (v === undefined ? [] : [v].flat());

export class Table {
  constructor({ who, dice = [], answers = {}, rulings = {}, scene = {} }, sheets, { freeze = false } = {}) {
    this.sheets = sheets;
    this.freeze = freeze;
    this.s = {
      c: {},
      states: [],
      stack: [],
      order: Object.keys(who),
      turn: null,
      n: 0,
      time: 0,
      ids: 0,
      used: {},
      shared: {},
      dice: [...dice],
      answers,
      rulings,
      scene,
      asked: [],
      rolled: [],
      open: []
    };
    for (const [id, c] of Object.entries(who)) this.seat(id, c);
  }
  seat(id, c) {
    this.s.c[id] = structuredClone({
      max: c.hp,
      speed: 30,
      size: "medium",
      pb: 3,
      level: 1,
      abilities: {},
      slots: {},
      attacks: 1,
      ...c,
      points: { ...c.points },
      full: { ...c.points },
      spent: {},
      moved: 0,
      spentUses: {}
    });
    for (const name of c.has ?? [])
      for (const [state, def] of Object.entries(this.sheets[name].states ?? {}))
        if (def.always) this.add(name, state, id, id, {});
  }

  /* What is true now */

  states(bearer, name, source) {
    return this.s.states.filter(
      st => (!bearer || st.bearer === bearer) && (!name || st.name === name) && (!source || st.source === source)
    );
  }
  def(st) {
    return this.sheets[st.sheet].states[st.name];
  }
  conditions(id) {
    const c = this.s.c[id];
    const found = new Set(this.states(id).flatMap(st => this.def(st).gives?.conditions ?? []));
    if (c.down) found.add("unconscious");
    if ([...found].some(x => INCAPACITATES.includes(x))) found.add("incapacitated");
    return found;
  }
  distance(a, b) {
    const [p, q] = [a, b].map(x => (Array.isArray(x) ? x : this.s.c[x].at));
    return Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]));
  }
  inside(st, id, spot = null) {
    const { area } = this.def(st),
      a = this.s.c[st.bearer],
      b = this.s.c[id];
    if (id === st.bearer) return !!area.self;
    if (st.data.spare?.includes(id) || (area.who === "allies" && a.team !== b.team)) return false;
    return this.distance(spot ?? id, st.bearer) <= area.radius;
  }
  inForce(st) {
    const { offIf } = this.def(st);
    return !offIf || !this.holds(offIf, { self: st.bearer, target: st.bearer, source: st.source });
  }
  /** What gives a creature this. The same effect from two sources counts once, the better one. */
  bearing(id, key) {
    const best = new Map();
    for (const st of this.s.states) {
      const def = this.def(st);
      if (def.gives?.[key] === undefined || !(def.area ? this.inside(st, id) : st.bearer === id) || !this.inForce(st))
        continue;
      const worth = key === "save" ? this.value(def.gives.save, { self: st.source }) : 0,
        same = `${st.sheet}.${st.name}`;
      if (!best.has(same) || best.get(same).worth < worth) best.set(same, { gives: def.gives, st, worth });
    }
    return [...best.values()];
  }
  ac(id) {
    return this.bearing(id, "ac").reduce((n, { gives }) => n + gives.ac, this.s.c[id].ac);
  }
  speed(id) {
    if (STILL.some(x => this.conditions(id).has(x))) return 0;
    return this.bearing(id, "halfSpeed").reduce(n => Math.floor(n / 2), this.s.c[id].speed);
  }
  denied(id, what) {
    if (this.conditions(id).has("incapacitated") && what !== "leave") return true;
    return this.bearing(id, "deny").some(({ gives }) => gives.deny.includes(what));
  }

  /** Conditions of a sheet: every entry has to be true. */
  holds(cond, ctx) {
    return Object.entries(cond ?? {}).every(([key, v]) => TESTS[key](this, v, ctx));
  }
  who(ref, ctx) {
    return { self: ctx.self, target: ctx.target, source: ctx.source, other: ctx.event?.other }[ref] ?? ref;
  }

  /* Numbers and dice */

  value(formula, ctx, { critical = false } = {}) {
    const c = this.s.c[ctx.self] ?? {};
    const names = {
      level: c.level,
      pb: c.pb,
      dc: this.s.c[ctx.source ?? ctx.self]?.dc,
      spellAttack: c.spellAttack,
      slot: ctx.slot,
      ...c.abilities
    };
    Object.assign(names, { taken: ctx.event?.taken, amount: ctx.amount, more: ctx.more ?? 0 });
    // Numbers of the class tables.
    Object.assign(names, { sneak: Math.ceil(c.level / 2), rage: c.level >= 16 ? 4 : c.level >= 9 ? 3 : 2 });
    let text = String(formula).replace(/[a-zA-Z]{2,}/g, w => (w in Math ? `Math.${w}` : String(names[w] ?? 0)));
    text = text.replace(/(\([^()]*\)|\d+)d(\d+)/g, (_, count, sides) => {
      const n = sum(count) * (critical ? 2 : 1);
      return this.roll(n, Number(sides));
    });
    return sum(text);
  }
  roll(count, sides) {
    const n = this.s.dice.shift();
    if (n === undefined) throw new Error(`no die left for ${count}d${sides}`);
    if (n < count || n > count * sides) throw new Error(`${n} is no result of ${count}d${sides}`);
    if (sides !== 20) this.s.rolled.push(`${count}d${sides}`);
    return n;
  }
  d20(up, down) {
    const first = this.roll(1, 20);
    if (up === down) return first;
    const second = this.roll(1, 20);
    return up ? Math.max(first, second) : Math.min(first, second);
  }
  /** Does somebody want this? Nobody is asked twice about the same thing, and every question is remembered. */
  ask(key, who) {
    this.s.asked.push(`${key} ${who}`);
    const a = this.s.answers[key];
    return Array.isArray(a) ? a.includes(who) : a;
  }

  /* States */

  add(sheet, name, bearer, source, ctx) {
    const def = this.sheets[sheet].states[name];
    if (def.unique) {
      const old = this.states(null, name, source).filter(st => st.sheet === sheet);
      if (old.length && def.unique.ruling) {
        const ruling = this.s.rulings[def.unique.ruling];
        if (!ruling) return this.s.open.push(def.unique.ruling);
        if (ruling === "refuse") return;
      }
      old.forEach(st => this.end(st));
    }
    // A condition does not stack with itself: the newer one of the same source takes the place of the older.
    for (const st of this.states(bearer, name, source)) if (st.sheet === sheet) this.end(st, true);
    const st = { id: ++this.s.ids, sheet, name, bearer, source, n: this.s.n, own: this.s.turn, data: {} };
    st.data = { slot: ctx.slot, spare: ctx.spare, pick: ctx.pick, use: ctx.use };
    st.until = this.until(def.lasts ?? {}, ctx, bearer, source);
    if (def.lasts?.concentration) {
      const mine = `${ctx.root}`;
      if (this.s.c[source].focus !== mine) this.unfocus(source);
      this.s.c[source].focus = mine;
      st.focus = mine;
    }
    this.s.states.push(st);
    if (def.gives?.conditions?.some(x => INCAPACITATES.includes(x)) || def.gives?.deny?.includes("concentration"))
      this.unfocus(bearer);
    if (this.conditions(bearer).has("incapacitated")) this.emit("incapacitated", { subject: bearer });
    return st;
  }
  until({ turn, whose = "target", next, seconds }, ctx, bearer, source) {
    const until = {};
    if (turn) Object.assign(until, { turn, whose: whose === "source" ? source : bearer, after: next ? this.s.n : 0 });
    // { 1: 3600, 3: 28800 }: by the level of the slot.
    const level = typeof seconds === "object" && Math.max(...Object.keys(seconds).filter(n => n <= ctx.slot));
    if (seconds) until.time = this.s.time + (level ? seconds[level] : this.value(seconds, { ...ctx, self: source }));
    return until;
  }
  end(st, quiet = false) {
    if (!this.s.states.includes(st) && !this.s.states.some(x => x.id === st.id)) return;
    this.s.states = this.s.states.filter(x => x.id !== st.id);
    const { focus } = st;
    if (focus && !quiet && !this.s.states.some(x => x.focus === focus) && this.s.c[st.source]?.focus === focus)
      this.s.c[st.source].focus = null;
  }
  unfocus(id) {
    const { focus } = this.s.c[id] ?? {};
    if (!focus) return;
    this.s.c[id].focus = null;
    for (const st of this.s.states.filter(x => x.focus === focus)) this.end(st);
    for (const [who, c] of Object.entries(this.s.c)) if (c.bound === focus) this.leave(who);
  }
  leave(id) {
    const { bound } = this.s.c[id];
    delete this.s.c[id];
    this.s.order = this.s.order.filter(x => x !== id);
    this.s.states = this.s.states.filter(st => st.bearer !== id && st.source !== id);
    for (const c of Object.values(this.s.c)) if (bound && c.focus === bound) c.focus = null;
  }

  /* What happens, and who hears of it */

  emit(name, event, on = null) {
    const heard = [];
    const add = (path, rule, self, source, st) => {
      if (!list(rule.when).includes(name)) return;
      const ctx = { self, source, target: event.other ?? event.subject, event: { name, ...event }, on, st: st?.id };
      ctx.slot = st?.data.slot;
      ctx.pick = st?.data.pick;
      if ((rule.who ?? "self") !== "any" && this.who(rule.who ?? "self", ctx) !== event.subject) return;
      if (rule.other && this.who(rule.other, ctx) !== event.other) return;
      heard.push({ path, gate: true, ctx });
    };
    for (const [id, c] of Object.entries(this.s.c)) {
      for (const sheet of ["core", ...(c.has ?? [])]) {
        this.sheets[sheet].rules?.forEach((r, i) => add(`${sheet}.rules.${i}`, r, id, id));
        for (const [use, u] of Object.entries(this.sheets[sheet].uses ?? {}))
          u.trigger?.forEach((r, i) => add(`${sheet}.uses.${use}.trigger.${i}`, r, id, id));
      }
    }
    for (const st of this.s.states) {
      const def = this.def(st);
      def.rules?.forEach((rule, i) => {
        const path = `${st.sheet}.states.${st.name}.rules.${i}`;
        if (rule.who !== "inside") return add(path, rule, st.bearer, st.source, st);
        const { subject } = event;
        if (!list(rule.when).includes(name) || !this.inForce(st) || (event.area && event.area !== st.id)) return;
        if (event.area || this.inside(st, subject)) {
          const ctx = { self: st.source, source: st.source, target: subject, event: { name, ...event }, st: st.id };
          heard.push({ path, gate: true, ctx: { ...ctx, slot: st.data.slot, pick: st.data.pick } });
        }
      });
    }
    // The first one heard is the first one resolved.
    for (const f of heard.reverse()) this.push(f.path, f.ctx, { gate: true });
  }
  push(path, ctx, more = {}) {
    const f = { id: ++this.s.ids, path, i: 0, phase: 0, ctx, ...more };
    this.s.stack.push(f);
    return f;
  }
  frame(id) {
    return this.s.stack.find(f => f.id === id);
  }
  run() {
    let steps = 0;
    while (this.s.stack.length) {
      if (++steps > 5000) throw new Error("it never ends");
      this.step(this.s.stack.at(-1));
      if (this.freeze) this.s = JSON.parse(JSON.stringify(this.s));
    }
  }
  /** One step of the topmost frame. */
  step(f) {
    if (f.gate) return this.gate(f);
    if (f.use) return this.useStep(f);
    const steps = at(this.sheets, f.path),
      step = steps[f.i];
    if (!step) return void this.s.stack.pop();
    if (!f.phase && step.if && !this.holds(step.if, f.ctx)) return void f.i++;
    const kind = Object.keys(step).find(k => k in STEPS);
    if (!kind) throw new Error(`no step in ${f.path}.${f.i}`);
    const again = STEPS[kind](this, step[kind], f, step, `${f.path}.${f.i}`);
    if (again) f.phase++;
    else {
      f.i++;
      f.phase = 0;
    }
  }
  /** May this rule go on, now that its turn has come? What was true when it was heard may not be true anymore. */
  gate(f) {
    this.s.stack.pop();
    const rule = at(this.sheets, f.path),
      { ctx } = f,
      { self } = ctx,
      c = this.s.c[self];
    if (!c || (ctx.st && !this.s.states.some(st => st.id === ctx.st))) return;
    if (rule.after === "next" && this.s.states.find(st => st.id === ctx.st).n >= this.s.n) return;
    if (!this.holds(rule.if, ctx)) return;
    const [sheet] = f.path.split("."),
      limit = rule.limit && [f.path, self, rule.limit.includes("target") ? ctx.target : "", this.s.n].join();
    if (limit && this.s.used[limit]) return;
    // Somebody else has stopped it already.
    if (ctx.event.name === "casting" && this.frame(ctx.on)?.ctx.cancelled) return;
    const use = /^(.*)\.trigger\.\d+$/.exec(f.path)?.[1] ?? null;
    if (use && this.refusal(self, use, { on: list(this.who(rule.on ?? "target", ctx)), ask: true })) return;
    if (rule.pay && Object.entries(rule.pay).some(([k, n]) => (c.points[k] ?? 0) < n)) return;
    const answer = rule.ask ? this.ask(rule.ask, self) : true;
    if (!answer) return;
    for (const [k, n] of Object.entries(rule.pay ?? {})) c.points[k] -= n;
    if (limit) this.s.used[limit] = true;
    if (!use) return void this.push(`${f.path}.do`, ctx);
    const on = list(this.who(rule.on ?? "target", ctx));
    this.begin(
      self,
      use,
      { on, slot: typeof answer === "number" ? answer : undefined },
      { on: ctx.on, event: ctx.event, sheet }
    );
  }

  /* Using something */

  slotFor(id, use, slot) {
    if (!use.slot) return 0;
    const { slots } = this.s.c[id];
    return (
      Object.keys(slots)
        .map(Number)
        .find(n => slots[n] > 0 && n >= use.slot && (!slot || n === slot)) ?? null
    );
  }
  /** Why it cannot be done. Null when it can. */
  refusal(id, path, opts) {
    const use = at(this.sheets, path),
      c = this.s.c[id],
      cost = opts.cost ?? list(use.cost)[0],
      on = list(opts.on);
    if (this.denied(id, cost === "move" ? "leave" : cost) || this.denied(id, path)) return "it can't act like that";
    if (use.slot !== undefined && this.denied(id, "spells")) return "no spells";
    if (cost === "action" && c.spent.action) return "no action left";
    if (cost === "attack" && !(c.left > 0) && (c.spent.action || this.s.turn !== id)) return "no attack left";
    if (["bonus", "reaction"].includes(cost) && c.spent[cost]) return `no ${cost} left`;
    if (["action", "bonus", "attack"].includes(cost) && this.s.turn !== id) return "not its turn";
    if (this.bearing(id, "oneOf").length && (cost === "bonus" ? c.spent.action : cost === "action" && c.spent.bonus))
      return "one or the other";
    if (use.pay && Object.entries(use.pay).some(([k, n]) => (c.points[k] ?? 0) < n)) return "nothing left to pay with";
    if (use.recharge && c.spentUses[path]) return "not recharged";
    if (use.once && c.spentUses[path]) return "not again before its next turn";
    if (use.slot) {
      const slot = this.slotFor(id, use, opts.slot);
      if (slot === null) return "no slot";
      if (this.s.used[`slot ${id} ${this.s.n}`]) return "one slot in a turn";
      if (use.targets && on.length > this.value(use.targets, { self: id, slot })) return "too many targets";
    }
    if (use.swap !== undefined && (opts.swap ?? 0) > use.swap) return "too many swapped";
    const ctx = { self: id, at: opts.at, sheet: path };
    if (use.range && !opts.at && on.some(t => t !== id && this.distance(id, t) > use.range)) return "out of range";
    if (use.needs && !(on.length ? on : [id]).every(t => this.holds(use.needs, { ...ctx, target: t })))
      return "not possible";
    return null;
  }
  begin(id, path, opts, more = {}) {
    const root = ++this.s.ids;
    const ctx = { self: id, source: id, root, use: path, on: more.on, event: more.event };
    Object.assign(ctx, {
      pick: opts.pick,
      spare: opts.spare,
      at: opts.at,
      to: opts.to,
      toward: opts.toward,
      swap: opts.swap
    });
    this.push(path, ctx, { use: path, opts: { ...opts, on: list(opts.on) } });
  }
  useStep(f) {
    const use = at(this.sheets, f.path),
      { ctx, opts } = f,
      c = this.s.c[ctx.self];
    if (f.phase === 0) {
      const cost = opts.cost ?? list(use.cost)[0];
      if (cost === "attack") {
        if (c.left > 0) c.left--;
        else Object.assign(c, { left: c.attacks - 1, spent: { ...c.spent, action: true } });
      } else if (cost === "move") c.moved += use.feet;
      else if (cost && cost !== "free") c.spent[cost] = true;
      for (const [k, n] of Object.entries(use.pay ?? {})) c.points[k] -= n;
      if (use.recharge || use.once) c.spentUses[f.path] = true;
      ctx.slot = this.slotFor(ctx.self, use, opts.slot);
      if (ctx.slot) this.s.used[`slot ${ctx.self} ${this.s.n}`] = true;
      f.phase = 1;
      if (use.spell) this.emit("casting", { subject: ctx.self, other: null, components: use.spell.components }, f.id);
      return;
    }
    if (f.phase === 1) {
      f.phase = 2;
      if (ctx.cancelled) {
        // The slot comes back, and the one slot of this turn with it. The action does not.
        delete this.s.used[`slot ${ctx.self} ${this.s.n}`];
        return void this.s.stack.pop();
      }
      if (ctx.slot) c.slots[ctx.slot]--;
      const missiles = use.targeting ? [...new Set(opts.on)] : [];
      for (const t of missiles) this.emit("targeted", { subject: t, other: ctx.self, by: f.path }, f.id);
      return;
    }
    this.s.stack.pop();
    const targets = use.together || !opts.on.length ? [opts.on[0]] : opts.on;
    const second = opts.second ?? opts.on[0];
    for (const target of [...targets].reverse())
      this.push(`${f.path}.steps`, { ...ctx, target, second, area: ctx.root });
  }

  /* Damage */

  hurt(id, parts, { by = null, critical = false, slays = null } = {}) {
    const c = this.s.c[id],
      sums = {},
      took = {};
    // Damage of one type is one amount: halved, it is rounded down once.
    for (const { amount, type } of parts) sums[type] = (sums[type] ?? 0) + amount;
    for (const [type, amount] of Object.entries(sums)) {
      const resists = c.resist?.includes(type) || this.conditions(id).has("petrified");
      const half = resists || this.bearing(id, "resist").some(({ gives }) => gives.resist.includes(type));
      took[type] = half ? Math.floor(amount / 2) : amount;
    }
    const taken = Object.values(took).reduce((a, b) => a + b, 0),
      before = c.hp;
    c.hp = Math.max(0, c.hp - taken);
    const event = { subject: id, other: by, taken, took, types: Object.keys(took), critical, slays };
    if (!taken) return event;
    this.push("core.zero", { self: id, target: id, event: { ...event, before } });
    if (c.hp === 0 && before > 0) this.emit("zero", event);
    this.emit("hurt", event);
    return event;
  }

  /* Turns, movement, time */

  expire(when, id) {
    for (const st of [...this.s.states]) {
      const { turn, whose, after, time } = st.until;
      if (time !== undefined && this.s.time >= time) this.end(st);
      else if (turn === when && whose === id && this.s.n > after) this.end(st);
    }
  }
  turnTo(id) {
    const last = this.s.turn;
    if (last && this.s.c[last]) {
      this.emit("turnEnd", { subject: last });
      this.run();
      this.expire("end", last);
      this.run();
    }
    Object.assign(this.s, { turn: id, n: this.s.n + 1, time: this.s.time + 1 });
    const c = this.s.c[id];
    Object.assign(c, { spent: {}, left: 0, moved: 0 });
    if ("legendary" in c.points) c.points.legendary = c.full.legendary;
    for (const path of Object.keys(c.spentUses)) {
      const { recharge, once } = at(this.sheets, path);
      if (once || (recharge && this.roll(1, 6) >= recharge)) delete c.spentUses[path];
    }
    this.expire("start", id);
    this.emit("turnStart", { subject: id });
    this.run();
  }
  /** Somebody goes somewhere, five feet at a time. Whoever is in an area, or comes into one, hears of it. */
  move(id, [x, y], going = false) {
    // Read anew at each step: what is in `s` may have been written down and read again in between.
    for (let left = 200; left && this.s.c[id]; left--) {
      const c = this.s.c[id];
      if (c.at[0] === x && c.at[1] === y) return;
      const was = this.s.states.filter(st => this.def(st).area).map(st => [st, this.around(st)]);
      c.at = [c.at[0] + 5 * Math.sign(x - c.at[0]), c.at[1] + 5 * Math.sign(y - c.at[1])];
      for (const [st, before] of was)
        for (const who of this.around(st))
          if (!before.includes(who))
            this.emit(st.bearer === id ? "areaArrives" : "areaEntered", { subject: who, area: st.id });
      // In the middle of something, what this set off waits on the stack.
      if (!going) this.run();
    }
  }
  around(st) {
    return Object.keys(this.s.c).filter(id => this.inside(st, id));
  }

  /* The commands of a case */

  path(use) {
    const [sheet, name] = use.split(".");
    return `${sheet}.uses.${name ?? "use"}`;
  }
  play([command, ...args]) {
    COMMANDS[command](this, ...args);
    this.run();
  }
  see(question) {
    const [what, ...args] = question.split(" ");
    return QUESTIONS[what](this, ...args);
  }
}

/** Only numbers, signs and Math.something are left by now. */
function sum(text) {
  if (/[^\d\s+\-*/().,]/.test(text.replace(/Math\.(?:max|min|floor|ceil)/g, ""))) throw new Error(`what is "${text}"?`);
  return Function(`return Math.floor(${text})`)();
}
const COMMANDS = {
  turn: (t, id) => t.turnTo(id),
  use(t, id, use, opts = {}) {
    const no = t.refusal(id, t.path(use), opts);
    if (no) throw new Error(`${id} ${use}: ${no}`);
    if (opts.command) t.s.used[`command ${id} ${t.s.n}`] = true;
    t.begin(id, t.path(use), opts);
  },
  move: (t, id, to) => t.move(id, to),
  hurt: (t, id, amount, type, more) => t.hurt(id, [{ amount, type }], more),
  wait(t, seconds) {
    t.s.time += seconds;
    t.expire("", null);
  },
  put: (t, id, what) => Object.assign(t.s.c[id], what),
  give(t, id, what, { from = id } = {}) {
    const [sheet, state] = what.includes(".") ? what.split(".") : ["core", what];
    t.add(sheet, state, id, from, {});
  },
  take: (t, id, what) => t.states(id, what).forEach(st => t.end(st))
};
const QUESTIONS = {
  hp: (t, id) => t.s.c[id].hp,
  max: (t, id) => t.s.c[id].max,
  ac: (t, id) => t.ac(id),
  speed: (t, id) => t.speed(id),
  size: (t, id) => t.s.c[id].size,
  kind: (t, id) => t.s.c[id].kind,
  team: (t, id) => t.s.c[id].team,
  at: (t, id) => t.s.c[id].at.join(),
  moved: (t, id) => t.s.c[id].moved,
  dead: (t, id) => !!t.s.c[id].dead,
  here: (t, id) => id in t.s.c,
  has: (t, id, what) => t.conditions(id).has(what),
  bears: (t, id, state) => t.states(id, state).length > 0,
  concentrates: (t, id) => !!t.s.c[id].focus,
  points: (t, id, what) => t.s.c[id].points[what],
  slots: (t, id, level) => t.s.c[id].slots[level],
  spent: (t, id, what) => !!t.s.c[id].spent[what],
  may: (t, id, what) => !t.denied(id, what) && !t.s.c[id].spent[what],
  ready: (t, id, use) => !t.s.c[id].spentUses[t.path(use)],
  after: (t, id) => t.s.order[t.s.order.indexOf(id) + 1],
  asked: (t, key, who) => t.s.asked.filter(a => (who ? a === `${key} ${who}` : a.startsWith(`${key} `))).length,
  rolled: t => t.s.rolled.join(" "),
  save: (t, id, ability, dc) => saveRoll(t, id, ability, Number(dc))
};
/** One saving throw, with everything that bears on it. */
function saveRoll(t, id, ability, dc) {
  const has = t.conditions(id),
    c = t.s.c[id];
  if (["str", "dex"].includes(ability) && ["paralyzed", "petrified", "stunned", "unconscious"].some(x => has.has(x)))
    return false;
  const up = t.bearing(id, "saveAdvantage").some(({ gives }) => gives.saveAdvantage.includes(ability)),
    down = ability === "dex" && has.has("restrained");
  const bonus = t.bearing(id, "save").reduce((n, { worth }) => n + worth, c.abilities[ability] ?? 0);
  return t.d20(up, down) + bonus >= dc;
}

/** What a sheet may ask for. `ctx.target` is the creature in question, `ctx.self` whose rule it is. */
export const TESTS = {
  any: (t, conds, ctx) => conds.some(c => t.holds(c, ctx)),
  not: (t, cond, ctx) => !t.holds(cond, ctx),
  kind: (t, kinds, { target }) => list(kinds).includes(t.s.c[target].kind),
  size: (t, size, { target }) => t.s.c[target].size === size,
  sizeAtMost: (t, size, { target }) => SIZES.indexOf(t.s.c[target].size) <= SIZES.indexOf(size),
  has: (t, conditions, { target }) => list(conditions).some(x => t.conditions(target).has(x)),
  selfHas: (t, conditions, { self }) => list(conditions).some(x => t.conditions(self).has(x)),
  /** The target bears a state that this very creature gave. */
  bears: (t, state, { target, self }) => t.states(target, state, self).length > 0,
  bearsAny: (t, state, { target }) => t.states(target, state).length > 0,
  selfBears: (t, state, { self }) => t.states(self, state).length > 0,
  /** How many creatures bear a state of mine. */
  bearersBelow: (t, [state, n], { self }) => t.states(null, state, self).length < n,
  /** Whoever bore a state of mine is at 0 Hit Points, or gone. */
  bearerDown: (t, state, { self }) => t.states(null, state, self).some(st => !(t.s.c[st.bearer]?.hp > 0)),
  within: (t, feet, { self, target }) => t.distance(self, target) <= feet,
  /** Somebody else of my side is near the target, and able to act. */
  helped: (t, feet, { self, target }) =>
    Object.entries(t.s.c).some(
      ([id, c]) =>
        ![self, target].includes(id) &&
        c.team === t.s.c[self].team &&
        t.distance(id, target) <= feet &&
        !t.conditions(id).has("incapacitated")
    ),
  enemy: (t, yes, { self, target }) => (t.s.c[self].team !== t.s.c[target]?.team) === yes,
  samePlane: (t, _, { self, target }) => (t.s.c[self].plane ?? "") === (t.s.c[target].plane ?? ""),
  selfSpeed: (t, feet, { self }) => t.speed(self) === feet,
  selfArmor: (t, armor, { self }) => t.s.c[self].armor === armor,
  selfForm: (t, forms, { self }) => list(forms).includes(t.s.c[self].form),
  attuned: (t, item, { self }) => !!t.s.c[self].attuned?.includes(item),
  selfAtZero: (t, yes, { self }) => (t.s.c[self].hp === 0) === yes,
  concentrates: (t, yes, { self }) => !!t.s.c[self].focus === yes,
  damage: (t, types, { event }) => event.types.some(x => list(types).includes(x)),
  critical: (t, yes, { event }) => !!event.critical === yes,
  components: (t, yes, { event }) => event.components?.length > 0 === yes,
  by: (t, path, { event }) => event.by === t.path(path),
  weapon: (t, any, { event }) => list(any).some(x => event.weapon?.includes(x)),
  rolledWith: (t, mode, { event }) => event.mode === mode,
  ability: (t, abilities, { event }) => list(abilities).includes(event.ability),
  pick: (t, picks, ctx) => list(picks).includes(ctx.pick),
  /** The GM has ruled so. Without a ruling the question stays open, and the case does not pass. */
  ruling: (t, [question, answer]) => {
    if (!t.s.rulings[question] && !t.s.open.includes(question)) t.s.open.push(question);
    return t.s.rulings[question] === answer;
  },
  scene: (t, question) => (t.s.scene[question] ?? "no") === "yes",
  ownTurn: (t, yes, { self }) => (t.s.turn === self) === yes,
  commanded: (t, yes, { self }) => !!t.s.used[`command ${self} ${t.s.n}`] === yes,
  free: (t, _, ctx) => !Object.values(t.s.c).some(c => c.at.join() === ctx.at.join()),
  spotWithin: (t, feet, { self, at: spot }) => t.distance(self, spot) <= feet
};

/** What a step does. Returns true when the same step has more to do after what it set off. */
export const STEPS = {
  /** Roll to hit, let reactions change it, judge again, add up the damage, deal it at once, then the rest. */
  attack(t, { bonus, weapon = [], ability, reach }, f, step, path) {
    const { ctx } = f,
      { self, target } = ctx,
      now = f.roll;
    const hits = () => now.natural === 20 || (now.natural !== 1 && now.total >= t.ac(target));
    if (f.phase === 0) {
      const foe = t.conditions(target),
        me = t.conditions(self);
      const up =
          EASY.some(x => foe.has(x)) ||
          t.bearing(self, "attackAdvantage").some(({ gives }) => t.holds(gives.attackAdvantage, ctx)),
        down =
          t.bearing(target, "hardToHit").length > 0 || ["poisoned", "restrained", "frightened"].some(x => me.has(x));
      const natural = t.d20(up, down);
      f.roll = {
        natural,
        total: natural + t.value(bonus, ctx),
        mode: up === down ? "" : up ? "advantage" : "disadvantage"
      };
      f.roll.event = { subject: self, other: target, weapon, ability, mode: f.roll.mode, melee: !!reach };
      t.emit("attacked", { ...f.roll.event }, f.id);
      if (f.roll.natural === 20 || (f.roll.natural !== 1 && f.roll.total >= t.ac(target)))
        t.emit("hitBy", { ...f.roll.event, subject: target, other: self }, f.id);
      return true;
    }
    if (f.phase === 1) {
      if (!hits()) return false;
      const near = t.distance(self, target) <= 5 && ["paralyzed", "unconscious"].some(x => t.conditions(target).has(x));
      Object.assign(now, { critical: now.natural === 20 || near, parts: [] });
      for (const d of list(step.damage))
        now.parts.push({ amount: t.value(d.dice, ctx, { critical: now.critical }), type: d.type });
      t.emit("hit", { ...now.event, critical: now.critical, type: now.parts[0]?.type }, f.id);
      return true;
    }
    if (f.phase === 2) {
      if (now.parts.length) t.hurt(target, now.parts, { by: self, critical: now.critical });
      return true;
    }
    if (step.onHit && t.s.c[target]) t.push(`${path}.onHit`, { ...ctx });
    return false;
  },
  /** Roll, let the result be changed, then go one way or the other. */
  save(t, { ability, dc, who = "target", succeeds }, f, step, path) {
    const id = t.who(who, f.ctx);
    if (f.phase === 0) {
      if (!t.s.c[id]) return false;
      const sure = succeeds && t.holds(succeeds, { ...f.ctx, target: id });
      if (id !== f.ctx.self) t.emit("forcesSave", { subject: f.ctx.self, other: id });
      f.made = !!sure || saveRoll(t, id, ability, t.value(dc, f.ctx));
      if (!f.made) t.emit("saveFailed", { subject: id, other: f.ctx.self }, f.id);
      return true;
    }
    if (step.always) t.push(`${path}.always`, { ...f.ctx, target: id });
    const next = f.made ? "onSuccess" : "onFail";
    if (step[next]) t.push(`${path}.${next}`, { ...f.ctx, target: id });
    return false;
  },
  succeed(t, _, f) {
    t.frame(f.ctx.on).made = true;
  },
  damage(t, { dice, type, half, shared, more, who = "target", withAttack, slays }, f) {
    const { ctx } = f,
      attack = withAttack && t.frame(ctx.on);
    const key = `${ctx.area} ${dice}`,
      extra = { ...ctx, more: more && t.holds(more.if, ctx) ? more.dice : 0 };
    const id = t.who(who, ctx);
    if (!t.s.c[id] || t.bearing(id, "ignore").some(({ gives }) => gives.ignore.includes(f.path.split(".")[0]))) return;
    const amount = (shared && t.s.shared[key]) || t.value(dice, extra, { critical: !!attack?.roll.critical });
    if (shared) t.s.shared[key] = amount;
    const kind = type === "weapon" ? ctx.event.type : type.pick ? type.pick.find(x => x === ctx.pick) : type,
      part = { amount: half ? Math.floor(amount / 2) : amount, type: kind };
    if (attack) attack.roll.parts.push(part);
    else t.hurt(id, [part], { by: ctx.self, slays });
  },
  /** Several kinds of damage that are one blow, and what depends on how much of it was taken. */
  blow(t, parts, f, step, path) {
    const id = t.who("target", f.ctx);
    if (f.phase === 0) {
      f.took = t.hurt(
        id,
        parts.map(p => ({ amount: t.value(p.dice, f.ctx), type: p.type })),
        { by: f.ctx.self }
      ).took;
      return true;
    }
    if (step.then) t.push(`${path}.then`, { ...f.ctx, amount: f.took[step.counts] ?? 0 });
    return false;
  },
  heal(t, amount, f, { who = "target" }) {
    const id = t.who(who, f.ctx),
      c = t.s.c[id],
      n = t.value(amount, f.ctx);
    if (c.dead || t.bearing(id, "noHealing").length) return;
    c.hp = Math.min(c.max, c.hp + n);
    c.down = false;
  },
  setHp(t, n, f, { who = "self" }) {
    const c = t.s.c[t.who(who, f.ctx)];
    c.hp = Math.min(c.max, n);
  },
  lowerMaximum(t, amount, f) {
    const c = t.s.c[f.ctx.target];
    c.max = Math.max(0, c.max - t.value(amount, f.ctx));
    c.hp = Math.min(c.hp, c.max);
  },
  die(t, _, f) {
    const c = t.s.c[f.ctx.self];
    Object.assign(c, { dead: true, down: true });
    t.emit("died", { subject: f.ctx.self });
  },
  give(t, state, f, { who = "target" }) {
    const id = t.who(who, f.ctx);
    const [sheet, name] = state.includes(".") ? state.split(".") : [f.path.split(".")[0], state];
    if (t.s.c[id]) t.add(sheet, name, id, f.ctx.source ?? f.ctx.self, f.ctx);
  },
  /** "this" is the state whose rule is speaking. */
  end(t, state, f, { who = "target" }) {
    if (state === "concentration") return void t.unfocus(f.ctx.self);
    if (state === "this") return void t.s.states.filter(st => st.id === f.ctx.st).forEach(st => t.end(st));
    t.states(t.who(who, f.ctx), state).forEach(st => t.end(st));
  },
  /** A state of mine goes to somebody else, and keeps its time. */
  hand(t, state, f) {
    for (const st of t.states(null, state, f.ctx.self)) st.bearer = f.ctx.target;
  },
  /** Moved where the other one likes. */
  carry(t, feet, f) {
    if (f.ctx.to) t.move(f.ctx.target, f.ctx.to, true);
  },
  /** The same state goes on, counted from now. */
  extend(t, state, f) {
    const [st] = t.states(f.ctx.self, state);
    if (st) st.until = { ...st.until, after: t.s.n };
  },
  push(t, feet, f) {
    const { self, target } = f.ctx,
      c = t.s.c[target],
      way = Math.sign(c.at[0] - t.s.c[self].at[0]);
    t.move(target, [c.at[0] + way * feet, c.at[1]], true);
  },
  walk(t, _, f) {
    const { self, to } = f.ctx;
    if (to && t.distance(self, to) <= t.speed(self) / 2) t.move(self, to, true);
  },
  /** Everybody in a shape that begins at the one who uses it. */
  each(t, { shape, feet }, f, step, path) {
    const { self, toward = 1 } = f.ctx,
      [x, y] = t.s.c[self].at;
    const hit = Object.entries(t.s.c).filter(([id, c]) => {
      const dx = (c.at[0] - x) * toward,
        dy = Math.abs(c.at[1] - y);
      return id !== self && dx > 0 && dx <= feet && dy <= (shape === "cone" ? dx / 2 : feet / 2);
    });
    for (const [id] of hit.reverse()) t.push(`${path}.do`, { ...f.ctx, target: id });
  },
  /** One use made of others: "makes two Claw attacks and uses Bite". Whoever plays it picks a target for each. */
  uses(t, uses, f) {
    const plan = uses.flatMap(({ use, times = 1, swapped }) => {
      const n =
        swapped === undefined
          ? t.value(times, f.ctx)
          : swapped
            ? (f.ctx.swap ?? 0)
            : t.value(times, f.ctx) - (f.ctx.swap ?? 0);
      return Array.from({ length: n }, (_, i) => ({ use, on: i ? f.ctx.second : f.ctx.target }));
    });
    f.plan ??= plan;
    const next = f.plan[f.phase];
    if (!next) return false;
    const path = t.path(next.use),
      { needs, rays } = at(t.sheets, path);
    if (!needs || t.holds(needs, { self: f.ctx.self, target: next.on }))
      t.begin(f.ctx.self, path, { on: Array(rays ?? 1).fill(next.on), cost: "free" });
    return true;
  },
  /** A die decides. `again`: what has come up in this turn already is rolled again. */
  table(t, { die, again }, f, step, path) {
    const seen = `${path} ${f.ctx.self} ${t.s.n}`,
      had = (t.s.used[seen] ??= []);
    let n;
    do n = t.roll(1, die);
    while (again && had.includes(n));
    had.push(n);
    t.push(`${path}.rows.${n - 1}`, { ...f.ctx });
  },
  cancel(t, _, f) {
    const frame = t.frame(f.ctx.on);
    if (frame) frame.ctx.cancelled = true;
  },
  form(t, forms, f) {
    const c = t.s.c[f.ctx.self];
    c.form = f.ctx.pick;
    c.size = forms[f.ctx.pick];
  },
  become(t, what, f) {
    Object.assign(t.s.c[f.ctx.self], what);
  },
  summon(t, { id, stats, picks, sheet }, f) {
    const c = { ...stats, team: t.s.c[f.ctx.self].team, at: f.ctx.at, has: [sheet], level: f.ctx.slot };
    for (const key of ["ac", "hp"]) c[key] = t.value({ ...stats, ...picks[f.ctx.pick] }[key], f.ctx);
    Object.assign(c, picks[f.ctx.pick], { ac: c.ac, hp: c.hp, spellAttack: t.s.c[f.ctx.self].spellAttack });
    t.seat(id, c);
    const mine = `${f.ctx.root}`;
    t.unfocus(f.ctx.self);
    t.s.c[f.ctx.self].focus = mine;
    Object.assign(t.s.c[id], { form: f.ctx.pick, bound: mine, master: f.ctx.self });
    t.s.order = t.s.order.filter(x => x !== id);
    t.s.order.splice(t.s.order.indexOf(f.ctx.self) + 1, 0, id);
  },
  vanish(t, _, f) {
    t.leave(f.ctx.self);
  },
  note() {},
  /** At 0 Hit Points: dead or down, unless something has said otherwise by now. */
  settle(t, _, f) {
    const c = t.s.c[f.ctx.self];
    if (!c || c.hp > 0 || f.ctx.event.before === 0) return;
    const spared = (c.has ?? []).some(sheet => t.sheets[sheet].lingers);
    Object.assign(c, { down: true, dead: !!f.ctx.event.slays || (!c.player && !spared) });
    t.unfocus(f.ctx.self);
    t.emit("dropped", { ...f.ctx.event });
    if (c.dead) t.emit("died", { subject: f.ctx.self });
  }
};
