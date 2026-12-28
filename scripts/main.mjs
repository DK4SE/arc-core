import { entrance, listen, listening } from "./entrance.mjs";
import { ID, book, executor, setting, trace } from "./shared.mjs";
import { STAGES } from "./engine/executor.mjs";
import { registerAll } from "./content/index.mjs";
import { problems, applicable } from "./engine/rules.mjs";
import { HANDLED, Flow } from "./foundry/flow.mjs";
import { enchant } from "./foundry/enchanting.mjs";
import { prepareAttack } from "./foundry/attack.mjs";
import { handleAct } from "./foundry/authority.mjs";
import { showPrompt, dismissPrompt } from "./foundry/prompts.mjs";
import { doSave } from "./foundry/saves.mjs";
import { setRight } from "./foundry/errata.mjs";
import { doDeathSave, doubleHitDie } from "./foundry/hazards.mjs";
import { paidBefore } from "./foundry/happen.mjs";
import { runUse } from "./foundry/perform.mjs";
import { obeysItsSummoner } from "./foundry/bonds.mjs";
import { veil } from "./foundry/veil.mjs";
import { basicAction, actionOf, standsFor, takeQuick } from "./foundry/basic-actions.mjs";
import { usesFor, paysByBurning, registerLights } from "./foundry/environment.mjs";
import { findInterrupted } from "./foundry/progress.mjs";
import { registerGate, settled } from "./foundry/gate.mjs";
import { forgetLessons, learnFrom, lessonsLearned, registerLearning } from "./foundry/learning.mjs";
import { occupy, registerTurns, registerConcentration } from "./foundry/turns.mjs";
import { conduct, registerDirector } from "./foundry/director.mjs";
import { actorOf, docOf, identifierOf, handPicked, laterOf, tokenOf } from "./foundry/facts.mjs";
import { continueSpell } from "./foundry/later.mjs";
import { candidates, context, rulesFor } from "./foundry/candidates.mjs";
import { blink } from "./foundry/blink.mjs";
import { onPreMove } from "./foundry/opportunity.mjs";
import { withinSpeed } from "./foundry/walk.mjs";
import { registerClock } from "./foundry/clock.mjs";
import { registerDoors } from "./foundry/doors.mjs";
import { registerFollowing } from "./foundry/follow.mjs";
import { registerEtherealMovement, registerPlaneSight } from "./foundry/planes.mjs";
import { planeHides } from "./foundry/sight.mjs";
import { refusals, confirmAnyway, spend } from "./foundry/legality.mjs";
import { registerSettings } from "./settings.mjs";
import { diagnostics, bugReport, failed, watchErrors } from "./diagnostics.mjs";
import { level, levelAtLeast } from "./levels.mjs";
import { RECIPES, build } from "./content/recipes.mjs";
import { welcome, Welcome } from "./ui/welcome.mjs";
import { WorldCheck } from "./ui/world-check.mjs";
import { inherit, inheritHere } from "./world/heritage.mjs";
import { noteCard, renderCard, showResult } from "./ui/card.mjs";
import { registerPointer } from "./ui/pointer.mjs";
import { registerWords } from "./ui/words.mjs";
import { registerSeals } from "./ui/seals.mjs";
import { interceptUse } from "./ui/aiming.mjs";
import { questionsOf, settle, settleAtOnce } from "./ui/casting.mjs";
import { carryOut } from "./ui/multiattack.mjs";
import { client } from "./ui/session.mjs";
import { uiApi } from "./ui/api.mjs";
import { registerWindows } from "./ui/windows.mjs";
import { RuleEditor } from "./ui/editor.mjs";
import { CoverageReport } from "./ui/coverage.mjs";
import { SettingsPanel } from "./ui/settings-panel.mjs";
import { TracePanel } from "./ui/trace-panel.mjs";
import { API_VERSION, capabilities, content, observe } from "./public-api.mjs";
import { inWords } from "./engine/trace.mjs";

// The last one is this module under its old name.
const RIVALS = ["midi-qol", "dnd5e-combat", "swift-combat"];

