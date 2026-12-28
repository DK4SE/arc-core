/** Time goes by outside a fight, when the GM wants it: six seconds of the world for six real ones. */
import { setting } from "../shared.mjs";

const STEP = 6;
export const ticks = () =>
  setting("enabled") &&
  setting("worldClock") &&
  !game.paused &&
  !!game.users.activeGM?.isSelf &&
  ![...(game.combats ?? [])].some(c => c.started);
export function registerClock() {
  globalThis.setInterval(() => ticks() && game.time.advance(STEP), STEP * 1000);
}
