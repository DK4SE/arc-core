/**
 * Two screens: a player who may touch only their own creatures, and the GM's, which is asked by message for the rest.
 * What a client may not do throws, as in Foundry, and messages travel as JSON.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { handleAct } from "../scripts/foundry/authority.mjs";
import { doSave } from "../scripts/foundry/saves.mjs";
import { runUse } from "../scripts/foundry/perform.mjs";

const screen = new AsyncLocalStorage(),
  ANSWERS = { act: handleAct, save: doSave, use: runUse };
const posted = value => (value === undefined ? value : JSON.parse(JSON.stringify(value)));

/** The GM's side of the table. `helper` answers the questions that would open a window there. */
export function gameMaster(helper) {
  const gm = { id: "gm", name: "GM", active: true, isGM: true, isSelf: false, targets: new Set() };
  gm.query = async (query, payload) => {
    const answer = ANSWERS[query.split(".").at(-1)];
    if (!answer) return helper.query(query, payload);
    const asker = game.user;
    return posted(await screen.run(gm, () => answer(posted(payload), { user: asker })));
  };
  return gm;
}
export const onScreenOf = (user, work) => screen.run(user, work);

/** From here on `game.user` is whoever's screen the code runs on. */
export function sitDown(me, gm, scene) {
  scene.id = "scene";
  Object.assign(me, { id: "me", viewedScene: scene.id, targets: new Set() });
  Object.defineProperty(game, "user", { configurable: true, get: () => screen.getStore() ?? me, set() {} });
  game.users = Object.assign([me, gm], { activeGM: gm });
  game.scenes = { get: id => (id === scene.id ? scene : undefined) };
}
const guard = (doc, allowed, names) => {
  for (const name of names) {
    const change = doc[name];
    if (typeof change !== "function") continue;
    doc[name] = function (...args) {
      if (!allowed())
        throw new Error(`${game.user.name} may not ${name} ${doc.documentName ?? "Token"} ${doc.name ?? ""}`);
      return change.apply(this, args);
    };
  }
};
/** Only its owner and the GM may change this creature, its items and its effects. */
export function protect(actor) {
  const allowed = () => game.user.isGM || actor.testUserPermission(game.user, "OWNER"),
    owned = doc => Object.defineProperty(doc, "isOwner", { configurable: true, get: allowed });
  const create = actor.createEmbeddedDocuments;
  actor.createEmbeddedDocuments = async (...args) => {
    const made = await create.apply(actor, args);
    for (const effect of made) guard(owned(effect), allowed, ["update", "delete", "setFlag"]);
    return made;
  };
  guard(owned(actor), allowed, [
    "update",
    "applyDamage",
    "toggleStatusEffect",
    "createEmbeddedDocuments",
    "deleteEmbeddedDocuments"
  ]);
  guard(owned(actor.token), allowed, ["move", "update"]);
  for (const item of actor.items) protectItem(item);
}
export function protectItem(item) {
  Object.defineProperty(item, "isOwner", { configurable: true, get: () => item.actor.isOwner });
  guard(item, () => item.actor.isOwner, ["update", "delete"]);
}