Hooks.once("init", () => {
  inheritHere();
  registerAll(book);
  executor.announce = (stage, action, data) => Hooks.callAll(`${ID}.stage`, stage, action, data);
  executor.report = entrance.report = failed;
  executor.closed = whenOver;
  registerEtherealMovement();
  registerSettings();
  CONFIG.queries[`${ID}.act`] = handleAct;
  CONFIG.queries[`${ID}.ask`] = showPrompt;
  CONFIG.queries[`${ID}.dismiss`] = dismissPrompt;
  CONFIG.queries[`${ID}.turn`] = conduct;
  // Saves and uses only ever run on documents this client owns, and only when the GM's client or an owner asks.
  CONFIG.queries[`${ID}.save`] = doSave;
  CONFIG.queries[`${ID}.deathSave`] = doDeathSave;
  CONFIG.queries[`${ID}.use`] = runUse;
  // The old way to ask what there is still works: api.content().
  const contents = () => book.entries.map(({ id, rules }) => ({ id, rules: rules.length, source: rules[0]?.source }));
  game.modules.get(ID).api = {
    version: API_VERSION,
    /** What this version understands: triggers, action types, stages, statuses, reasons. */
    capabilities,
    /** register, validate, unregister and addAction: the way in for other modules (public-api.mjs). */
    content: Object.assign(contents, content),
    /** traces(), trace(id), metrics(), reasons: what the last actions did, and why. */
    ...observe,
    explain: id => TracePanel.open(id),
    /** What the engine noticed about its own rules on this computer: [{ about, text }]. */
    lessons: lessonsLearned,
    forgetLessons,
    /** Add rules from another module: register({ "my-feature": { when, if, do } }). */
    register: (table, source = "external", sources = {}) => book.register(table, source, sources),
    /** Take back everything that source brought. */
    unregister(source) {
      book.unregister(source);
      executor.off(source);
    },
    /**
     * Come in at a stage: onStage("apply", (data, action) => { … }, { when: "before", order: 0, source: "my-module", kinds: ["use"] }).
     * Change `data`, return false to skip the stage's own work, or call action.cancel("why"). Gives back a way out.
     */
    onStage: (stage, handler, options) => executor.on(stage, handler, options),
    /** The stages in their order, with what each is for. */
    stages: STAGES,
    /** What ARC hears of from Foundry and dnd5e: { hook: how many listen }. */
    listening,
    /** The actions under way on this screen, uses and all others: kind, path, stage, status, targets, pause(), resume(), cancel(reason, { refund, undo }). */
    running: () => executor.running,
    /** Which compendium items stand for which identifier. */
    sources: () => Object.fromEntries([...book.sources].map(([uuid, from]) => [uuid, from.identifier])),
    /** Rules from ready-made recipes: register({ "my-feature": build("extra-damage", { formula: "2d6" }) }). */
    recipes: RECIPES,
    build,
    /** "essentials", "assisted" or "full". */
    level,
    levelAtLeast,
    /** Add actions that need no item: registerActions({ "disarm": { label, icon, on: "enemy", rule } }). They join the right-click menu. */
    registerActions: (table, source = "external") => book.registerActions(table, source),
    /** Run one: action("dodge", token), action("grapple", token, targetToken). */
    action: basicAction,
    get actions() {
      return book.actions;
    },
    rulesFor: item => rulesFor(item, identifierOf(item)),
    problems,
    book,
    /** For action bars: state(), use(activity), cancel(), dash(), move(), attack(). The hook "arc-core.state" fires when it changes. */
    ui: uiApi,
    /** What applies to an actor at a moment, for debugging. */
    inspect: (self, other, when, activity) => ({
      context: context({ self, other, activity }),
      rules: applicable(candidates({ self, other, activity, usedItem: activity?.item }), when)
    }),
    edit: item => new RuleEditor(item).render(true),
    settings: () => SettingsPanel.open(),
    report: () => new CoverageReport().render(true),
    welcome: () => new Welcome().render(true),
    checkWorld: () => new WorldCheck().render(true),
    bugReport,
    diagnostics
  };
  Hooks.callAll(`${ID}.ready`, game.modules.get(ID).api);
});

/** Other modules hear of it, and whoever follows the engine in the console reads it there. */
function whenOver({ trace: done }) {
  learnFrom(done);
  Hooks.callAll(`${ID}.closed`, done.toJSON());
  const level = setting("logLevel");
  if (!["summary", "trace"].includes(level)) return;
  const { title, kind, status, counts, ms, id } = done,
    seen = Object.entries(counts).filter(([, n]) => n);
  console.info(
    `${ID} | ${title ?? kind}: ${status}, ${ms} ms, ${seen.map(([s, n]) => `${n} ${s}`).join(", ")} [${id}]`
  );
  if (level === "trace") for (const entry of done.entries) console.debug(`${ID} |   ${inWords(entry)}`);
}

