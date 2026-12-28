/** A door that somebody across the room opens: not for players, when the GM says so. */
import { listen } from "../entrance.mjs";
import { setting } from "../shared.mjs";
import { besideDoor } from "./stunts.mjs";

/** May this person change this door from where their creatures stand? */
export const reaches = wall => [...(wall.parent?.tokens ?? [])].some(t => t.isOwner && t.actor && besideDoor(t, wall));
export function registerDoors() {
  listen("preUpdateWall", (wall, changes) => {
    if (changes.ds === undefined || game.user.isGM || !setting("enabled") || !setting("doorReach") || reaches(wall))
      return;
    ui.notifications.warn("Too far from the door.");
    return false;
  });
}