Hooks.once("ready", () => {
  if (game.user.isGM) warnGM();
  registerTurns();
  registerDirector();
  registerLearning();
  registerLights();
  registerConcentration();
  registerPointer();
  registerFollowing();
  registerDoors();
  registerClock();
  registerWindows();
  registerPlaneSight(planeHides);
  watchErrors();
  findInterrupted().catch(err => failed("looking for interrupted uses", err));
  listen("userConnected", (user, connected) => {
    if (!connected && game.users.activeGM?.isSelf)
      findInterrupted(user).catch(err => failed("closing the cards of someone who left", err));
  });
  if (!game.user.hasPermission("QUERY_USER"))
    ui.notifications.error('ARC needs the permission "Query User" for your role. Ask the GM.', {
      permanent: true
    });
  inherit()
    .catch(err => failed("bringing over the old name's data", err))
    .then(welcome)
    .catch(err => failed("in the welcome window", err));
  listen("preMoveToken", (token, movement, operation) => {
    if (!withinSpeed(token, movement, operation)) return false;
    return onPreMove(token, movement, operation);
  });
});
function warnGM() {
  for (const rival of RIVALS.map(id => game.modules.get(id)).filter(m => m?.active)) {
    const text = `ARC and "${rival.title}" both control combat. Disable one of them.`;
    ui.notifications.error(text, { permanent: true });
  }
  if (setting("enabled")) return;
  const text = "ARC is off in this world. Turn it on with the die with the eye in the token controls.";
  ui.notifications.warn(text, { permanent: true });
}

/** Take over the steps dnd5e would leave to buttons. False stops the use: it goes on after an answer or a target. */
listen("dnd5e.preUseActivity", (activity, usage, dialog) => {
  try {
    const goesOn = beforeUse(activity, usage, dialog);
    // The slot is already chosen: dnd5e's own window has nothing left to ask.
    if (usage.arc?.quick) dialog.configure = false;
    return goesOn;
  } catch (err) {
    failed("before use", err, `ARC: ${err.message}`);
  }
});
function beforeUse(activity, usage, dialog) {
  trace("use", {
    item: activity.item?.name,
    type: activity.type,
    enabled: setting("enabled"),
    targets: usage.arc?.targets?.length ?? null,
    area: activity.target?.template?.type ?? ""
  });
  // Somebody asked for dnd5e alone, this once.
  if (usage.arc?.plain) return;
  if (!setting("enabled") || !HANDLED.includes(activity.type) || usage.subsequentActions === false) return;
  if (inItsPlace(activity) || cannotNow(activity)) return false;
  const { reaction, zone, granted, allowed } = usage.arc ?? {},
    reasons = reaction || zone || granted || allowed ? [] : refusals(activity);
  if (reasons.length) {
    askToGoOn(activity, usage, reasons);
    return false;
  }
  continueSpell(usage, laterOf(activity));
  if (dialog.configure !== false && slotFirst(activity, usage)) return false;
  if (paysByBurning(activity)) usage.consume = false;
  // A lantern says how far it shines with an area. Nobody has to place that on the map.
  const { noArea, area } = usesFor(activity) ?? {};
  if (noArea || handPicked(activity)) usage.create = { ...usage.create, measuredTemplate: false };
  // Oil: without its square nothing is poured, and dnd5e does not ask for one.
  if (area) usage.create = { ...usage.create, measuredTemplate: true };
  if (!noArea && interceptUse(activity, usage)) return false;
  const action = declare(activity, usage);
  if (!action) return false;
  started.set(usage, action);
  usage.arc = { ...usage.arc };
  usage.subsequentActions = false;
}
/** A feat that only names an action of the game: the action itself is taken, and pays for itself. */
function inItsPlace(activity) {
  const id = standsFor(activity),
    token = id && tokenOf(activity.actor);
  if (!token) return false;
  const [target] = game.user.targets;
  if (book.actions.get(id)?.on !== "self" && !target) {
    ui.notifications.warn(`${activity.item.name}: choose a target first.`);
    return true;
  }
  basicAction(id, token, target?.document ?? null).catch(err => failed(`in ${activity.item.name}`, err));
  return true;
}
/** Hide in plain view: said before the Bonus Action of Cunning Action is gone. */
function cannotNow(activity) {
  const stops = actionOf(activity)?.stops,
    token = stops && tokenOf(activity.actor),
    why = token && stops(token);
  if (why) ui.notifications.warn(why);
  return !!why;
}
/** The slot is chosen before the target. True when the use waits for an answer. */
function slotFirst(activity, usage) {
  const questions = questionsOf(activity, usage);
  if (!questions) return false;
  const now = settleAtOnce(usage, questions);
  if (now) {
    Object.assign(usage, { arc: now.arc, ...(now.spell ? { spell: now.spell } : {}) });
    return false;
  }
  const original = fromUuidSync(activity.uuid) ?? activity,
    { cause, arc } = usage;
  settle(activity, { ...(cause ? { cause } : {}), arc }, questions)
    .then(settled => settled && original.use(settled))
    .catch(err => failed("while choosing the slot", err));
  return true;
}
/** A use that had to wait for another: once more, with the slot and the targets it already had. */
registerGate((activity, { arc, cause, spell, consume, scaling }) => {
  const original = fromUuidSync(activity.uuid) ?? activity;
  return original.use({ ...(cause ? { cause } : {}), spell, consume, scaling, arc: { ...arc, quick: true } });
});
/** Uses that dnd5e is still taking the cost of. One that is given up there is simply forgotten. */
const started = new WeakMap();
/** The two stages before anything is spent. Null when a listener stops the use, or the user has to answer first. */
function declare(activity, usage) {
  const arc = usage.arc ?? {},
    { item, actor } = activity,
    action = executor.start("use", { activity, item, actor });
  // Already heard, and the user went on anyway.
  if (arc.heard) return action;
  const data = { targets: (arc.targets ?? []).map(actorOf).filter(Boolean), reasons: [] };
  if (!action.early("declare", data) || !action.early("validate", data)) {
    trace("stopped before the use", action.reason);
    ui.notifications.warn(`${item.name}: ${action.reason}`);
    return null;
  }
  if (!data.reasons.length || arc.reaction || arc.zone) return action;
  askToGoOn(activity, { ...usage, arc: { ...arc, heard: true } }, data.reasons);
  return null;
}
async function askToGoOn(activity, { arc, cause, spell, consume }, reasons) {
  trace("not allowed", reasons.join(" "));
  const original = fromUuidSync(activity.uuid) ?? activity;
  if (!(await confirmAnyway(activity.item.name, reasons))) return;
  original.use({
    ...(cause ? { cause } : {}),
    ...(arc?.quick ? { spell, consume } : {}),
    arc: { ...arc, allowed: reasons }
  });
}

/** A feature that gives uses back gives no more than were gone: dnd5e writes less than none, and a refund counts from there. */
listen("dnd5e.activityConsumption", (activity, usage, message, updates) => {
  for (const change of updates?.item ?? [])
    for (const [path, value] of Object.entries(change)) if (/\.uses\.spent$/.test(path) && value < 0) change[path] = 0;
});

/** What was carried out already. Another module may call the hook a second time for the same use. */
const done = new WeakSet();
listen("dnd5e.postUseActivity", (activity, usage, results) => {
  if (!setting("enabled") || !results || usage.arc?.plain || done.has(results)) return;
  done.add(results);
  // An item called Hide, Dash and so on stands for that action.
  const action = actionOf(activity),
    token = action && tokenOf(activity.actor),
    // The card that follows says it.
    apart = ASIDE.includes(activity.type) && usage.subsequentActions !== false,
    told = !!token && !!action.tells && !!usage.arc && !apart,
    // The action is all there is to it: its card takes the bill.
    whole = !!token && !!action.instead && !apart && !usage.arc?.zone && !usage.arc?.extra,
    run = () => action.run(token, { paid: true, results });
  if (token && !told && !whole) Promise.resolve(run()).catch(err => failed(`in ${activity.item?.name}`, err));
  if (apart) {
    aside(activity, usage, results).catch(err => failed(`after ${activity.item?.name}`, err));
    return;
  }
  if (!usage.arc || (token && action.instead)) {
    // No action of ours follows, but the turn's action is spent all the same.
    if (usage.arc?.zone || usage.arc?.extra) return;
    const pay = log => spend(activity, log, { outside: !!usage.arc?.reaction }).finally(() => settled(activity.actor)),
      bill = { card: results.message?.uuid ?? null, activity: activity.uuid };
    (whole ? paidBefore(activity.actor, bill, pay, run) : pay(null)).catch(err =>
      failed(`in ${activity.item?.name}`, err)
    );
    return;
  }
  const name = activity.item?.name,
    areas = results.templates?.length ?? 0;
  trace("used", { item: name, targets: usage.arc.targets?.length ?? null, areas, card: !!results.message?.id });
  const flow = new Flow(activity, { usage, results, action: started.get(usage) });
  if (told) flow.deed = log => takeQuick(token, action, log);
  results.arc = flow.run().catch(err => {
    const { failedAt } = flow.action;
    failed(`in ${name}${failedAt ? `, stage ${failedAt}` : ""}`, err, `ARC could not finish ${name}: ${err.message}`);
  });
  if (["utility", "heal"].includes(activity.type) && !usage.arc.extra && !usage.arc.granted)
    occupy(
      activity.actor,
      results.arc.then(() => flow.action.status === "cancelled" || carryOut(activity))
    ).catch(err => failed(`carrying out ${name}`, err));
});

/** dnd5e resolves these itself. ARC opens the choice of where to teleport to, and runs what follows a use. */
const ASIDE = ["summon", "teleport", "transform", "enchant", "check"];
async function aside(activity, usage, results) {
  const flow = new Flow(activity, { usage, results });
  await flow.aside(async () => {
    if (activity.type === "enchant")
      await enchant(
        flow,
        flow.findTargets().map(t => t.actor)
      );
    if (activity.type === "teleport" && client("aimMode")) await teleport(docOf(activity.uuid) ?? activity, flow.log);
  });
}
async function teleport(activity, log) {
  const own = tokenOf(activity.actor),
    token = own?.object,
    { value, units } = activity.teleport ?? {};
  if (!activity.planTeleport || !activity.canPlanTeleport || !token) return;
  // It goes alone. With others selected as well, dnd5e takes one after the other.
  if (canvas.tokens.controlled.every(t => t === token)) {
    const feet = Number.isFinite(value)
      ? dnd5e.utils.convertLength(value, units, { to: "ft", legacy: false })
      : Infinity;
    return void (await blink(own, Number(feet?.value ?? feet), log, { why: activity.item.name }));
  }
  if (!canvas.tokens.controlled.length) token.control();
  await activity.planTeleport();
}

/** A fall is resolved here, not from the card dnd5e would post. */
listen("dnd5e.preRollDamage", config => {
  const [roll] = config.rolls ?? [];
  if (setting("enabled") && setting("falling") && game.users.activeGM && config.rolls?.length === 1)
    if (!config.subject && [...(roll.options?.properties ?? [])].includes("falling")) return false;
});

listen("dnd5e.preRollHitDie", config => doubleHitDie(config));
listen("dnd5e.preRollAttack", config => {
  if (!setting("enabled")) return;
  try {
    prepareAttack(config);
  } catch (err) {
    failed("in the attack roll", err);
  }
});

listen("dnd5e.renderChatMessage", renderCard);
listen("dnd5e.preCreateUsageMessage", veil);
/** A summoned creature obeys whoever summoned it, also when the GM pressed the button. */
listen("dnd5e.summonToken", obeysItsSummoner);
/** dnd5e wrote some numbers of its monsters wrong. They are set right on the way in, and the GM is told. */
listen("preCreateActor", (actor, data, options) => {
  try {
    const items = setRight(actor, data, options);
    if (items.length)
      ui.notifications.info(`ARC: ${actor.name} has the numbers of the 2024 Monster Manual now: ${items.join(", ")}.`);
  } catch (err) {
    failed(`setting ${actor.name} right`, err);
  }
});
listen("createChatMessage", noteCard);
listen("updateChatMessage", showResult);
registerWords();
registerSeals();

/** Theatre of the mind: one button puts everything back to plain dnd5e. */
listen("getSceneControlButtons", controls => {
  const tools = controls.tokens?.tools;
  if (!tools) return;
  tools.arcSettings = {
    name: "arcSettings",
    title: "ARC settings",
    icon: "fa-solid fa-sliders",
    order: 91,
    button: true,
    onChange: () => SettingsPanel.open()
  };
  if (!game.user.isGM) return;
  tools.arcCombat = {
    name: "arcCombat",
    title: "ARC on or off",
    icon: "arc-sign",
    order: 90,
    toggle: true,
    active: setting("enabled"),
    onChange: (event, active) => game.settings.set(ID, "enabled", active)
  };
});
